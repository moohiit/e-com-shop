import crypto from "crypto";
import { razorpayInstance } from "../config/razorpay.js";
import Address from "../models/Address.js";
import Checkout from "../models/Checkout.js";
import Order from "../models/Order.js";
import Transaction from "../models/Transaction.js";
import SellerTransaction from "../models/SellerTransaction.js";
import { isObjectId } from "../utils/validate.js";
import { parseOrderItems, priceOrderItems, toPaise } from "../utils/pricing.js";
import { closeCheckout, fulfilPaidOrder, refundPayment } from "../utils/paidCheckout.js";
import {
  DEMO_ORDER_REFUSAL,
  onlySampleProducts,
  razorpayIsInTestMode,
  refuseDemo,
} from "../demo/guard.js";
import { serverError } from "../utils/http.js";

const TRANSACTION_STATUSES = ["success", "pending", "failed", "refunded"];

const isNonEmptyString = (value) => typeof value === "string" && value.length > 0;

const signatureMatches = (orderId, paymentId, signature) => {
  const expected = crypto
    .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

/**
 * Ends a request where the buyer has paid but no order can be created:
 * refunds the payment and says so.
 */
const refuseAndRefund = async (res, status, message, paymentId, razorpayOrderId) => {
  const refunded = await refundPayment(paymentId, message);
  if (razorpayOrderId) {
    await closeCheckout({ razorpayOrderId }, refunded ? "refunded" : "refund_failed", {
      paymentId,
      note: message,
    });
  }
  return res.status(status).json({
    success: false,
    refunded,
    message: refunded
      ? `${message} No order was placed and your payment is being refunded.`
      : `${message} No order was placed. Contact support with payment id ${paymentId} for a refund.`,
  });
};

// Initiate Razorpay Payment (from cart — NO DB order created yet)
// The browser sends only product ids and quantities. The amount Razorpay is
// asked to collect is computed here, from the database.
export const initiateRazorpayPayment = async (req, res) => {
  try {
    const parsed = parseOrderItems(req.body.orderItems);
    if (parsed.error) {
      return res.status(400).json({ success: false, message: parsed.error });
    }

    // The shared demo shopper pays only while Razorpay runs on test keys (its
    // orders are wiped, so they must never cost real money), and only for the
    // sample catalogue.
    if (req.user.isDemo) {
      if (!razorpayIsInTestMode()) return refuseDemo(res);
      if (!(await onlySampleProducts(parsed.items.map((i) => i.product)))) {
        return res.status(403).json(DEMO_ORDER_REFUSAL);
      }
    }

    // The address is optional here (older pages do not send it), but when it
    // comes it must be the buyer's own. It is saved with the cart below, so the
    // order can still be placed if the browser never reports the payment.
    const { shippingAddress } = req.body;
    if (shippingAddress !== undefined && shippingAddress !== null) {
      const ownsAddress =
        isObjectId(shippingAddress) &&
        (await Address.exists({ _id: shippingAddress, user: req.user._id }));
      if (!ownsAddress) {
        return res.status(400).json({ success: false, message: "The delivery address is not one of yours." });
      }
    }

    const priced = await priceOrderItems(parsed.items);
    if (priced.error) {
      return res.status(priced.status).json({ success: false, message: priced.error });
    }

    const razorpayOrder = await razorpayInstance.orders.create({
      amount: toPaise(priced.totalPrice), // Amount in paise
      currency: "INR",
      receipt: `rcpt_${Date.now()}`,
      // Ties the Razorpay order to the account that started it.
      notes: { userId: req.user._id.toString() },
    });

    try {
      await Checkout.create({
        razorpayOrderId: razorpayOrder.id,
        user: req.user._id,
        orderItems: parsed.items,
        shippingAddress: shippingAddress || undefined,
        amount: Number(razorpayOrder.amount) || toPaise(priced.totalPrice),
      });
    } catch (saveErr) {
      // Paying still works without it; only the closed-tab rescue is lost.
      console.error("Could not save the checkout:", saveErr?.message || saveErr);
    }

    res.json({
      success: true,
      razorpayOrderId: razorpayOrder.id,
      amount: razorpayOrder.amount,
      currency: razorpayOrder.currency,
      totalPrice: priced.totalPrice,
      // The public half of the key this order was created with. The checkout
      // window must open with the same key, so the browser takes it from here
      // and not from a copy that was built into the site.
      keyId: process.env.RAZORPAY_KEY_ID,
    });
  } catch (error) {
    console.error("Initiate Razorpay payment error:", error);
    if (error?.statusCode === 401) {
      // Razorpay refused this server's own keys. Nothing the buyer can fix.
      console.error(
        "Razorpay rejected RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET: the pair is wrong, expired or was regenerated."
      );
      return res.status(503).json({
        success: false,
        code: "PAYMENTS_UNAVAILABLE",
        message:
          "Online payment is not available right now. Please choose Cash on Delivery or try again later.",
      });
    }
    res.status(500).json({ success: false, message: "Failed to initiate payment" });
  }
};

// Verify Razorpay Payment AND Create Order (payment-first flow)
export const verifyAndCreateOrder = async (req, res) => {
  let paymentConfirmed = false;
  const { razorpayOrderId, razorpayPaymentId, razorpaySignature, orderData } = req.body;

  try {
    if (
      !isNonEmptyString(razorpayOrderId) ||
      !isNonEmptyString(razorpayPaymentId) ||
      !isNonEmptyString(razorpaySignature) ||
      !orderData ||
      typeof orderData !== "object"
    ) {
      return res.status(400).json({ success: false, message: "Missing required fields" });
    }

    // 1. Verify signature: proves Razorpay took this payment for this order
    if (!signatureMatches(razorpayOrderId, razorpayPaymentId, razorpaySignature)) {
      return res.status(400).json({ success: false, message: "Payment verification failed" });
    }

    // 1b. Idempotency: a payment can only be processed once
    const existingTx = await Transaction.findOne({ paymentId: razorpayPaymentId });
    if (existingTx) {
      if (existingTx.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: "Not authorized for this payment" });
      }
      return res.status(200).json({
        success: true,
        message: "Payment already processed",
        order: existingTx.order,
        transactionId: existingTx._id,
      });
    }

    // 1c. The Razorpay order must have been started by this account
    const razorpayOrder = await razorpayInstance.orders.fetch(razorpayOrderId);
    if (razorpayOrder?.notes?.userId !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Not authorized for this payment" });
    }

    // From here on the buyer has paid, so every refusal refunds the payment.
    paymentConfirmed = true;

    // 2. Check the cart, the address and the amount, take the stock and write
    // the order (utils/paidCheckout.js, shared with the webhook).
    const result = await fulfilPaidOrder({
      user: req.user,
      collectedPaise: razorpayOrder.amount,
      paymentId: razorpayPaymentId,
      orderData,
    });

    if (result.refusal) {
      return refuseAndRefund(
        res,
        result.refusal.status,
        result.refusal.message,
        razorpayPaymentId,
        razorpayOrderId
      );
    }

    if (result.duplicate) {
      // The webhook (or a second click) placed it a moment earlier.
      if (result.duplicate.user.toString() !== req.user._id.toString()) {
        return res.status(403).json({ success: false, message: "Not authorized for this payment" });
      }
      await closeCheckout({ razorpayOrderId }, "ordered", { paymentId: razorpayPaymentId, order: result.duplicate.order });
      return res.status(200).json({
        success: true,
        message: "Payment already processed",
        order: result.duplicate.order,
        transactionId: result.duplicate._id,
      });
    }

    await closeCheckout({ razorpayOrderId }, "ordered", {
      paymentId: razorpayPaymentId,
      order: result.order._id,
    });

    res.json({
      success: true,
      message: "Payment verified and order created",
      order: result.order,
      transactionId: result.transaction._id,
    });
  } catch (error) {
    console.error("Verify and create order error:", error);

    // Something unexpected broke after the money was taken. The order was
    // not written (placeOrder removes a half-written one), so the payment is
    // sent back rather than leaving the buyer to ask for it.
    if (paymentConfirmed) {
      return refuseAndRefund(
        res,
        500,
        "Something went wrong while saving your order.",
        razorpayPaymentId,
        razorpayOrderId
      );
    }

    // The payment could not even be checked. With the webhook set up, Razorpay
    // reports it separately and the order is placed (or refunded) from the
    // saved checkout; without it, a person has to look.
    res.status(500).json({
      success: false,
      message: process.env.RAZORPAY_WEBHOOK_SECRET
        ? "We could not confirm your payment just now. If money was taken, your order is placed, or the payment refunded, automatically within a few minutes: check My Orders."
        : "We could not confirm your payment. If money was taken, contact us with your payment id and it will be refunded.",
    });
  }
};

