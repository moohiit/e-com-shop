import mongoose from "mongoose";
import Return from "../models/Return.js";
import Order from "../models/Order.js";
import User from "../models/User.js";
import { cancelOrderLine } from "../utils/cancelOrderLine.js";
import { sendEmailInBackground } from "../utils/notify.js";
import { isDemoUserId, refuseDemo } from "../demo/guard.js";
import { orderCancelledEmail } from "../utils/emailTemplates.js";
import { serverError } from "../utils/http.js";

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

/* ---------- User: Create Return Request ---------- */
export const createReturnRequest = async (req, res) => {
  try {
    const { orderId, productId, reason } = req.body;

    if (!orderId || !productId || !reason) {
      return res
        .status(400)
        .json({ success: false, message: "Order ID, product ID, and reason are required." });
    }

    if (!isValidObjectId(orderId) || !isValidObjectId(productId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid order or product ID." });
    }

    const order = await Order.findById(orderId);
    if (!order || order.user.toString() !== req.user._id.toString()) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found." });
    }

    const orderItem = order.orderItems.find(
      (item) => item.product.toString() === productId
    );
    if (!orderItem) {
      return res
        .status(404)
        .json({ success: false, message: "Item not found in order." });
    }

    if (!orderItem.isDelivered) {
      return res
        .status(400)
        .json({ success: false, message: "Item must be delivered before requesting a return." });
    }

    if (orderItem.isCancelled) {
      return res
        .status(400)
        .json({ success: false, message: "Item is already cancelled." });
    }

    // Check 7-day return window
    const deliveredAt = new Date(orderItem.deliveredAt);
    const daysSinceDelivery = (Date.now() - deliveredAt.getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceDelivery > 7) {
      return res
        .status(400)
        .json({ success: false, message: "Return window has expired (7 days after delivery)." });
    }

    // Check for existing return request
    const existing = await Return.findOne({ order: orderId, product: productId });
    if (existing) {
      return res
        .status(400)
        .json({ success: false, message: "A return request already exists for this item." });
    }

    const refundAmount = orderItem.price * orderItem.quantity;

    const returnRequest = await Return.create({
      order: orderId,
      user: req.user._id,
      seller: orderItem.seller,
      product: productId,
      itemName: orderItem.name,
      quantity: orderItem.quantity,
      refundAmount,
      reason,
    });

    res.status(201).json({ success: true, returnRequest });
  } catch (err) {
    if (err.code === 11000) {
      return res
        .status(400)
        .json({ success: false, message: "A return request already exists for this item." });
    }
    serverError(res, err);
  }
};

