// Razorpay calls this when a payment is captured, whether or not the buyer's
// browser is still open. It only marks the saved checkout as paid; the order
// is placed (or the payment refunded) a couple of minutes later if the browser
// has not done it by then (utils/paidCheckout.js).
//
// Set up in the Razorpay dashboard: Settings -> Webhooks -> Add new webhook,
// URL https://<site>/api/payments/razorpay-webhook, events payment.captured
// and order.paid, and a secret that is also set on the server as
// RAZORPAY_WEBHOOK_SECRET. Without that variable this route answers 503 and
// nothing else changes.
import crypto from "crypto";
import { notePaymentCaptured, settleLater } from "../utils/paidCheckout.js";

const HANDLED_EVENTS = new Set(["payment.captured", "order.paid"]);

const signatureMatches = (rawBody, signature, secret) => {
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  const a = Buffer.from(expected);
  const b = Buffer.from(signature);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

export const razorpayWebhook = async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) {
    return res.status(503).json({ success: false, message: "Payment webhook is not set up" });
  }

  // express.raw() leaves the body as the exact bytes Razorpay signed.
  const rawBody = Buffer.isBuffer(req.body) ? req.body : null;
  const signature = req.get("x-razorpay-signature");
  if (!rawBody || typeof signature !== "string" || !signatureMatches(rawBody, signature, secret)) {
    return res.status(400).json({ success: false, message: "Invalid signature" });
  }

  let event;
  try {
    event = JSON.parse(rawBody.toString("utf8"));
  } catch {
    return res.status(400).json({ success: false, message: "Invalid body" });
  }

  const payment = event?.payload?.payment?.entity;
  if (!HANDLED_EVENTS.has(event?.event) || typeof payment?.id !== "string" || typeof payment?.order_id !== "string") {
    // Acknowledged so Razorpay does not retry it; nothing to do.
    return res.json({ success: true, ignored: true });
  }

  try {
    const checkout = await notePaymentCaptured({
      razorpayOrderId: payment.order_id,
      paymentId: payment.id,
      amountPaid: Number(payment.amount),
    });
    if (checkout) settleLater(checkout._id);
    res.json({ success: true });
  } catch (error) {
    console.error("Razorpay webhook failed:", error?.message || error);
    // A 5xx makes Razorpay send it again later.
    res.status(500).json({ success: false });
  }
};