// Get getTransactionById
export const getTransactionById = async (req, res) => {
  try {
    const { id } = req.params;
    const transaction = await Transaction.findById(id).populate([
      { path: "order", select: "totalPrice isPaid orderStatus paidAt" },
      { path: "user", select: "name email" },
    ]);
    if (!transaction) return res.status(404).json({ message: "Transaction not found" });

    // Ownership / role check — caller must own this transaction or be admin
    const isOwner = transaction.user?._id?.toString() === req.user._id.toString();
    const isAdmin = req.user.role === "admin";
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ message: "Not authorized to view this transaction" });
    }

    res.json({ success: true, transaction });
  } catch (error) {
    serverError(res, error, "Failed to get transaction");
  }
};

// Get all transactions (Admin)
export const getAllTransactions = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 25, 100);
    const skip = (page - 1) * limit;

    const filter = TRANSACTION_STATUSES.includes(req.query.status) ? { status: req.query.status } : {};

    const [transactions, total, sums] = await Promise.all([
      Transaction.find(filter)
        .select("-rawResponse")
        .populate([
          { path: "order", select: "totalPrice isPaid paidAt paymentMethod" },
          { path: "user", select: "name email" },
        ])
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Transaction.countDocuments(filter),
      // Money in by status, over every payment (not only this page).
      Transaction.aggregate([{ $group: { _id: "$status", amount: { $sum: "$amount" }, count: { $sum: 1 } } }]),
    ]);

    res.json({
      success: true,
      transactions,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      summary: Object.fromEntries(sums.map((s) => [s._id, { amount: s.amount, count: s.count }])),
    });
  } catch (error) {
    serverError(res, error, "Failed to get transactions");
  }
};

