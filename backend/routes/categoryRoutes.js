import express from 'express';
import {
  createCategory,
  getCategories,
  getCategoryById,
  updateCategory,
  deleteCategory,
  toggleCategory,
  getAllCategories,
} from '../controllers/categoryController.js';
import { protect, isAdmin } from "../middleware/authMiddleware.js";

const router = express.Router();

// Anyone can read categories. Only an admin can change them: they shape the
// whole storefront, so a seller account must not be able to rename, hide or
// delete one.
router
  .route('/')
  .get(getCategories)
  .post(protect, isAdmin, createCategory);
router.get('/all', getAllCategories);

router
  .route('/:id')
  .get(getCategoryById)
  .put(protect, isAdmin, updateCategory)
  .delete(protect, isAdmin, deleteCategory);

router.patch('/:id/toggle', protect, isAdmin, toggleCategory);

export default router;
