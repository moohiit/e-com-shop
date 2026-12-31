import Order from "../models/Order.js";
import SellerOrder from "../models/SellerOrder.js";
import Product from "../models/Product.js";
import User from "../models/User.js";
import { sendEmailInBackground } from "../utils/notify.js";
import { orderConfirmationEmail, orderCancelledEmail } from "../utils/emailTemplates.js";
import { processRefund } from "./refundController.js";
import Address from "../models/Address.js";
import { isObjectId } from "../utils/validate.js";
import {
  parseOrderItems,
  priceOrderItems,
  reserveStock,
  releaseStock,
} from "../utils/pricing.js";
import { placeOrder, PAYMENT_COD } from "../utils/placeOrder.js";
import { DEMO_ORDER_REFUSAL, onlySampleProducts } from "../demo/guard.js";
import { serverError } from "../utils/http.js";

// 🚀 Create Order with Seller Orders (cash on delivery)
// Online payments never come through here: they go through
// /api/transactions/initiate and /verify-and-create, which only create an
// order once Razorpay confirms the money.
export const createOrder = async (req, res) => {
  let reserved = [];
  try {
    const parsed = parseOrderItems(req.body.orderItems);
    if (parsed.error) {
      return res.status(400).json({ success: false, message: parsed.error });
    }

    const { shippingAddress } = req.body;
    const ownsAddress =
      isObjectId(shippingAddress) &&
      (await Address.exists({ _id: shippingAddress, user: req.user._id }));
    if (!ownsAddress) {
      return res
        .status(400)
        .json({ success: false, message: "Choose one of your saved addresses" });
    }

    // The shared demo shopper buys from the sample catalogue only.
    if (req.user.isDemo && !(await onlySampleProducts(parsed.items.map((i) => i.product)))) {
      return res.status(403).json(DEMO_ORDER_REFUSAL);
    }

    // Every price, the shipping fee and the total come from the database.
    const priced = await priceOrderItems(parsed.items);
    if (priced.error) {
      return res.status(priced.status).json({ success: false, message: priced.error });
    }

    const stock = await reserveStock(priced.lines);
    if (stock.error) {
      return res.status(400).json({ success: false, message: stock.error });
    }
    reserved = stock.taken;

    const { order: createdOrder } = await placeOrder({
      user: req.user,
      priced,
      shippingAddress,
      paymentMethod: PAYMENT_COD,
    });
    reserved = [];

    // Send order confirmation email
    try {
      const user = await User.findById(req.user._id).select("name email");
      if (user?.email) {
        const { subject, html } = orderConfirmationEmail(createdOrder, user.name);
        sendEmailInBackground(user.email, subject, html, "Order confirmation email");
      }
    } catch (emailErr) {
      console.error("Order confirmation email failed:", emailErr.message);
    }

    res.status(201).json({
      order: createdOrder,
      message: "Order created successfully",
      success: true,
    });
  } catch (error) {
    console.error("Order creation error:", error);
    await releaseStock(reserved);
    res.status(500).json({
      success: false,
      message: "Failed to create order",
    });
  }
};

// 🚀 Get My Orders
export const getMyOrders = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;
    
    const totalOrders = await Order.countDocuments({ user: req.user._id });
    const totalPages = Math.ceil(totalOrders / limit);

    const orders = await Order.find({ user: req.user._id })
      .populate([
        { path: "user", select: "name email" },
        {
          path: "shippingAddress",
          select: "fullName mobileNumber pincode city state locality flatOrBuilding landmark addressType",
        },
        {
          path: "orderItems.product",
          select: "name description brand basePrice discountPercentage taxPercentage images categories isActive",
          populate: {
            path: "categories",
            select: "name slug",
          },
        },
        {
          path: "sellerOrders",
          populate: {
            path: "seller",
            select: "name email",
          },
        },
      ])
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    res.json({
      orders,
      totalPages,
      currentPage: page,
      success: true,
      message: "My orders fetched successfully",
    });
  } catch (error) {
    console.error("Get my orders error:", error);
    serverError(res, error, "Failed to fetch orders");
  }
};

// 🚀 Get Order by ID (Admin/User)
export const getOrderById = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate([
      { path: "user", select: "name email" },
      {
        path: "shippingAddress",
        select: "fullName mobileNumber pincode city state locality flatOrBuilding landmark addressType",
      },
      {
        path: "orderItems.product",
        select: "name description brand basePrice discountPercentage taxPercentage images categories isActive",
        populate: {
          path: "categories",
          select: "name slug",
        },
      },
      {
        path: "sellerOrders",
        populate: {
          path: "seller",
          select: "name email",
        },
      },
    ]);

    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }

    if (
      req.user.role !== "admin" &&
      order.user._id.toString() !== req.user._id.toString()
    ) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized to view this order" });
    }

    res.json({ order, success: true, message: "Order fetched successfully" });
  } catch (error) {
    console.error("Get order by ID error:", error);
    serverError(res, error, "Failed to fetch order");
  }
};

// Item statuses and payment kinds the admin order list can be filtered by.
const ITEM_STATUSES = ["Processing", "Shipped", "Delivered", "Cancelled"];
const PAYMENT_FILTERS = { cod: PAYMENT_COD, online: "Online Payment" };