/* ---------- User: Get My Return Requests ---------- */
export const getMyReturns = async (req, res) => {
  try {
    const returns = await Return.find({ user: req.user._id })
      .populate("product", "name images")
      .populate("order", "_id createdAt")
      .sort({ createdAt: -1 });

    res.json({ success: true, returns });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Seller: Get Return Requests ---------- */
export const getSellerReturns = async (req, res) => {
  try {
    const { status } = req.query;
    const query = { seller: req.user._id };
    if (status) query.status = status;

    const returns = await Return.find(query)
      .populate("product", "name images")
      .populate("user", "name email")
      .populate("order", "_id createdAt paymentMethod isPaid")
      .sort({ createdAt: -1 });

    res.json({ success: true, returns });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Seller: Approve Return ---------- */
export const approveReturn = async (req, res) => {
  try {
    const { id } = req.params;
    const { sellerNote } = req.body;

    const returnRequest = await Return.findById(id);
    if (!returnRequest) {
      return res.status(404).json({ success: false, message: "Return request not found." });
    }

    if (returnRequest.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }

    // The shared demo seller may answer the sample returns, but not a return
    // requested by a real customer.
    if (req.user.isDemo && !(await isDemoUserId(returnRequest.user))) {
      return refuseDemo(res);
    }

    if (returnRequest.status !== "Pending") {
      return res.status(400).json({ success: false, message: "Return request is not pending." });
    }

    // Claim the return: only the request that moves it out of Pending goes
    // on, so a double click cannot refund or restock it twice. "Approved"
    // means approved with the refund not (yet) through.
    const claimed = await Return.findOneAndUpdate(
      { _id: returnRequest._id, seller: req.user._id, status: "Pending" },
      { $set: { status: "Approved", sellerNote: sellerNote || "", resolvedAt: new Date() } },
      { returnDocument: "after" }
    );
    if (!claimed) {
      return res.status(400).json({ success: false, message: "Return request is not pending." });
    }

    // The item goes back to the seller's stock and the buyer is refunded
    // (seller is the actor — they own this return).
    const cancelled = await cancelOrderLine({
      orderId: claimed.order,
      productId: claimed.product,
      reason: `Return approved: ${claimed.reason}`,
      delivered: true,
      refund: { amount: claimed.refundAmount, actor: req.user },
    });
    if (!cancelled) {
      // The item is not in the order as a delivered item any more (or the
      // order is gone). Nothing was refunded or restocked: undo the claim.
      await Return.updateOne(
        { _id: claimed._id, status: "Approved" },
        { $set: { status: "Pending" }, $unset: { resolvedAt: 1 } }
      );
      return res.status(409).json({
        success: false,
        message: "This item is no longer a delivered item of its order, so it cannot be refunded here.",
      });
    }

    if (cancelled.refund.refunded) {
      claimed.status = "Refunded";
      claimed.refundId = cancelled.refund.refundId;
      await claimed.save();
    }

    // Send email to buyer. The return stands either way; a refund Razorpay
    // refused is sent by hand (the admin Payments page lists it).
    try {
      const buyer = await User.findById(claimed.user).select("name email");
      if (buyer?.email) {
        const { subject, html } = orderCancelledEmail(
          cancelled.order,
          buyer.name,
          claimed.itemName,
          `Return approved — refund of ₹${claimed.refundAmount.toFixed(2)} will be processed`
        );
        sendEmailInBackground(buyer.email, subject, html, "Return approval email");
      }
    } catch (emailErr) {
      console.error("Return approval email failed:", emailErr.message);
    }

    if (!cancelled.refund.refunded) {
      return res.status(502).json({
        success: false,
        returnRequest: claimed,
        refund: cancelled.refund,
        message: `The return is approved and the item is back in stock, but the refund failed: ${cancelled.refund.message}`,
      });
    }

    res.json({ success: true, returnRequest: claimed, message: "Return approved and refund processed." });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Seller: Reject Return ---------- */
export const rejectReturn = async (req, res) => {
  try {
    const { id } = req.params;
    const { sellerNote } = req.body;

    if (!sellerNote) {
      return res.status(400).json({ success: false, message: "Rejection reason is required." });
    }

    const returnRequest = await Return.findById(id);
    if (!returnRequest) {
      return res.status(404).json({ success: false, message: "Return request not found." });
    }

    if (returnRequest.seller.toString() !== req.user._id.toString()) {
      return res.status(403).json({ success: false, message: "Not authorized." });
    }

    if (req.user.isDemo && !(await isDemoUserId(returnRequest.user))) {
      return refuseDemo(res);
    }

    if (returnRequest.status !== "Pending") {
      return res.status(400).json({ success: false, message: "Return request is not pending." });
    }

    returnRequest.status = "Rejected";
    returnRequest.sellerNote = sellerNote;
    returnRequest.resolvedAt = new Date();
    await returnRequest.save();

    res.json({ success: true, returnRequest, message: "Return request rejected." });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Admin: Get All Returns ---------- */
export const getAllReturns = async (req, res) => {
  try {
    const { status } = req.query;
    const query = {};
    if (["Pending", "Approved", "Rejected", "Refunded"].includes(status)) query.status = status;

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 20, 1), 50);

    const [returns, total, counts] = await Promise.all([
      Return.find(query)
        .populate("product", "name images")
        .populate("user", "name email")
        .populate("seller", "name email")
        .populate("order", "_id createdAt paymentMethod isPaid")
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
      Return.countDocuments(query),
      Return.aggregate([{ $group: { _id: "$status", count: { $sum: 1 } } }]),
    ]);

    res.json({
      success: true,
      returns,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      // How many returns are in each status, for the filter tabs.
      counts: Object.fromEntries(counts.map((c) => [c._id, c.count])),
    });
  } catch (err) {
    serverError(res, err, "Failed to fetch returns");
  }
};