// Online checkouts that need a person (Admin): a refund Razorpay refused, or a
// payment the webhook reported that has not been settled after a while.
// ?all=1 lists every checkout that was paid, newest first.
export const getCheckoutIssues = async (req, res) => {
  try {
    const showAll = req.query.all === "1";
    const filter = showAll
      ? { status: { $ne: "started" } }
      : {
          $or: [
            { status: "refund_failed" },
            { status: { $in: ["paid", "settling"] }, paidAt: { $lt: new Date(Date.now() - 10 * 60 * 1000) } },
          ],
        };
    const checkouts = await Checkout.find(filter)
      .select("razorpayOrderId user amount amountPaid status paymentId paidAt order note attempts createdAt updatedAt")
      .populate({ path: "user", select: "name email" })
      .sort({ updatedAt: -1 })
      .limit(50);
    res.json({ success: true, checkouts });
  } catch (error) {
    serverError(res, error, "Failed to get checkouts");
  }
};

// Refunds of cancelled or returned items that need a person (Admin): one
// Razorpay refused, or one that was started and never finished because the
// server stopped half way. ?all=1 lists the latest item refunds of every kind.
const STUCK_REFUND_MS = 10 * 60 * 1000;
export const getRefundIssues = async (req, res) => {
  try {
    const showAll = req.query.all === "1";
    const stuckBefore = new Date(Date.now() - STUCK_REFUND_MS);
    const needsLook = (refund) =>
      refund?.status === "failed" || (refund?.status === "pending" && refund.at < stuckBefore);

    const orders = await Order.find(
      showAll
        ? { "orderItems.refund.status": { $exists: true } }
        : {
            $or: [
              { "orderItems.refund.status": "failed" },
              { orderItems: { $elemMatch: { "refund.status": "pending", "refund.at": { $lt: stuckBefore } } } },
            ],
          }
    )
      .select("user orderItems paymentMethod updatedAt")
      .populate({ path: "user", select: "name email" })
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();

    const refunds = [];
    for (const order of orders) {
      for (const item of order.orderItems) {
        if (!item.refund?.status || (!showAll && !needsLook(item.refund))) continue;
        refunds.push({
          order: order._id,
          user: order.user,
          paymentMethod: order.paymentMethod,
          product: item.product,
          name: item.name,
          reason: item.cancellationReason,
          ...item.refund,
        });
      }
    }
    refunds.sort((a, b) => new Date(b.at) - new Date(a.at));
    res.json({ success: true, refunds: refunds.slice(0, 50) });
  } catch (error) {
    serverError(res, error, "Failed to get refunds");
  }
};

