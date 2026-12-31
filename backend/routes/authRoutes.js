import express from "express";
import {
  registerUser,
  loginUser,
  logoutUser,
  verifyEmail,
  resendVerificationEmail,
  contactFormSubmission,
  sendOtp,
  verifyOtp,
  resetPassword,
  demoLogin,
  getSession,
} from "../controllers/authController.js";
import { protect } from "../middleware/authMiddleware.js";

const router = express.Router();

router.post("/register", registerUser);
router.post("/login", loginUser);
router.post("/demo", demoLogin);
// POST is what the site uses; GET is kept for pages loaded before the change.
router.post("/logout", logoutUser);
router.get("/logout", logoutUser);
router.get("/session", protect, getSession);

router.get('/verify-email/:token', verifyEmail);
router.post('/resend-verification', resendVerificationEmail);
router.post('/forgot-password', sendOtp);
router.post('/verify-otp', verifyOtp);
router.post('/reset-password', resetPassword);
router.post('/contact', contactFormSubmission);
export default router;
