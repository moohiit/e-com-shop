import PDFDocument from "pdfkit";
import Order from "../models/Order.js";
import { isDemoUserId, refuseDemo } from "../demo/guard.js";

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { serverError } from "../utils/http.js";

// pdfkit's built-in Helvetica has no rupee sign, so the invoice uses Inter
// (SIL Open Font License, see backend/assets/fonts/OFL.txt). If the files are
// missing it falls back to Helvetica and writes "Rs." instead.
const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "fonts");
const FONTS = {
  regular: path.join(FONT_DIR, "Inter-Regular.ttf"),
  bold: path.join(FONT_DIR, "Inter-Bold.ttf"),
};
const hasOwnFonts = fs.existsSync(FONTS.regular) && fs.existsSync(FONTS.bold);
const REGULAR = hasOwnFonts ? "Body" : "Helvetica";
const BOLD = hasOwnFonts ? "Body-Bold" : "Helvetica-Bold";

const amountFormat = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const formatCurrency = (amount) => `${hasOwnFonts ? "₹" : "Rs. "}${amountFormat.format(Number(amount) || 0)}`;

export const generateInvoice = async (req, res) => {
  try {
    const order = await Order.findById(req.params.id).populate([
      { path: "user", select: "name email" },
      {
        path: "shippingAddress",
        select:
          "fullName mobileNumber pincode city state locality flatOrBuilding landmark addressType",
      },
      {
        path: "orderItems.product",
        select: "name brand",
      },
    ]);

    if (!order) {
      return res.status(404).json({ success: false, message: "Order not found" });
    }

    // Only order owner or admin can download
    if (
      req.user.role !== "admin" &&
      order.user._id.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({ success: false, message: "Not authorized" });
    }

    // A PDF cannot be filtered the way a JSON response is, so a demo admin
    // only gets the invoices of sample orders.
    if (req.user.isDemo && !(await isDemoUserId(order.user?._id))) {
      return refuseDemo(res);
    }

    const doc = new PDFDocument({ size: "A4", margin: 50 });
    if (hasOwnFonts) {
      doc.registerFont("Body", FONTS.regular);
      doc.registerFont("Body-Bold", FONTS.bold);
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename=invoice-${order._id}.pdf`
    );

    doc.pipe(res);

    // --- Header ---
    doc.fontSize(24).font(BOLD).text("ShopEase", { align: "center" });
    doc.fontSize(10).font(REGULAR).text("Tax Invoice / Receipt", { align: "center" });
    doc.moveDown(0.5);

    // Divider
    doc.moveTo(50, doc.y).lineTo(545, doc.y).stroke("#2563eb");
    doc.moveDown(0.5);

    // --- Order Info ---
    const topY = doc.y;
    doc.fontSize(10).font(BOLD).text("Invoice Details", 50, topY);
    doc.font(REGULAR).fontSize(9);
    doc.text(`Order ID: ${order._id}`, 50, doc.y + 4);
    doc.text(`Date: ${new Date(order.createdAt).toLocaleDateString("en-IN", { year: "numeric", month: "long", day: "numeric" })}`);
    doc.text(`Payment: ${order.paymentMethod}`);
    doc.text(`Status: ${order.isPaid ? "Paid" : "Pending"}`);

    // --- Billing / Shipping ---
    doc.font(BOLD).fontSize(10).text("Ship To", 320, topY);
    doc.font(REGULAR).fontSize(9);
    const addr = order.shippingAddress;
    if (addr) {
      doc.text(addr.fullName, 320, doc.y + 4, { width: 225 });
      doc.text(`${addr.flatOrBuilding}, ${addr.locality}`, 320, doc.y, { width: 225 });
      doc.text(`${addr.city}, ${addr.state} - ${addr.pincode}`, 320, doc.y, { width: 225 });
      doc.text(`Phone: ${addr.mobileNumber}`, 320, doc.y, { width: 225 });
    }

    // Customer info
    doc.moveDown(1.5);
    doc.font(BOLD).fontSize(10).text("Customer", 50);
    doc.font(REGULAR).fontSize(9);
    doc.text(`${order.user.name} (${order.user.email})`);

    doc.moveDown(1);

    // --- Items Table ---
    const tableTop = doc.y;
    // Amount columns are wide enough for ₹1,00,000.00 and right-aligned.
    const col = { name: 50, qty: 268, price: 308, tax: 393, total: 468 };
    const AMOUNT = { width: 68, align: "right" };

    // Table header
    doc.rect(50, tableTop, 495, 20).fill("#2563eb");
    doc.fillColor("#ffffff").font(BOLD).fontSize(9);
    doc.text("Product", col.name + 5, tableTop + 5, { width: 210 });
    doc.text("Qty", col.qty + 5, tableTop + 5, { width: 35 });
    doc.text("Price", col.price + 5, tableTop + 5, AMOUNT);
    doc.text("Tax", col.tax + 5, tableTop + 5, AMOUNT);
    doc.text("Total", col.total + 5, tableTop + 5, AMOUNT);

    doc.fillColor("#333333").font(REGULAR).fontSize(9);
    let rowY = tableTop + 24;

    for (const item of order.orderItems) {
      if (rowY > 700) {
        doc.addPage();
        rowY = 50;
      }

      const bg = order.orderItems.indexOf(item) % 2 === 0 ? "#f8fafc" : "#ffffff";
      doc.rect(50, rowY - 2, 495, 18).fill(bg);
      doc.fillColor("#333333");

      const itemName = item.name || "Unknown";
      const cancelled = item.isCancelled ? " [Cancelled]" : "";

      doc.text(itemName + cancelled, col.name + 5, rowY, { width: 210, height: 14, ellipsis: true });
      doc.text(String(item.quantity), col.qty + 5, rowY, { width: 35 });
      doc.text(formatCurrency(item.basePrice), col.price + 5, rowY, AMOUNT);
      doc.text(formatCurrency(item.taxAmount * item.quantity), col.tax + 5, rowY, AMOUNT);
      doc.text(formatCurrency(item.price * item.quantity), col.total + 5, rowY, AMOUNT);

      rowY += 20;
    }

    // --- Price Summary ---
    rowY += 10;
    doc.moveTo(50, rowY).lineTo(545, rowY).stroke("#e2e8f0");
    rowY += 10;

    const summaryX = 360;
    const valX = 445;

    const summaryLines = [
      ["Items Price", formatCurrency(order.itemsPrice)],
    ];

    if (order.totalDiscount > 0) {
      summaryLines.push(["Discount", `-${formatCurrency(order.totalDiscount)}`]);
    }

    summaryLines.push(["Tax", formatCurrency(order.taxPrice)]);
    summaryLines.push(["Shipping", order.shippingPrice === 0 ? "Free" : formatCurrency(order.shippingPrice)]);

    doc.font(REGULAR).fontSize(9);
    for (const [label, value] of summaryLines) {
      doc.text(label, summaryX, rowY);
      doc.text(value, valX, rowY, { width: 100, align: "right" });
      rowY += 16;
    }

    // Total
    doc.moveTo(summaryX, rowY).lineTo(545, rowY).stroke("#2563eb");
    rowY += 6;
    doc.font(BOLD).fontSize(12);
    doc.text("Total", summaryX, rowY);
    doc.text(formatCurrency(order.totalPrice), valX, rowY, { width: 100, align: "right" });

    // --- Footer ---
    doc.moveDown(3);
    doc.font(REGULAR).fontSize(8).fillColor("#94a3b8");
    doc.text("This is a computer-generated invoice and does not require a signature.", 50, doc.y, {
      align: "center",
      width: 495,
    });
    doc.text("Thank you for shopping with ShopEase!", { align: "center", width: 495 });

    doc.end();
  } catch (error) {
    console.error("Invoice generation error:", error);
    serverError(res, error, "Failed to generate invoice");
  }
};
