import crypto from "crypto";
import User from "../models/User.js";
import sendEmail from "../utils/sendEmail.js";
import { str, EMAIL_RE } from "../utils/validate.js";
import { DEMO_ACCOUNTS, DEMO_EMAIL_DOMAIN } from "../demo/catalog.js";
import { prepareDemoWorld } from "../demo/world.js";
import { refuseDemo } from "../demo/guard.js";

/** Addresses on the demo domain belong to the sample accounts only. */
const isDemoAddress = (email) =>
  typeof email === "string" && email.toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);

const MIN_PASSWORD_LENGTH = 6;
const MAX_PASSWORD_LENGTH = 128;
const MAX_OTP_ATTEMPTS = 5;

const validPassword = (value) =>
  typeof value === "string" &&
  value.length >= MIN_PASSWORD_LENGTH &&
  value.length <= MAX_PASSWORD_LENGTH;

const escapeHtml = (text) =>
  text.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

const hashOtp = (otp) => crypto.createHash("sha256").update(otp).digest("hex");

/**
 * Returns the user when `otp` is the unexpired code that was emailed to
 * `email`, otherwise null. Both values must be plain strings, so a JSON
 * object can never stand in for the code. Five wrong tries cancel the code.
 */
const findUserByOtp = async (email, otp) => {
  if (typeof email !== "string" || typeof otp !== "string" || !/^\d{6}$/.test(otp)) {
    return null;
  }

  const user = await User.findOne({ email, otpExpires: { $gt: Date.now() } });
  if (!user || typeof user.otp !== "string") return null;

  const given = Buffer.from(hashOtp(otp));
  const stored = Buffer.from(user.otp);
  if (given.length === stored.length && crypto.timingSafeEqual(given, stored)) {
    return user;
  }

  user.otpAttempts = (user.otpAttempts || 0) + 1;
  if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
    user.otp = undefined;
    user.otpExpires = undefined;
    user.otpAttempts = 0;
  }
  await user.save();
  return null;
};

const setTokenCookie = (res, token) => {
  res.cookie("jwt", token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
  });
};

export const registerUser = async (req, res) => {
  const name = str(req.body.name, { max: 80 });
  const email = str(req.body.email, { max: 254 });
  const { password } = req.body;

  if (!name || !email || !password) {
    return res
      .status(400)
      .json({ success: false, message: "All fields are required." });
  }
  if (!EMAIL_RE.test(email)) {
    return res
      .status(400)
      .json({ success: false, message: "Enter a valid email address." });
  }
  if (!validPassword(password)) {
    return res.status(400).json({
      success: false,
      message: `Password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`,
    });
  }

  if (isDemoAddress(email)) {
    return res
      .status(400)
      .json({ success: false, message: "That email address cannot be used to sign up." });
  }

  // Sign-up can only ever create a shopper or a seller. Admin accounts are
  // never created through this route, whatever the request asks for.
  const role = req.body.role === "seller" ? "seller" : "user";

  const userExists = await User.findOne({ email });
  if (userExists) {
    return res
      .status(400)
      .json({ success: false, message: "User already exists." });
  }

  const verificationToken = crypto.randomBytes(32).toString("hex");
  const verificationTokenExpire = Date.now() + 10 * 60 * 1000; // 10 min expiry

  const user = await User.create({
    name,
    email,
    password,
    role,
    emailVerificationToken: verificationToken,
    emailVerificationExpires: verificationTokenExpire,
  });
  const nodeEnv = process.env.NODE_ENV;
  let verifyURL = null;
  if (nodeEnv === "development") {
    // Use localhost for development
    verifyURL = `http://localhost:5173/verify-email/${verificationToken}`;
  } else {
    // Use production URL for production
    verifyURL = `${process.env.CLIENT_URL}/verify-email/${verificationToken}`;
  }

  const message = `
    <h2>Welcome, ${user.name}</h2>
    <p>Please verify your email by clicking the link below:</p>
    <a href="${verifyURL}">${verifyURL}</a>
    <p>This link will expire in 10 minutes.</p>
  `;

  // The account exists from here on. If the email cannot be sent, say so and
  // let the person ask for it again, instead of failing a sign-up that a
  // second try would then reject as "User already exists".
  let emailSent = true;
  try {
    await sendEmail(user.email, "Verify Your Email", message);
  } catch (error) {
    emailSent = false;
    console.error("Verification email failed:", error.message);
  }

  return res.status(201).json({
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
    success: true,
    emailSent,
    message: emailSent
      ? "User registered. Verification email sent."
      : "Account created, but the verification email could not be sent. Use \"Resend verification\" on the login page.",
  });
};

