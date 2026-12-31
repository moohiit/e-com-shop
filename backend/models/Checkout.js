import mongoose from "mongoose";

// One online checkout, written when the Razorpay window is opened. It keeps
// what the buyer is paying for, so that the order can still be placed (or the
// payment refunded) when the browser is closed before it reports back.
//
//   started        the window was opened; nothing paid yet
//   paid           Razorpay reported a captured payment (webhook) and no order
//                  exists yet; settled a couple of minutes later if the
//                  browser has not placed the order by then
//   settling       being settled right now
//   ordered        an order exists for this payment
//   refunded       no order could be placed, and the payment was refunded
//   refund_failed  no order, and Razorpay refused the refund: needs a person
export const CHECKOUT_STATUSES = ["started", "paid", "settling", "ordered", "refunded", "refund_failed"];

const DAY_MS = 24 * 60 * 60 * 1000;
// How long each record is kept. A checkout nobody paid for is of no use after a
// day or two; settled ones are kept a month for the admin's payment page.
// refund_failed has no expiry: it stays until somebody has dealt with it.
export const CHECKOUT_KEEP_MS = {
  started: 2 * DAY_MS,
  paid: 30 * DAY_MS,
  settling: 30 * DAY_MS,
  ordered: 30 * DAY_MS,
  refunded: 30 * DAY_MS,
  refund_failed: null,
};

export const expiryFor = (status) =>
  CHECKOUT_KEEP_MS[status] ? new Date(Date.now() + CHECKOUT_KEEP_MS[status]) : null;

const checkoutSchema = new mongoose.Schema(
  {
    razorpayOrderId: { type: String, required: true, unique: true },
    // Missing only for a payment the webhook reported that this server never
    // started (for example one opened before checkouts were recorded).
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    orderItems: [
      {
        _id: false,
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        quantity: { type: Number, required: true },
      },
    ],
    shippingAddress: { type: mongoose.Schema.Types.ObjectId, ref: "Address" },
    // What the server asked Razorpay to collect, in paise.
    amount: { type: Number },
    // What Razorpay says it captured, in paise.
    amountPaid: { type: Number },
    status: { type: String, enum: CHECKOUT_STATUSES, default: "started", index: true },
    paymentId: { type: String, index: true },
    paidAt: { type: Date },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
    attempts: { type: Number, default: 0 },
    // A short, plain note on how it was settled, for the admin page.
    note: { type: String, maxlength: 300 },
    expiresAt: { type: Date, default: () => expiryFor("started") },
  },
  { timestamps: true }
);

// MongoDB removes a record once its expiresAt has passed (never when it is null).
checkoutSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const Checkout = mongoose.model("Checkout", checkoutSchema);

export default Checkout;
