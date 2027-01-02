import express from "express";
import {
  initiateRazorpayPayment,
  verifyAndCreateOrder,
  getTransactionById,
  getAllTransactions,
  getAllUserTransactions,
  getUserTransactions,
  updateTransactionStatus,
  deleteTransaction,
  getSellerTransactions,
  getCheckoutIssues,
  getRefundIssues,
} from "../controllers/transactionController.js";
import { protect, isAdmin, isSellerOrAdmin } from "../middleware/authMiddleware.js";

const router = express.Router();

// Protect all routes
router.use(protect);

// Payment-first flow (initiate payment → verify + create order)
router.route("/initiate").post(initiateRazorpayPayment);
router.route("/verify-and-create").post(verifyAndCreateOrder);

// Static routes MUST be declared before /:id to prevent collisions
router.route("/").get(getAllUserTransactions);
// A seller sees only their own payouts, at /seller-transactions.
// Every buyer's payment, and changing or deleting one, is for admins only.
router.route("/seller-transactions").get(isSellerOrAdmin, getSellerTransactions);
router.route("/admin").get(isAdmin, getAllTransactions);
router.route("/admin/checkouts").get(isAdmin, getCheckoutIssues);
router.route("/admin/refunds").get(isAdmin, getRefundIssues);
router.route("/user/:userId").get(isAdmin, getUserTransactions);
router.route("/:id/status").put(isAdmin, updateTransactionStatus);

// getTransactionById checks that the caller owns the transaction or is an admin
router
  .route("/:id")
  .get(getTransactionById)
  .delete(isAdmin, deleteTransaction);

export default router;
