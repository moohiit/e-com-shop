// What happens to an online payment once Razorpay has taken it.
//
// Two things can report a payment: the buyer's browser (POST
// /api/transactions/verify-and-create) and Razorpay itself (the webhook in
// controllers/razorpayWebhookController.js). Usually the browser comes first
// and places the order. When it never comes back (the tab was closed, the
// phone lost signal), the webhook marks the checkout as paid and, after a
// short wait, the order is placed from the copy of the cart saved when the
// payment window was opened, or the payment is refunded when that is not
// possible. Both paths use fulfilPaidOrder below, and a payment id can back
// only one order (Transaction.paymentId is unique), so they cannot both place it.
import { razorpayInstance } from "../config/razorpay.js";
import Address from "../models/Address.js";
import Checkout, { expiryFor } from "../models/Checkout.js";
import Transaction from "../models/Transaction.js";
import User from "../models/User.js";
import { onlySampleProducts, razorpayIsInTestMode } from "../demo/guard.js";
import { orderConfirmationEmail, paymentRefundedEmail } from "./emailTemplates.js";
import { sendEmailInBackground } from "./notify.js";
import { parseOrderItems, priceOrderItems, releaseStock, reserveStock, toPaise } from "./pricing.js";
import { placeOrder, PAYMENT_ONLINE } from "./placeOrder.js";
import { isObjectId } from "./validate.js";

// How long the browser gets to place the order itself before the server does.
export const SETTLE_GRACE_MS = 2 * 60 * 1000;
// A checkout whose settling was cut off (the server restarted) is retried after this.
const STUCK_MS = 15 * 60 * 1000;
// Unexpected errors while settling are retried this many times, then refunded.
const MAX_ATTEMPTS = 3;

/** Sends the whole payment back. Returns whether Razorpay accepted the refund. */
export const refundPayment = async (paymentId, reason) => {
  try {
    await razorpayInstance.payments.refund(paymentId, {
      speed: "normal",
      notes: { reason: String(reason).slice(0, 250) },
    });
    return true;
  } catch (err) {
    console.error(
      "Refund failed for payment",
      paymentId,
      err?.error?.description || err?.message || err
    );
    return false;
  }
};

const refusal = (status, message) => ({ refusal: { status, message } });

/**
 * Turns a payment that has been confirmed (by its signature or by the
 * webhook) into an order. Returns one of:
 *   { order, transaction }   the order was placed
 *   { duplicate }            this payment already has an order (the Transaction)
 *   { refusal }              no order can be placed: { status, message }; the
 *                            caller refunds
 * Throws on an unexpected error, after putting back any stock it took.
 *
 * @param {object} args
 * @param {object} args.user           the buyer (_id, email, name, isDemo)
 * @param {number} args.collectedPaise what Razorpay collected
 * @param {string} args.paymentId      Razorpay's payment id
 * @param {object} args.orderData      { orderItems: [{ product, quantity }], shippingAddress }
 */
