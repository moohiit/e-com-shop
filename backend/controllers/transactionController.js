import crypto from "crypto";
import { razorpayInstance } from "../config/razorpay.js";
import Address from "../models/Address.js";
import Transaction from "../models/Transaction.js";
import SellerTransaction from "../models/SellerTransaction.js";
import User from "../models/User.js";
import { sendEmailInBackground } from "../utils/notify.js";
import { orderConfirmationEmail } from "../utils/emailTemplates.js";
import { isObjectId } from "../utils/validate.js";
import {
  parseOrderItems,
  priceOrderItems,
  reserveStock,
  releaseStock,
  toPaise,
} from "../utils/pricing.js";
import { placeOrder, PAYMENT_ONLINE } from "../utils/placeOrder.js";
import {
  DEMO_ORDER_REFUSAL,
  onlySampleProducts,
  razorpayIsInTestMode,
  refuseDemo,
} from "../demo/guard.js";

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

/** Sends the whole payment back. Returns whether Razorpay accepted the refund. */
const refundPayment = async (paymentId, reason) => {
  try {
    await razorpayInstance.payments.refund(paymentId, {
      speed: "normal",
      notes: { reason },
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

/**
 * Ends a request where the buyer has paid but no order can be created:
 * refunds the payment and says so.
 */
const refuseAndRefund = async (res, status, message, paymentId) => {
  const refunded = await refundPayment(paymentId, message);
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
  let reserved = [];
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

    // 2. Validate the cart and the address
    const parsed = parseOrderItems(orderData.orderItems);
    if (parsed.error) {
      return refuseAndRefund(res, 400, `${parsed.error}.`, razorpayPaymentId);
    }

    const { shippingAddress } = orderData;
    const ownsAddress =
      isObjectId(shippingAddress) &&
      (await Address.exists({ _id: shippingAddress, user: req.user._id }));
    if (!ownsAddress) {
      return refuseAndRefund(res, 400, "The delivery address is not one of yours.", razorpayPaymentId);
    }

    // 2b. The demo shopper: same two rules as when the payment was started
    if (
      req.user.isDemo &&
      (!razorpayIsInTestMode() ||
        !(await onlySampleProducts(parsed.items.map((i) => i.product))))
    ) {
      return refuseAndRefund(res, 403, "The demo can only order the sample products.", razorpayPaymentId);
    }

    // 3. Price the cart on the server and compare it with what was collected
    const priced = await priceOrderItems(parsed.items);
    if (priced.error) {
      return refuseAndRefund(res, priced.status, `${priced.error}.`, razorpayPaymentId);
    }

    if (Number(razorpayOrder.amount) !== toPaise(priced.totalPrice)) {
      console.error(
        `Payment amount mismatch for ${razorpayPaymentId}: collected ${razorpayOrder.amount} paise, order is ${toPaise(priced.totalPrice)} paise`
      );
      return refuseAndRefund(
        res,
        400,
        "The amount paid does not match the order total.",
        razorpayPaymentId
      );
    }

    // 4. Atomically reserve stock
    const stock = await reserveStock(priced.lines);
    if (stock.error) {
      return refuseAndRefund(res, 400, `${stock.error}.`, razorpayPaymentId);
    }
    reserved = stock.taken;

    // 5. Create the order, seller orders and payment records
    const { order: createdOrder, transaction } = await placeOrder({
      user: req.user,
      priced,
      shippingAddress,
      paymentMethod: PAYMENT_ONLINE,
      payment: { paymentId: razorpayPaymentId },
    });
    reserved = [];

    // 6. Send confirmation email
    try {
      const user = await User.findById(req.user._id).select("name email");
      if (user?.email) {
        const { subject, html } = orderConfirmationEmail(createdOrder, user.name);
        sendEmailInBackground(user.email, subject, html, "Order confirmation email");
      }
    } catch (emailErr) {
      console.error("Order confirmation email failed:", emailErr.message);
    }

    res.json({
      success: true,
      message: "Payment verified and order created",
      order: createdOrder,
      transactionId: transaction._id,
    });
  } catch (error) {
    console.error("Verify and create order error:", error);
    await releaseStock(reserved);

    // Two requests raced for the same payment and the other one won: the
    // order exists, so this is not a failure and nothing must be refunded.
    if (error?.code === 11000 && isNonEmptyString(razorpayPaymentId)) {
      const winner = await Transaction.findOne({
        paymentId: razorpayPaymentId,
        user: req.user._id,
      }).catch(() => null);
      if (winner) {
        return res.status(200).json({
          success: true,
          message: "Payment already processed",
          order: winner.order,
          transactionId: winner._id,
        });
      }
    }

    res.status(500).json({
      success: false,
      message:
        "Failed to create the order after payment. Contact support with your payment id for a refund.",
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
    console.error(error);
    res.status(500).json({ message: "Failed to get transaction" });
  }
};

// Get all transactions (Admin)
export const getAllTransactions = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(parseInt(req.query.limit) || 25, 100);
    const skip = (page - 1) * limit;

    const [transactions, total] = await Promise.all([
      Transaction.find()
        .populate([
          { path: "order", select: "totalPrice isPaid orderStatus paidAt" },
          { path: "user", select: "name email" },
        ])
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Transaction.countDocuments(),
    ]);

    res.json({
      success: true,
      transactions,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: "Failed to get transactions" });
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
    console.error(error);
    res.status(500).json({ message: "Failed to delete transaction" });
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
    console.error(error);
    res.status(500).json({ message: "Failed to get user transactions" });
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
    console.error(error);
    res.status(500).json({ message: "Failed to get user transactions" });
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
    console.error(error);
    res.status(500).json({ message: "Failed to update transaction status" });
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
    console.error(error);
    res.status(500).json({ message: "Failed to get seller transactions" });
  }
};
