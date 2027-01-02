// Cancelling one item of an order: by the buyer, by its seller, or when the
// seller approves a return. All three end here, so they restock and refund
// the same way.
//
// Each step used to be "read the order, check the item's status, refund, then
// save". Two requests for the same item (a double click, or the buyer and the
// seller at the same moment) both passed the check, so the item was refunded
// twice and its stock put back twice. Now the item is claimed first, in one
// conditional update of the order: only the request whose update changed it
// goes on, and only that request restocks and refunds.
import Order from "../models/Order.js";
import SellerOrder from "../models/SellerOrder.js";
import Product from "../models/Product.js";
import { processRefund } from "../controllers/refundController.js";
import { PAYMENT_COD } from "./placeOrder.js";

/** True when the buyer paid this order online, so cancelling an item sends money back. */
export const paidOnline = (order) => Boolean(order?.isPaid) && order.paymentMethod !== PAYMENT_COD;

/**
 * What cancelling this item refunds: the item, and the shipping fee as well
 * when no other item of the order is left (the whole order is cancelled).
 * `order` is the order as it is after the item was cancelled.
 */
export const cancellationRefund = (order, line) => {
  let amount = line.price * line.quantity;
  if (!order.orderItems.some((it) => !it.isCancelled)) amount += order.shippingPrice || 0;
  return +amount.toFixed(2);
};

// Said to whoever cancelled, when Razorpay refused the refund.
const byHand = (reason) =>
  `${reason || "Refund failed"}. It has been recorded, and the ShopEase team will send it by hand.`;

const lineOf = (order, productId) =>
  order.orderItems.find((it) => it.product.toString() === String(productId));

/** Writes the outcome of the refund onto the order item. */
const recordRefund = (orderId, productId, refund) =>
  Order.updateOne(
    { _id: orderId },
    { $set: { "orderItems.$[line].refund": refund } },
    { arrayFilters: [{ "line.product": productId }] }
  );

/**
 * Cancels one item of an order once, puts its stock back and, when money is
 * due, refunds it.
 *
 *   orderId, productId  the item (an order holds each product once)
 *   reason              stored as the cancellation reason
 *   owner               extra conditions on the order, e.g. { user } for a buyer
 *   line                extra conditions on the item, e.g. { seller }
 *   delivered           true for a return: the item has been delivered
 *   refund              null when nothing is due, else
 *                       { amount: number | (orderAfter, line) => number, actor }
 *
 * The refund is decided by the caller before the claim, from the order it has
 * already read: whether an order was paid online never changes after it is
 * placed. The item is marked "refund pending" in the same update that claims
 * it, so if the server stops before Razorpay answers, the admin Payments page
 * still shows that money is owed.
 *
 * Returns null when the item could not be claimed (already cancelled,
 * delivered, or another request took it a moment earlier). Otherwise
 * { order, line, refund }, where refund is null when nothing was due, or
 * { refunded, amount, refundId?, method?, message }.
 */
export const cancelOrderLine = async ({
  orderId,
  productId,
  reason,
  owner = {},
  line: lineMatch = {},
  delivered = false,
  refund = null,
}) => {
  const now = new Date();
  const claimable = {
    product: productId,
    isCancelled: { $ne: true },
    isDelivered: delivered ? true : { $ne: true },
    ...lineMatch,
  };
  const cancelled = {
    isCancelled: true,
    cancelledAt: now,
    cancellationReason: reason,
    orderStatus: "Cancelled",
  };
  const set = Object.fromEntries(
    Object.entries(cancelled).map(([field, value]) => [`orderItems.$[line].${field}`, value])
  );
  if (refund) set["orderItems.$[line].refund"] = { status: "pending", at: now };

  const order = await Order.findOneAndUpdate(
    { _id: orderId, ...owner, orderItems: { $elemMatch: claimable } },
    { $set: set },
    {
      arrayFilters: [Object.fromEntries(Object.entries(claimable).map(([k, v]) => [`line.${k}`, v]))],
      returnDocument: "after",
    }
  );
  if (!order) return null;
  const line = lineOf(order, productId);

  // The seller's copy of the item says the same.
  await SellerOrder.updateOne(
    { order: order._id, seller: line.seller },
    {
      $set: Object.fromEntries(
        Object.entries(cancelled).map(([field, value]) => [`items.$[line].${field}`, value])
      ),
    },
    { arrayFilters: [{ "line.product": productId, "line.isCancelled": { $ne: true } }] }
  );

  // In one step, so two restocks of different items cannot overwrite each other.
  await Product.updateOne({ _id: productId }, { $inc: { stock: line.quantity } });

  if (!refund) return { order, line, refund: null };

  const amount = typeof refund.amount === "function" ? refund.amount(order, line) : refund.amount;
  const result = await processRefund(order._id, amount, refund.actor, { productId });
  const record = result.success
    ? {
        status: "refunded",
        amount,
        refundId: result.refundId,
        method: result.method || "original_payment",
        at: new Date(),
      }
    : {
        status: "failed",
        amount,
        note: String(result.message || "Refund failed").slice(0, 300),
        at: new Date(),
      };
  try {
    await recordRefund(order._id, productId, record);
  } catch (err) {
    // The item stays "refund pending", which the admin page also shows.
    console.error("Could not record the refund for order", String(order._id), err.message);
  }
  line.refund = record;

  return {
    order,
    line,
    refund: result.success
      ? {
          refunded: true,
          refundId: result.refundId,
          amount,
          method: record.method,
          message:
            result.message ||
            "Refund will be credited to your original payment method within 5-7 business days.",
        }
      : { refunded: false, amount, message: byHand(result.message) },
  };
};