export const fulfilPaidOrder = async ({ user, collectedPaise, paymentId, orderData }) => {
  const done = await Transaction.findOne({ paymentId });
  if (done) return { duplicate: done };

  const parsed = parseOrderItems(orderData?.orderItems);
  if (parsed.error) return refusal(400, `${parsed.error}.`);

  const shippingAddress = orderData?.shippingAddress;
  const ownsAddress =
    isObjectId(shippingAddress) &&
    (await Address.exists({ _id: shippingAddress, user: user._id }));
  if (!ownsAddress) return refusal(400, "The delivery address is not one of yours.");

  // The demo shopper: the same two rules as when the payment was started.
  if (
    user.isDemo &&
    (!razorpayIsInTestMode() || !(await onlySampleProducts(parsed.items.map((i) => i.product))))
  ) {
    return refusal(403, "The demo can only order the sample products.");
  }

  // Price the cart on the server and compare it with what was collected.
  const priced = await priceOrderItems(parsed.items);
  if (priced.error) return refusal(priced.status, `${priced.error}.`);

  if (Number(collectedPaise) !== toPaise(priced.totalPrice)) {
    console.error(
      `Payment amount mismatch for ${paymentId}: collected ${collectedPaise} paise, order is ${toPaise(priced.totalPrice)} paise`
    );
    return refusal(400, "The amount paid does not match the order total.");
  }

  const stock = await reserveStock(priced.lines);
  if (stock.error) return refusal(400, `${stock.error}.`);

  let placed;
  try {
    placed = await placeOrder({
      user,
      priced,
      shippingAddress,
      paymentMethod: PAYMENT_ONLINE,
      payment: { paymentId },
    });
  } catch (error) {
    await releaseStock(stock.taken);
    // The other path placed it a moment earlier: not a failure, nothing to refund.
    if (error?.code === 11000) {
      const winner = await Transaction.findOne({ paymentId }).catch(() => null);
      if (winner) return { duplicate: winner };
    }
    throw error;
  }

  try {
    const buyer = await User.findById(user._id).select("name email");
    if (buyer?.email) {
      const { subject, html } = orderConfirmationEmail(placed.order, buyer.name);
      sendEmailInBackground(buyer.email, subject, html, "Order confirmation email");
    }
  } catch (emailErr) {
    console.error("Order confirmation email failed:", emailErr.message);
  }

  return placed;
};

/* ---------- The saved checkout ---------- */

/** Records how a checkout ended. Does nothing when there is no record of it. */
export const closeCheckout = (filter, status, extra = {}) =>
  Checkout.updateOne(filter, { $set: { status, ...extra, expiresAt: expiryFor(status) } }).catch((error) =>
    console.error("Could not record the checkout outcome:", error?.message || error)
  );

const emailRefund = async (userId, amountPaise, reason, paymentId) => {
  if (!userId) return;
  const buyer = await User.findById(userId).select("name email").catch(() => null);
  if (!buyer?.email) return;
  const { subject, html } = paymentRefundedEmail(buyer.name, amountPaise, reason, paymentId);
  sendEmailInBackground(buyer.email, subject, html, "Refund email");
};

const refundCheckout = async (checkout, reason) => {
  // The browser may have refunded it a moment ago; do not refund twice.
  const current = await Checkout.findById(checkout._id).select("status").lean();
  if (current && current.status !== "settling") return current.status;

  const refunded = await refundPayment(checkout.paymentId, reason);
  const status = refunded ? "refunded" : "refund_failed";
  await closeCheckout({ _id: checkout._id }, status, { note: reason });
  if (refunded) await emailRefund(checkout.user, checkout.amountPaid ?? checkout.amount, reason, checkout.paymentId);
  return status;
};

/**
 * Called by the webhook when Razorpay reports a captured payment. Marks the
 * checkout as paid and returns it, or returns null when there is nothing to
 * do (it was already reported, or the payment is not this shop's).
 */
export const notePaymentCaptured = async ({ razorpayOrderId, paymentId, amountPaid }) => {
  const paidFields = {
    status: "paid",
    paymentId,
    amountPaid,
    paidAt: new Date(),
    expiresAt: expiryFor("paid"),
  };
  const updated = await Checkout.findOneAndUpdate(
    { razorpayOrderId, status: "started" },
    { $set: paidFields },
    { new: true }
  );
  if (updated) return updated;
  if (await Checkout.exists({ razorpayOrderId })) return null; // already reported or settled
  if (await Transaction.exists({ paymentId })) return null; // the browser placed it

  // No record of this checkout: it was started before checkouts were saved, or
  // it is not this shop's at all (the Razorpay account may serve other sites).
  // Only a Razorpay order that this server created carries a ShopEase user id;
  // anything else is left alone.
  let razorpayOrder;
  try {
    razorpayOrder = await razorpayInstance.orders.fetch(razorpayOrderId);
  } catch {
    return null;
  }
  const userId = razorpayOrder?.notes?.userId;
  if (!isObjectId(userId) || !(await User.exists({ _id: userId }))) return null;

  try {
    return await Checkout.create({ razorpayOrderId, user: userId, amount: razorpayOrder.amount, ...paidFields });
  } catch (error) {
    if (error?.code === 11000) return null; // reported twice at the same moment
    throw error;
  }
};

