import nodemailer from "nodemailer";

// SMTP relay via the cPanel mailbox (mail.mohitpatel.org). Any authenticated
// SMTP server works: override SMTP_HOST / SMTP_PORT in the environment.
const SMTP_HOST = process.env.SMTP_HOST || "mail.mohitpatel.org";
const SMTP_PORT = Number(process.env.SMTP_PORT) || 465;
const MAIL_FROM =
  process.env.MAIL_FROM || `"ShopEase" <${process.env.EMAIL_USER}>`;

let transporter;
const getTransporter = () => {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465, // implicit TLS on 465, STARTTLS otherwise
      auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS,
      },
    });
  }
  return transporter;
};

const sendEmail = async (to, subject, htmlContent) => {
  try {
    await getTransporter().sendMail({
      from: MAIL_FROM,
      to,
      subject,
      html: htmlContent,
    });
    console.log(`Email sent to ${to}`);
  } catch (error) {
    console.error("Email sending failed", error);
    throw new Error("Email sending failed");
  }
};

export default sendEmail;