export const loginUser = async (req, res) => {
  const { email, password } = req.body;

  if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
    return res
      .status(400)
      .json({ success: false, message: "Email and password are required." });
  }
  // find user by email
  const user = await User.findOne({ email });
  // Check if user exists
  if (!user) {
    return res.status(404).json({ success: false, message: "User not found" });
  }
  //password does not match
  if (!(await user.matchPassword(password))) {
    return res
      .status(401)
      .json({ success: false, message: "Invalid credentials" });
  }
  // Check if user is active
  if (!user.isActive) {
    return res.status(404).json({
      success: false,
      message: "Your Account is deactivated. Please contact Customer Support ",
    });
  }
  // No token for an unverified address. The password was already checked, so
  // this tells only the account's owner that verification is still pending.
  if (!user.isEmailVerified) {
    return res.status(403).json({
      success: false,
      code: "EMAIL_NOT_VERIFIED",
      message: "Email not verified. Please verify your email.",
    });
  }
  console.log(`User logged in: ${user.email}`);
  return startSession(res, user);
};

/** Signs the user in: sets the cookie and sends the token and the profile. */
const startSession = (res, user) => {
  const token = user.getSignedJwtToken();
  setTokenCookie(res, token);
  const demo = user.isDemo ? { isDemo: true } : {};
  return res.json({
    success: true,
    message: "Login successful",
    ...demo,
    user: {
      _id: user._id,
      name: user.name,
      email: user.email,
      avatar: user.avatar,
      isEmailVerified: user.isEmailVerified,
      role: user.role,
      ...demo,
    },
    token, // send token in response
  });
};

// POST /api/auth/demo  { role: "buyer" | "seller" | "admin" }
// One-click entry to a shared sample account. The sample store is created the
// first time this is called, and whatever earlier visitors changed is put
// back before the session starts.
export const demoLogin = async (req, res) => {
  const role = req.body?.role;
  if (typeof role !== "string" || !Object.hasOwn(DEMO_ACCOUNTS, role)) {
    return res
      .status(400)
      .json({ success: false, message: "Choose the buyer, seller or admin demo." });
  }

  let world;
  try {
    world = await prepareDemoWorld();
  } catch (error) {
    console.error("Demo could not be prepared:", error);
    return res.status(503).json({
      success: false,
      message: "The demo is not available right now. Please try again in a minute.",
    });
  }

  return startSession(res, world.people[role]);
};

export const logoutUser = (req, res) => {
  res.clearCookie("jwt", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
  });
  res.json({
    success: true,
    message: "Logged out successfully",
  });
};

export const verifyEmail = async (req, res) => {
  const { token } = req.params;

  const user = await User.findOne({
    emailVerificationToken: token,
    emailVerificationExpires: { $gt: Date.now() },
  });

  if (!user) {
    return res.status(400).json({
      success: false,
      message: "Invalid or expired verification token",
    });
  }

  user.isEmailVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpires = undefined;

  await user.save();

  return res.status(200).json({
    success: true,
    message: "Email verified successfully. You can now login.",
  });
};

export const resendVerificationEmail = async (req, res) => {
  const { email } = req.body;

  if (typeof email !== "string" || !email) {
    return res.status(400).json({ success: false, message: "Email is required." });
  }

  const user = await User.findOne({ email });

  if (!user) {
    return res.status(404).json({ success: false, message: "User not found" });
  }

  if (user.isEmailVerified) {
    return res
      .status(400)
      .json({ success: false, message: "Email is already verified" });
  }

  const verificationToken = crypto.randomBytes(32).toString("hex");
  user.emailVerificationToken = verificationToken;
  user.emailVerificationExpires = Date.now() + 10 * 60 * 1000;

  await user.save();
  // Use the environment variable to determine the URL
  const nodeEnv = process.env.NODE_ENV;
  let verifyURL = null;
  if (nodeEnv === "development") {
    // Use localhost for development
    verifyURL = `http://localhost:5173/verify-email/${verificationToken}`;
  } else {
    // Use production URL for production
    verifyURL = `${process.env.CLIENT_URL}/verify-email/${verificationToken}`;
  }
  
  const message = `
    <h2>Hello, ${user.name}</h2>
    <p>Please verify your email by clicking the link below:</p>
    <a href="${verifyURL}">${verifyURL}</a>
    <p>This link will expire in 10 minutes.</p>
  `;

  try {
    await sendEmail(user.email, "Resend Email Verification", message);
  } catch (error) {
    console.error("Verification email failed:", error.message);
    return res.status(502).json({
      success: false,
      message: "The verification email could not be sent. Please try again later.",
    });
  }

  return res.status(200).json({
    success: true,
    message: "Verification email resent",
  });
};

