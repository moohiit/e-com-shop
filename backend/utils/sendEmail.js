import nodemailer from "nodemailer";
import { DEMO_EMAIL_DOMAIN } from "../demo/catalog.js";

// Two ways to send, chosen when a message is sent:
//
//   1. RESEND_API_KEY is set: Resend's HTTPS API (https://resend.com/docs/api-reference/emails/send-email).
//      This is what the hosted site uses. Render's free web services cannot
//      open the SMTP ports (25, 465, 587), so SMTP cannot work there.
//   2. Otherwise: SMTP with nodemailer, for local development. Any
//      authenticated SMTP server works; set SMTP_HOST / SMTP_PORT.
//
// MAIL_FROM is the sender for both. With Resend it must be an address on a
// domain that has been verified in the Resend dashboard.

const SEND_TIMEOUT_MS = 10_000;
const RESEND_URL = "https://api.resend.com/emails";

const mailFrom = () => process.env.MAIL_FROM || `"ShopEase" <${process.env.EMAIL_USER}>`;

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };

/**
 * A plain-text version of an HTML email. Every message is sent with both
 * parts: mail that has only an HTML part is scored as more likely to be spam,
 * and some mail apps show the text part.
 */
export const htmlToText = (html) =>
  String(html || "")
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, "")
    // Keep where a link goes: "label (https://...)", or just the address.
    .replace(/<a\b[^>]*href="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi, (_, href, label) => {
      const text = label.replace(/<[^>]+>/g, "").trim();
      return !text || text === href ? href : `${text} (${href})`;
    })
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|h[1-6]|tr|li|table)>/gi, "\n")
    .replace(/<\/(td|th)>/gi, "  ")
    .replace(/<[^>]+>/g, "")
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (entity) => ENTITIES[entity])
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

const sendWithResend = async (to, subject, html) => {
  const response = await fetch(RESEND_URL, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ from: mailFrom(), to, subject, html, text: htmlToText(html) }),
    signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`Resend answered ${response.status} ${detail.slice(0, 300)}`);
  }
};

let transporter;
const getTransporter = () => {
  if (!transporter) {
    const port = Number(process.env.SMTP_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || "mail.mohitpatel.org",
      port,
      secure: port === 465, // implicit TLS on 465, STARTTLS otherwise
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
      // Give up quickly instead of holding a request for minutes when the
      // server cannot be reached.
      connectionTimeout: SEND_TIMEOUT_MS,
      greetingTimeout: SEND_TIMEOUT_MS,
      socketTimeout: SEND_TIMEOUT_MS,
    });
  }
  return transporter;
};

const sendWithSmtp = (to, subject, html) =>
  getTransporter().sendMail({ from: mailFrom(), to, subject, html, text: htmlToText(html) });

/** The sample accounts have addresses that cannot receive mail. */
const isDemoAddress = (to) =>
  typeof to === "string" && to.trim().toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);

/**
 * Sends one HTML email. Throws "Email sending failed" when it cannot be sent;
 * callers decide whether that matters (see also utils/notify.js).
 * Nothing is ever sent to a demo account.
 */
const sendEmail = async (to, subject, htmlContent) => {
  if (isDemoAddress(to)) return;

  try {
    if (process.env.RESEND_API_KEY) {
      await sendWithResend(to, subject, htmlContent);
    } else {
      await sendWithSmtp(to, subject, htmlContent);
    }
    console.log(`Email sent to ${to}`);
  } catch (error) {
    console.error("Email sending failed:", error.message);
    throw new Error("Email sending failed");
  }
};

export default sendEmail;
