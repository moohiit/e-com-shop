import SellerOrder from "../models/SellerOrder.js";
import Order from "../models/Order.js";
import Product from "../models/Product.js";
import User from "../models/User.js";
import Return from "../models/Return.js";
import { str } from "../utils/validate.js";
import { sendEmailInBackground } from "../utils/notify.js";
import { isDemoUserId, refuseDemo } from "../demo/guard.js";
import {
  orderShippedEmail,
  orderDeliveredEmail,
  orderCancelledEmail,
} from "../utils/emailTemplates.js";
import { serverError } from "../utils/http.js";
import { cancelOrderLine, cancellationRefund, paidOnline } from "../utils/cancelOrderLine.js";

// What a seller may set an item to here (cancelling has its own route).
const SETTABLE_STATUSES = ["Processing", "Shipped", "Delivered"];
// Courier tracking numbers: letters, digits and dashes.
const TRACKING_RE = /^[A-Za-z0-9-]{4,40}$/;

// 🚀 Seller - Get all their orders
export const getSellerOrders = async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = 10;
    const skip = (page - 1) * limit;

    const totalOrders = await SellerOrder.countDocuments({
      seller: req.user._id,
    });

    const totalPages = Math.ceil(totalOrders / limit);

    const orders = await SellerOrder.find({ seller: req.user._id })
      .populate("seller", "name email")
      .populate({
        path: "order",
        populate: [
          { path: "user", select: "name email" },
          {
            path: "shippingAddress",
            select:
              "fullName mobileNumber pincode city state locality flatOrBuilding landmark addressType",
          },
        ],
        select: "shippingAddress paymentMethod totalPrice user isPaid",
      })
      .populate({
        path: "items.product",
        select:
          "name description brand basePrice discountPercentage taxPercentage images categories isActive",
        populate: {
          path: "categories",
          select: "name slug",
        },
      })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    res.status(200).json({
      success: true,
      message: "Seller orders fetched successfully",
      orders,
      totalPages,
      currentPage: page,
    });
  } catch (error) {
    console.error("Get seller orders error:", error);
    serverError(res, error, "Failed to fetch seller orders");
  }
};

// 🚀 Seller - Get single order
export const getSellerOrderById = async (req, res) => {
  try {
    const order = await SellerOrder.findById(req.params.id)
      .populate("seller", "name email")
      .populate({
        path: "order",
        populate: [
          { path: "user", select: "name email" },
          {
            path: "shippingAddress",
            select:
              "fullName mobileNumber pincode city state locality flatOrBuilding landmark addressType",
          },
        ],
        select: "shippingAddress paymentMethod totalPrice user isPaid paidAt",
      })
      .populate({
        path: "items.product",
        select:
          "name description brand basePrice discountPercentage taxPercentage images categories isActive",
        populate: {
          path: "categories",
          select: "name slug",
        },
      });

    if (!order || order.seller._id.toString() !== req.user._id.toString()) {
      return res.status(404).json({
        success: false,
        message: "Order not found or not authorized",
      });
    }

    res.json({
      order,
      success: true,
      message: "Seller order fetched successfully",
    });
  } catch (error) {
    console.error("Get seller order by ID error:", error);
    serverError(res, error, "Failed to fetch seller order");
  }
};