export const contactFormSubmission = async (req, res) => {
  const name = str(req.body.name, { max: 80 });
  const email = str(req.body.email, { max: 254 });
  const subject = str(req.body.subject, { max: 150 });
  const message = str(req.body.message, { max: 5000 });

  if (!name || !email || !subject || !message) {
    return res
      .status(400)
      .json({ success: false, message: "All fields are required." });
  }
  if (!EMAIL_RE.test(email)) {
    return res
      .status(400)
      .json({ success: false, message: "Enter a valid email address." });
  }

  try {
    await sendEmail(
      process.env.CONTACT_EMAIL,
      `Contact Form: ${subject.replace(/[\r\n]+/g, " ")}`,
      `<p>From: <strong>${escapeHtml(name)}</strong> (${escapeHtml(email)})</p><p>${escapeHtml(message)}</p>`
    );

    return res
      .status(200)
      .json({ success: true, message: "Message sent successfully!" });
  } catch (error) {
    console.error("Error sending contact form email:", error);
    return res
      .status(500)
      .json({ success: false, message: "Failed to send message." });
  }
};

export const sendOtp = async (req, res) => {
  const { email } = req.body;

  try {
    if (typeof email !== "string" || !email) {
      return res
        .status(400)
        .json({ success: false, message: "Email is required." });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // The sample accounts have no mailbox and no password to reset.
    if (user.isDemo) return refuseDemo(res);

    // Cryptographically random 6-digit OTP
    const otp = crypto.randomInt(100000, 1000000).toString();
    // Only a hash is stored: reading the database does not reveal the code.
    user.otp = hashOtp(otp);
    user.otpExpires = Date.now() + 10 * 60 * 1000;
    user.otpAttempts = 0;

    await user.save();

    const message = `
      <h2>Hello, ${user.name}</h2>
      <p>Your OTP for password reset is: <strong>${otp}</strong></p>
      <p>This OTP will expire in 10 minutes.</p>
    `;

    await sendEmail(user.email, "Password Reset OTP", message);

    return res.status(200).json({
      success: true,
      message: "OTP sent successfully",
    });
  } catch (error) {
    console.error("Error sending OTP:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to send OTP. Please try again later.",
    });
  }
};

export const verifyOtp = async (req, res) => {
  const { email, otp } = req.body;

  try {
    if (!email || !otp) {
      return res
        .status(400)
        .json({ success: false, message: "Email and OTP are required." });
    }

    const user = await findUserByOtp(email, otp);

    if (!user) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid or expired OTP." });
    }

    return res.status(200).json({
      success: true,
      message: "OTP verified successfully",
    });
  } catch (error) {
    console.error("Error verifying OTP:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to verify OTP. Please try again later.",
    });
  }
};

export const resetPassword = async (req, res) => {
  const { email, otp, newPassword } = req.body;

  try {
    if (!email || !otp || !newPassword) {
      return res
        .status(400)
        .json({ success: false, message: "All fields are required." });
    }

    if (!validPassword(newPassword)) {
      return res.status(400).json({
        success: false,
        message: `Password must be ${MIN_PASSWORD_LENGTH} to ${MAX_PASSWORD_LENGTH} characters.`,
      });
    }

    const user = await findUserByOtp(email, otp);

    if (!user) {
      return res.status(400).json({ success: false, message: "Invalid OTP" });
    }

    user.password = newPassword;
    user.otp = undefined;
    user.otpExpires = undefined;
    user.otpAttempts = 0;

    await user.save();
    return res.status(200).json({
      success: true,
      message: "Password reset successfully",
    });
  } catch (error) {
    console.error("Error resetting password:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to reset password. Please try again later.",
    });
  }
};