/**
 * Places the order for a paid checkout the browser never reported, or refunds
 * the payment when no order can be placed. Safe to call more than once.
 * Returns the checkout's new status, or null when it was not due.
 */
export const settleCheckout = async (id) => {
  const checkout = await Checkout.findOneAndUpdate(
    { _id: id, status: "paid" },
    { $set: { status: "settling" }, $inc: { attempts: 1 } },
    { new: true }
  );
  if (!checkout) return null;

  try {
    const existing = await Transaction.findOne({ paymentId: checkout.paymentId });
    if (existing) {
      await closeCheckout({ _id: checkout._id }, "ordered", { order: existing.order });
      return "ordered";
    }

    const user = checkout.user ? await User.findById(checkout.user).select("name email isDemo") : null;
    if (!user || checkout.orderItems.length === 0 || !checkout.shippingAddress) {
      return refundCheckout(checkout, "the order details were not saved with this payment.");
    }

    const result = await fulfilPaidOrder({
      user,
      collectedPaise: checkout.amountPaid ?? checkout.amount,
      paymentId: checkout.paymentId,
      orderData: {
        orderItems: checkout.orderItems.map((item) => ({
          product: item.product.toString(),
          quantity: item.quantity,
        })),
        shippingAddress: checkout.shippingAddress.toString(),
      },
    });

    if (result.refusal) {
      const reason = result.refusal.message.replace(/^./, (c) => c.toLowerCase());
      return refundCheckout(checkout, reason);
    }
    const order = result.duplicate ? result.duplicate.order : result.order._id;
    await closeCheckout({ _id: checkout._id }, "ordered", {
      order,
      note: result.duplicate ? undefined : "Placed by the server: the browser did not report the payment.",
    });
    return "ordered";
  } catch (error) {
    console.error("Settling checkout failed:", checkout.razorpayOrderId, error?.message || error);
    if (checkout.attempts >= MAX_ATTEMPTS) {
      return refundCheckout(checkout, "the order could not be saved.");
    }
    // Back in the queue for the next sweep.
    await Checkout.updateOne({ _id: checkout._id, status: "settling" }, { $set: { status: "paid" } });
    return "paid";
  }
};

/** Settles every paid checkout whose grace period is over. */
export const sweepCheckouts = async () => {
  const now = Date.now();
  await Checkout.updateMany(
    { status: "settling", updatedAt: { $lt: new Date(now - STUCK_MS) } },
    { $set: { status: "paid" } }
  );
  const due = await Checkout.find({ status: "paid", paidAt: { $lte: new Date(now - SETTLE_GRACE_MS) } })
    .select("_id")
    .sort({ paidAt: 1 })
    .limit(20)
    .lean();
  for (const { _id } of due) await settleCheckout(_id);
  return due.length;
};

/** Settles this checkout once its grace period is over (if the server is still up). */
export const settleLater = (id) => {
  if (process.env.NODE_ENV === "test") return;
  setTimeout(() => {
    settleCheckout(id).catch((error) => console.error("Settling checkout failed:", error?.message || error));
  }, SETTLE_GRACE_MS + 5_000).unref();
};

/** Runs the sweep every five minutes, and once shortly after start-up. */
export const startCheckoutSweeper = () => {
  const run = () => sweepCheckouts().catch((error) => console.error("Checkout sweep failed:", error?.message || error));
  setTimeout(run, 30_000).unref();
  setInterval(run, 5 * 60 * 1000).unref();
};