// 🚀 Seller - Update order item status
export const updateSellerOrderItemStatus = async (req, res) => {
  try {
    const { productId, status } = req.body;

    if (typeof productId !== "string" || !productId || !status) {
      return res.status(400).json({
        success: false,
        message: "Product ID and status are required",
      });
    }
    // Cancelling has its own route, because it refunds and restocks.
    if (!SETTABLE_STATUSES.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Status must be one of: ${SETTABLE_STATUSES.join(", ")}`,
      });
    }

    // Shipping details, both optional; a tracking number needs its carrier.
    const carrier = str(req.body.carrier, { max: 40 });
    const trackingNumber = str(req.body.trackingNumber, { max: 40 });
    if (status === "Shipped" && trackingNumber) {
      if (!TRACKING_RE.test(trackingNumber)) {
        return res.status(400).json({
          success: false,
          message: "A tracking number has 4 to 40 letters, digits or dashes",
        });
      }
      if (!carrier) {
        return res.status(400).json({ success: false, message: "Say which courier the tracking number is for" });
      }
    }

    const sellerOrder = await SellerOrder.findById(req.params.id);

    if (
      !sellerOrder ||
      sellerOrder.seller.toString() !== req.user._id.toString()
    ) {
      return res.status(404).json({
        success: false,
        message: "Order not found or not authorized",
      });
    }

    // The shared demo seller may work through the sample orders, but not an
    // order placed by a real customer.
    if (req.user.isDemo && !(await isDemoUserId(sellerOrder.user))) {
      return refuseDemo(res);
    }

    const orderItem = sellerOrder.items.find(
      (item) => item.product.toString() === productId
    );

    if (!orderItem) {
      return res.status(404).json({
        success: false,
        message: "Product not found in order",
      });
    }

    if (orderItem.isCancelled) {
      return res.status(400).json({
        success: false,
        message: "Cannot update status of cancelled item",
      });
    }
    // Delivery starts the return window and, for cash on delivery, marks the
    // order paid, so it is not undone here; the buyer can ask for a return.
    if (orderItem.isDelivered) {
      return res.status(400).json({
        success: false,
        message: "A delivered item cannot be changed",
      });
    }

    // The same change goes on the seller's copy and on the buyer's order.
    const applyStatus = (item) => {
      item.orderStatus = status;
      if (status === "Shipped") {
        item.shippedAt = item.shippedAt || new Date();
        if (carrier) item.carrier = carrier;
        if (trackingNumber) item.trackingNumber = trackingNumber;
      }
      if (status === "Processing") {
        // Marked shipped by mistake: the shipping details go too.
        item.shippedAt = undefined;
        item.carrier = undefined;
        item.trackingNumber = undefined;
      }
      if (status === "Delivered") {
        item.isDelivered = true;
        item.deliveredAt = new Date();
      }
    };
    applyStatus(orderItem);

    // Update corresponding main Order item
    const mainOrder = await Order.findById(sellerOrder.order);

    if (mainOrder) {
      const mainOrderItem = mainOrder.orderItems.find(
        (item) => item.product.toString() === productId
      );

      if (mainOrderItem) {
        applyStatus(mainOrderItem);

        await mainOrder.save();

        // COD: auto-mark order as paid when all items are delivered
        if (
          status === "Delivered" &&
          mainOrder.paymentMethod === "Cash on Delivery" &&
          !mainOrder.isPaid
        ) {
          const allDelivered = mainOrder.orderItems.every(
            (item) => item.isDelivered || item.isCancelled
          );
          if (allDelivered) {
            mainOrder.isPaid = true;
            mainOrder.paidAt = new Date();
            await mainOrder.save();
          }
        }
      }
    }

    await sellerOrder.save();

    // Send status email to buyer
    try {
      if (status === "Shipped" || status === "Delivered") {
        const buyer = await User.findById(sellerOrder.user).select("name email");
        if (buyer?.email) {
          const emailFn = status === "Shipped" ? orderShippedEmail : orderDeliveredEmail;
          const refreshedOrder = await Order.findById(sellerOrder.order);
          const { subject, html } = emailFn(refreshedOrder, buyer.name, orderItem.name, {
            carrier: orderItem.carrier,
            trackingNumber: orderItem.trackingNumber,
          });
          sendEmailInBackground(buyer.email, subject, html, "Status update email");
        }
      }
    } catch (emailErr) {
      console.error("Status update email failed:", emailErr.message);
    }

    res.status(200).json({
      success: true,
      message: "Order item status updated",
      order: sellerOrder,
    });
  } catch (error) {
    console.error("Update seller order item status error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update order item status",
    });
  }
};

// 🚀 Seller - Cancel order item
export const cancelSellerOrderItem = async (req, res) => {
  try {
    const { productId, reason } = req.body;

    if (!productId || !reason) {
      return res.status(400).json({
        success: false,
        message: "Product ID and cancellation reason are required",
      });
    }

    const sellerOrder = await SellerOrder.findById(req.params.id);

    if (
      !sellerOrder ||
      sellerOrder.seller._id.toString() !== req.user._id.toString()
    ) {
      return res.status(404).json({
        success: false,
        message: "Order not found or not authorized",
      });
    }

    if (req.user.isDemo && !(await isDemoUserId(sellerOrder.user))) {
      return refuseDemo(res);
    }

    const orderItem = sellerOrder.items.find(
      (item) => item.product.toString() === productId
    );

    if (!orderItem) {
      return res.status(404).json({
        success: false,
        message: "Product not found in order",
      });
    }

    if (orderItem.isDelivered || orderItem.isCancelled) {
      return res.status(400).json({
        success: false,
        message: "Order item cannot be cancelled",
      });
    }

    const mainOrder = await Order.findById(sellerOrder.order);
    if (!mainOrder) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    // The buyer paid for this item, so cancelling it refunds them exactly as
    // their own cancellation would (utils/cancelOrderLine.js): the item, plus
    // the shipping fee when it was the last one left. The claim is on the
    // buyer's order, the same one their cancel button claims, so the two
    // cannot both refund it.
    const cancelled = await cancelOrderLine({
      orderId: mainOrder._id,
      productId: orderItem.product,
      reason,
      line: { seller: req.user._id },
      refund: paidOnline(mainOrder) ? { amount: cancellationRefund, actor: req.user } : null,
    });
    if (!cancelled) {
      return res.status(409).json({
        success: false,
        message: "This item has just been cancelled or has moved on. Refresh the page to see it.",
      });
    }

    // Send cancellation email to buyer
    try {
      const buyer = await User.findById(sellerOrder.user).select("name email");
      if (buyer?.email) {
        const { subject, html } = orderCancelledEmail(
          cancelled.order, buyer.name, orderItem.name, reason
        );
        sendEmailInBackground(buyer.email, subject, html, "Cancellation email");
      }
    } catch (emailErr) {
      console.error("Cancellation email failed:", emailErr.message);
    }

    res.json({
      success: true,
      message: "Order item cancelled successfully",
      order: await SellerOrder.findById(sellerOrder._id),
      refund: cancelled.refund,
    });
  } catch (error) {
    console.error("Cancel seller order item error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to cancel order item",
    });
  }
};

// 🚀 Seller - Dashboard Analytics
export const getSellerDashboard = async (req, res) => {
  try {
    const sellerId = req.user._id;

    // Summary stats
    const allOrders = await SellerOrder.find({ seller: sellerId });

    const totalOrders = allOrders.length;
    const totalRevenue = allOrders.reduce((sum, o) => sum + o.totalPrice, 0);
    const paidRevenue = allOrders
      .filter((o) => o.isPaid)
      .reduce((sum, o) => sum + o.totalPrice, 0);
    const totalProducts = await Product.countDocuments({ seller: sellerId });

    // Status counts
    let processing = 0,
      shipped = 0,
      delivered = 0,
      cancelled = 0;
    for (const order of allOrders) {
      for (const item of order.items) {
        if (item.orderStatus === "Processing") processing++;
        else if (item.orderStatus === "Shipped") shipped++;
        else if (item.orderStatus === "Delivered") delivered++;
        else if (item.orderStatus === "Cancelled") cancelled++;
      }
    }

    // Revenue trend — last 7 days
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 6);
    sevenDaysAgo.setHours(0, 0, 0, 0);

    const revenueTrend = await SellerOrder.aggregate([
      {
        $match: {
          seller: sellerId,
          createdAt: { $gte: sevenDaysAgo },
          isPaid: true,
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
          },
          revenue: { $sum: "$totalPrice" },
          orders: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    // Top products
    const topProducts = await SellerOrder.aggregate([
      { $match: { seller: sellerId } },
      { $unwind: "$items" },
      { $match: { "items.isCancelled": { $ne: true } } },
      {
        $group: {
          _id: "$items.product",
          name: { $first: "$items.name" },
          totalSold: { $sum: "$items.quantity" },
          totalRevenue: {
            $sum: { $multiply: ["$items.price", "$items.quantity"] },
          },
        },
      },
      { $sort: { totalSold: -1 } },
      { $limit: 5 },
    ]);

    res.json({
      success: true,
      data: {
        totalOrders,
        totalRevenue,
        paidRevenue,
        totalProducts,
        statusCounts: { processing, shipped, delivered, cancelled },
        charts: { revenueTrend, topProducts },
      },
    });
  } catch (error) {
    console.error("Seller dashboard error:", error);
    serverError(res, error, "Failed to load dashboard");
  }
};
// 🚀 Seller - Earnings
// Worked out from the seller's own order lines, so cash on delivery and online
// payments count the same way:
//   earned     delivered lines, less what was refunded on returns
//   onTheWay   lines still processing or shipped
//   cancelled  lines that were cancelled (never earned)
//   refunded   money sent back to buyers on approved returns
// plus the last six months of earnings and the latest sales.
const round2 = (n) => Math.round(n * 100) / 100;
const monthKey = (date) => {
  const d = new Date(date);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

export const getSellerEarnings = async (req, res) => {
  try {
    const sellerId = req.user._id;
    const [sellerOrders, refunds] = await Promise.all([
      SellerOrder.find({ seller: sellerId })
        .select("order items totalPrice isPaid createdAt")
        .populate({ path: "order", select: "paymentMethod" })
        .sort({ createdAt: -1 })
        .lean(),
      Return.find({ seller: sellerId, status: { $in: ["Approved", "Refunded"] } })
        .select("refundAmount resolvedAt updatedAt")
        .lean(),
    ]);

    // The last six calendar months, oldest first, all starting at zero.
    const months = [];
    const now = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
      months.push({ month: monthKey(d), earned: 0, refunded: 0 });
    }
    const byMonth = new Map(months.map((m) => [m.month, m]));

    const totals = { earned: 0, onTheWay: 0, cancelled: 0, refunded: 0, online: 0, cashOnDelivery: 0 };
    let deliveredLines = 0;
    for (const so of sellerOrders) {
      const cod = so.order?.paymentMethod === "Cash on Delivery";
      for (const item of so.items) {
        const amount = item.price * item.quantity;
        if (item.orderStatus === "Cancelled" || item.isCancelled) {
          totals.cancelled += amount;
        } else if (item.orderStatus === "Delivered") {
          totals.earned += amount;
          deliveredLines += 1;
          if (cod) totals.cashOnDelivery += amount;
          else totals.online += amount;
          const bucket = byMonth.get(monthKey(item.deliveredAt || so.createdAt));
          if (bucket) bucket.earned += amount;
        } else {
          totals.onTheWay += amount;
        }
      }
    }
    for (const ret of refunds) {
      totals.refunded += ret.refundAmount;
      const bucket = byMonth.get(monthKey(ret.resolvedAt || ret.updatedAt));
      if (bucket) bucket.refunded += ret.refundAmount;
    }
    totals.earned -= totals.refunded;

    const recent = sellerOrders.slice(0, 20).map((so) => {
      const live = so.items.filter((i) => i.orderStatus !== "Cancelled" && !i.isCancelled);
      return {
        _id: so._id,
        order: so.order?._id,
        createdAt: so.createdAt,
        paymentMethod: so.order?.paymentMethod || null,
        isPaid: so.isPaid,
        items: so.items.length,
        amount: round2(live.reduce((sum, i) => sum + i.price * i.quantity, 0)),
        statuses: [...new Set(so.items.map((i) => i.orderStatus))],
      };
    });

    res.json({
      success: true,
      data: {
        totals: Object.fromEntries(Object.entries(totals).map(([k, v]) => [k, round2(v)])),
        deliveredLines,
        orders: sellerOrders.length,
        months: months.map((m) => ({ ...m, earned: round2(m.earned - m.refunded), refunded: round2(m.refunded) })),
        recent,
      },
    });
  } catch (error) {
    serverError(res, error, "Failed to load earnings");
  }
};