// 🚀 Admin - Get All Orders
// ?page=1&limit=10 (at most 50), optional ?status=<an item status> (orders
// with at least one item in it), ?payment=cod|online and ?q=<order number>
// (the end of the order id, as shown to people).
export const getAllOrders = async (req, res) => {
  try {
    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 50);
    const skip = (page - 1) * limit;

    const filter = {};
    if (ITEM_STATUSES.includes(req.query.status)) {
      filter["orderItems.orderStatus"] = req.query.status;
    }
    if (PAYMENT_FILTERS[req.query.payment]) {
      filter.paymentMethod = PAYMENT_FILTERS[req.query.payment];
    }
    const q = typeof req.query.q === "string" ? req.query.q.trim().replace(/^#/, "") : "";
    if (q) {
      if (!/^[a-f\d]{1,24}$/i.test(q)) {
        return res.json({ orders: [], total: 0, totalPages: 0, currentPage: page, success: true });
      }
      // The id is hex; match the end of it as text.
      filter.$expr = {
        $regexMatch: { input: { $toString: "$_id" }, regex: `${q.toLowerCase()}$` },
      };
    }

    const totalOrders = await Order.countDocuments(filter);
    const totalPages = Math.ceil(totalOrders / limit);

    const orders = await Order.find(filter)
      .populate([
        { path: "user", select: "name email" },
        {
          path: "shippingAddress",
          select: "fullName mobileNumber pincode city state locality flatOrBuilding landmark addressType",
        },
        {
          path: "orderItems.product",
          select: "name brand images isActive",
        },
        {
          path: "sellerOrders",
          select: "seller totalPrice isPaid",
          populate: {
            path: "seller",
            select: "name email",
          },
        },
      ])
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    res.json({
      orders,
      total: totalOrders,
      totalPages,
      currentPage: page,
      success: true,
      message: "All orders fetched successfully",
    });
  } catch (error) {
    console.error("Get all orders error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch orders",
    });
  }
};

// 🚀 Admin - Delete Order
export const deleteOrder = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res
        .status(404)
        .json({ success: false, message: "Order not found" });
    }

    // Restore product stock before deleting
    for (const item of order.orderItems) {
      const product = await Product.findById(item.product);
      if (product) {
        product.stock += item.quantity;
        await product.save();
      }
    }

    // Delete all linked SellerOrders
    await SellerOrder.deleteMany({ _id: { $in: order.sellerOrders } });

    await Order.findByIdAndDelete(req.params.id);

    res.json({
      success: true,
      message: "Order and associated seller orders deleted successfully",
    });
  } catch (error) {
    console.error("Delete order error:", error);
    serverError(res, error, "Failed to delete order");
  }
};

// 🚀 Buyer - Cancel Specific Order Item
export const cancelOrderItem = async (req, res) => {
  try {
    const { reason, productId } = req.body;
    
    if (!reason || !productId) {
      return res.status(400).json({
        success: false,
        message: "Cancellation reason and product ID are required",
      });
    }

    const order = await Order.findById(req.params.id);
    
    if (!order || order.user._id.toString() !== req.user._id.toString()) {
      return res.status(404).json({ 
        success: false, 
        message: "Order not found or not authorized" 
      });
    }

    // Find the order item to cancel
    const orderItem = order.orderItems.find(
      (item) => item.product.toString() === productId
    );
    
    if (!orderItem) {
      return res.status(404).json({ 
        success: false, 
        message: "Product not found in order" 
      });
    }

    // Check if the item is already delivered or cancelled
    if (orderItem.isDelivered || orderItem.isCancelled) {
      return res.status(400).json({ 
        success: false, 
        message: "Order item cannot be cancelled" 
      });
    }

    // Update order item status
    orderItem.cancellationReason = reason;
    orderItem.isCancelled = true;
    orderItem.cancelledAt = new Date();
    orderItem.orderStatus = "Cancelled";

    // Restore product stock
    const product = await Product.findById(productId);
    if (product) {
      product.stock += orderItem.quantity;
      await product.save();
    }

    // Update corresponding SellerOrder item
    const sellerOrder = await SellerOrder.findOne({
      order: order._id,
      seller: orderItem.seller,
    });
    
    if (sellerOrder) {
      const sellerOrderItem = sellerOrder.items.find(
        (item) => item.product.toString() === productId
      );
      
      if (sellerOrderItem) {
        sellerOrderItem.cancellationReason = reason;
        sellerOrderItem.isCancelled = true;
        sellerOrderItem.cancelledAt = new Date();
        sellerOrderItem.orderStatus = "Cancelled";
        await sellerOrder.save();
      }
    }

    await order.save();

    // Auto-refund for paid online orders.
    // Refund = item value (price * qty). If this cancellation is the LAST active
    // item in the order, also refund the shipping charge (the order is fully cancelled).
    let refundInfo = null;
    if (order.isPaid && order.paymentMethod !== "Cash on Delivery") {
      let refundAmount = orderItem.price * orderItem.quantity;
      const stillActive = order.orderItems.some((it) => !it.isCancelled);
      if (!stillActive) {
        refundAmount += order.shippingPrice || 0;
      }
      refundAmount = +refundAmount.toFixed(2);
      const result = await processRefund(order._id, refundAmount, req.user);
      refundInfo = result.success
        ? {
            refunded: true,
            refundId: result.refundId,
            amount: refundAmount,
            method: result.method || "original_payment",
            message: result.message || "Refund will be credited to your original payment method within 5-7 business days.",
          }
        : { refunded: false, message: result.message };
    }

    // Send cancellation email
    try {
      const user = await User.findById(req.user._id).select("name email");
      if (user?.email) {
        const { subject, html } = orderCancelledEmail(
          order, user.name, orderItem.name, reason
        );
        sendEmailInBackground(user.email, subject, html, "Cancellation email");
      }
    } catch (emailErr) {
      console.error("Cancellation email failed:", emailErr.message);
    }

    res.json({
      success: true,
      message: "Order item cancelled successfully",
      order,
      refund: refundInfo,
    });
  } catch (error) {
    serverError(res, error, "Failed to cancel order item");
  }
};