import mongoose from "mongoose";

export const REFUND_STATUSES = ["pending", "refunded", "failed"];

const orderSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },

    orderItems: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "Product",
          required: true,
        },
        name: { type: String, required: true },
        quantity: { type: Number, required: true },
        price: { type: Number, required: true }, // Final price including taxes
        basePrice: { type: Number, required: true }, // Base price without discount
        discountPercentage: { type: Number, default: 0 },
        discountAmount: { type: Number, default: 0 },
        taxPercentage: { type: Number, default: 0 },
        taxAmount: { type: Number, default: 0 },
        seller: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        orderStatus: {
          type: String,
          enum: ["Processing", "Shipped", "Delivered", "Cancelled"],
          default: "Processing",
        },
        isCancelled: { type: Boolean, default: false },
        cancelledAt: { type: Date },
        cancellationReason: { type: String },
        isDelivered: { type: Boolean, default: false },
        deliveredAt: { type: Date },
        // Set when the seller marks the item shipped (both optional).
        carrier: { type: String, trim: true, maxlength: 40 },
        trackingNumber: { type: String, trim: true, maxlength: 40 },
        shippedAt: { type: Date },
        // The money sent back for this item, when it was cancelled or returned
        // on a paid order (utils/cancelOrderLine.js). Absent when nothing was
        // due, for example a cash-on-delivery item cancelled before delivery.
        //   pending   the refund was started; if it stays here the server
        //             stopped half way, and the admin Payments page shows it
        //   refunded  Razorpay (or, for cash on delivery, the bank-transfer
        //             queue) has it
        //   failed    Razorpay refused it: a person must send it by hand
        refund: {
          status: { type: String, enum: REFUND_STATUSES },
          amount: { type: Number },
          refundId: { type: String },
          method: { type: String }, // original_payment | bank_transfer
          note: { type: String, maxlength: 300 }, // why it failed
          at: { type: Date },
        },
      },
    ],

    shippingAddress: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Address",
      required: true,
    },

    paymentMethod: { type: String, required: true }, // COD, Razorpay, etc.
    transaction: { type: mongoose.Schema.Types.ObjectId, ref: "Transaction" },

    itemsPrice: { type: Number, required: true }, // Total base price
    totalDiscount: { type: Number, required: true, default: 0 }, // Total discount amount
    shippingPrice: { type: Number, required: true },
    taxPrice: { type: Number, required: true }, // Total tax amount
    totalPrice: { type: Number, required: true }, // Final total

    isPaid: { type: Boolean, default: false },
    paidAt: { type: Date },
    sellerOrders: [
      { type: mongoose.Schema.Types.ObjectId, ref: "SellerOrder" },
    ],
  },
  { timestamps: true }
);

const Order = mongoose.model("Order", orderSchema);
export default Order;