// Delete Transaction (Admin)
export const deleteTransaction = async (req, res) => {
  try {
    const { id } = req.params;
    const transaction = await Transaction.findById(id);
    if (!transaction) return res.status(404).json({ message: "Transaction not found" });
    await Transaction.findByIdAndDelete(id);
    res.json({ success: true, message: "Transaction deleted successfully" });
  } catch (error) {
    serverError(res, error, "Failed to delete transaction");
  }
};

// Get all user transactions
export const getAllUserTransactions = async (req, res) => {
  try {
    const transactions = await Transaction.find({ user: req.user._id }).populate([
      { path: "order", select: "totalPrice isPaid orderStatus paidAt" },
      { path: "user", select: "name email" },
    ]);
    res.json({ success: true, transactions });
  } catch (error) {
    serverError(res, error, "Failed to get user transactions");
  }
};

// Get all transactions for a specific user (Admin)
export const getUserTransactions = async (req, res) => {
  try {
    const { userId } = req.params;
    const transactions = await Transaction.find({ user: userId }).populate([
      { path: "order", select: "totalPrice isPaid orderStatus paidAt" },
      { path: "user", select: "name email" },
    ]);
    res.json({ success: true, transactions });
  } catch (error) {
    serverError(res, error, "Failed to get user transactions");
  }
};

// Update transaction status (Admin)
export const updateTransactionStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    if (!TRANSACTION_STATUSES.includes(status)) {
      return res.status(400).json({
        message: `Status must be one of: ${TRANSACTION_STATUSES.join(", ")}`,
      });
    }
    const transaction = await Transaction.findById(id);
    if (!transaction) return res.status(404).json({ message: "Transaction not found" });
    transaction.status = status;
    await transaction.save();
    res.json({ success: true, message: "Transaction status updated successfully", transaction });
  } catch (error) {
    serverError(res, error, "Failed to update transaction status");
  }
};

// Get seller transactions (Seller)
export const getSellerTransactions = async (req, res) => {
  try {
    const transactions = await SellerTransaction.find({ seller: req.user._id }).populate([
      { path: "sellerOrder", select: "totalPrice isPaid orderStatus paidAt" },
      { path: "seller", select: "name email" },
    ]);
    const totalSales = transactions.reduce((sum, tx) => {
      return tx.status === "success" ? sum + tx.amount : sum;
    }, 0);
    res.json({ success: true, transactions, totalSales });
  } catch (error) {
    serverError(res, error, "Failed to get seller transactions");
  }
};
