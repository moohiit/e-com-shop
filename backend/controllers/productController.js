import slugify from "slugify";
import mongoose from "mongoose";
import Product, { WITH_DEMO_DRAFTS } from "../models/Product.js";
import Category from "../models/Category.js";
import User from "../models/User.js";
import DemoUpload from "../models/DemoUpload.js";
import cloudinary from "../config/cloudinary.js";
import { DEMO_REFUSAL, refuseDemo } from "../demo/guard.js";
import { str } from "../utils/validate.js";
import { serverError } from "../utils/http.js";

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

/* ---------- The shared demo seller ---------- */
// Whatever the demo seller creates is a "draft": saved, editable and visible
// in its own seller pages, but hidden from the storefront and from everyone
// else, and deleted when the next demo session starts. The sample catalogue
// itself cannot be changed from a demo session.
const MAX_DEMO_DRAFTS = 10;
const isDemoSeller = (user) => Boolean(user?.isDemo) && user.role === "seller";

/** The product with this id, including the demo seller's own drafts. */
const findForEditing = (id, user) =>
  isDemoSeller(user) ? Product.findOne({ _id: id, ...WITH_DEMO_DRAFTS }) : Product.findById(id);

const demoMayChange = (product, user) =>
  !user.isDemo || (product.isDemoDraft && product.seller.equals(user._id));

// The price a shopper sees on a product card and pays: the Product model's
// finalPrice (the discount first, then tax on the discounted price), worked
// out by the database so the price filter and the price sorts compare that
// number and not basePrice. With tax added, a product listed at 1,899 is shown
// at 2,016.74, and a "below 2,000" filter used to include it.
const SHOWN_PRICE = (() => {
  const discounted = {
    $multiply: [
      { $ifNull: ["$basePrice", 0] },
      { $subtract: [1, { $divide: [{ $ifNull: ["$discountPercentage", 0] }, 100] }] },
    ],
  };
  return {
    $round: [
      { $add: [discounted, { $multiply: [discounted, { $divide: [{ $ifNull: ["$taxPercentage", 0] }, 100] }] }] },
      2,
    ],
  };
})();

/**
 * The price range asked for, as a condition on SHOWN_PRICE. Returns
 * { error } when a bound is not a number, which is the caller's mistake (400),
 * and {} when no range was asked for.
 */
const buildPriceFilter = (minPrice, maxPrice) => {
  const bounds = [];
  for (const [name, value, op] of [
    ["minPrice", minPrice, "$gte"],
    ["maxPrice", maxPrice, "$lte"],
  ]) {
    if (value === undefined || value === "") continue;
    const number = typeof value === "string" ? Number(value) : NaN;
    if (!Number.isFinite(number)) return { error: `${name} must be a number` };
    bounds.push({ [op]: [SHOWN_PRICE, number] });
  }
  if (bounds.length === 0) return {};
  return { expr: bounds.length === 1 ? bounds[0] : { $and: bounds } };
};

// Sorting by price is done on SHOWN_PRICE, in listProducts.
const PRICE_SORTS = { price_asc: 1, price_desc: -1 };

const buildSortOption = (sort) => {
  switch (sort) {
    case "popular":
      return { ratingsAverage: -1 };
    default:
      return { createdAt: -1 };
  }
};

// These routes are public, so a seller's email address is not part of them.
const populateFields = [
  { path: "categories", select: "name slug" },
  { path: "seller", select: "name" },
];

/* ---------- Create Product ---------- */
export const createProduct = async (req, res) => {
  try {
    const {
      name,
      description,
      brand,
      basePrice,
      discountPercentage = 0,
      taxPercentage = 0,
      stock,
      images = [],
      categories,
      variants = [],
    } = req.body;

    if (!name || !description || !basePrice || !stock || !categories) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields." });
    }

    if (!Array.isArray(categories) || categories.length === 0) {
      return res
        .status(400)
        .json({
          success: false,
          message: "At least one category is required.",
        });
    }

    for (const catId of categories) {
      if (!isValidObjectId(catId)) {
        return res
          .status(400)
          .json({ success: false, message: `Invalid category ID: ${catId}` });
      }
    }

    const draft = isDemoSeller(req.user);
    if (draft) {
      if (
        typeof name !== "string" ||
        typeof description !== "string" ||
        name.length > 120 ||
        description.length > 2000
      ) {
        return res.status(400).json({
          success: false,
          message: "Keep the name under 120 characters and the description under 2000.",
        });
      }
      const drafts = await Product.countDocuments({ seller: req.user._id, isDemoDraft: true });
      if (drafts >= MAX_DEMO_DRAFTS) {
        return res.status(400).json({
          success: false,
          message: `The demo keeps up to ${MAX_DEMO_DRAFTS} products of your own. Delete one to add another.`,
        });
      }
    }

    const slug = slugify(name, { lower: true, strict: true });
    // A draft is never listed, so it may share its name with a real product.
    if (!draft && (await Product.findOne({ slug }))) {
      return res
        .status(409)
        .json({ success: false, message: "Product slug already exists." });
    }

    const product = await Product.create({
      name,
      slug,
      description,
      brand: brand || "",
      basePrice,
      discountPercentage,
      taxPercentage,
      stock,
      images,
      categories,
      variants,
      seller: req.user.id,
      isDemoDraft: draft,
    });

    res.status(201).json({ success: true, product });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Shared Query Logic ---------- */

/** Text typed into a search box, made safe to use inside a regular expression. */
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** No list call returns more than this many products at once. */
const MAX_PAGE_SIZE = 50;

export const listProducts = async (req, res, baseQuery = {}) => {
  try {
    const {
      search,
      category,
      brand,
      minPrice,
      maxPrice,
      page = 1,
      limit = 10,
      sort = "latest",
    } = req.query;

    const priceFilter = buildPriceFilter(minPrice, maxPrice);
    if (priceFilter.error) {
      return res.status(400).json({ success: false, message: priceFilter.error });
    }

    const query = { ...baseQuery };
    // A repeated parameter arrives as an array; str() refuses anything but text.
    const searchText = str(search, { max: 100 });
    const brandText = str(brand, { max: 100 });
    const categoryText = str(category, { max: 100 });
    const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(limit)) || 10));
    const pageNumber = Math.max(1, Math.floor(Number(page)) || 1);

    // Text filters match what was typed, letter for letter: characters such
    // as "(" or "*" are not treated as pattern syntax.
    if (searchText) query.name = { $regex: escapeRegex(searchText), $options: "i" };
    if (brandText) query.brand = { $regex: escapeRegex(brandText), $options: "i" };

    // ----- CATEGORY FILTER -----
    if (categoryText) {
      const category = categoryText;
      let categoryIds = [];

      // if valid ObjectId, use it directly
      if (mongoose.Types.ObjectId.isValid(category)) {
        categoryIds.push(category);
        const subCats = await Category.find({ ancestors: category }).select(
          "_id"
        );
        categoryIds.push(...subCats.map((c) => c._id));
      } else {
        // otherwise treat it as a name or slug (case-insensitive)
        const parentCat = await Category.findOne({
          $or: [
            { name: new RegExp(`^${escapeRegex(category)}$`, "i") },
            { slug: new RegExp(`^${escapeRegex(category)}$`, "i") },
          ],
        }).select("_id");
        if (!parentCat) {
          return res.status(404).json({
            success: false,
            message: "Category not found",
          });
        }
        categoryIds.push(parentCat._id);
        const subCats = await Category.find({
          ancestors: parentCat._id,
        }).select("_id");
        categoryIds.push(...subCats.map((c) => c._id));
      }

      query.categories = { $in: categoryIds };
    }

    // price range, on the price shown to the shopper
    if (priceFilter.expr) query.$expr = priceFilter.expr;

    // pagination & fetch
    const total = await Product.countDocuments(query);
    const skip = (pageNumber - 1) * pageSize;
    let products;
    if (PRICE_SORTS[sort]) {
      // A sort on a worked-out number needs an aggregation. It finds the ids
      // of this page in order; the products themselves are then loaded as
      // usual, so the answer looks exactly like the other sorts.
      const page = await Product.aggregate([
        { $match: Product.find(query).cast() },
        { $addFields: { shownPrice: SHOWN_PRICE } },
        { $sort: { shownPrice: PRICE_SORTS[sort], _id: 1 } },
        { $skip: skip },
        { $limit: pageSize },
        { $project: { _id: 1 } },
      ]);
      const ids = page.map((p) => p._id);
      // The ids already passed every filter, the demo-draft rule included.
      const found = await Product.find({ _id: { $in: ids }, ...WITH_DEMO_DRAFTS }).populate("categories");
      const byId = new Map(found.map((p) => [p._id.toString(), p]));
      products = ids.map((id) => byId.get(id.toString())).filter(Boolean);
    } else {
      products = await Product.find(query)
        .populate("categories") // or your populateFields
        .sort(buildSortOption(sort))
        .skip(skip)
        .limit(pageSize);
    }

    res.json({
      success: true,
      products,
      pagination: {
        total,
        page: pageNumber,
        pages: Math.ceil(total / pageSize),
        limit: pageSize,
      },
    });
  } catch (err) {
    console.error(err);
    serverError(res, err);
  }
};

/* ---------- Exported listings ---------- */
export const getAllProducts = (req, res) =>
  listProducts(req, res, { isActive: true, stock: { $gt: 0 } });
export const getAllProductsAdmin = (req, res) => listProducts(req, res);
export const getAllProductsBySeller = (req, res) =>
  listProducts(req, res, {
    seller: req.user._id,
    ...(isDemoSeller(req.user) ? WITH_DEMO_DRAFTS : {}),
  });

/* ---------- Single Product ---------- */
export const getProductById = async (req, res) => {
  try {
    if (!isValidObjectId(req.params.id)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid product ID." });
    }
    const product = await Product.findById(req.params.id).populate(
      populateFields.concat({
        path: "seller",
        // isDemo tells the page whether chat with this seller is possible
        select: "name role avatar isDemo",
      })
    );
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found." });
    }
    res.json({ success: true, product });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Update Product ---------- */
export const updateProduct = async (req, res) => {
  try {
    const product = await findForEditing(req.params.id, req.user);
    if (!product) {
      return res
        .status(404)
        .json({ success: false, message: "Product not found." });
    }

    if (
      product.seller.toString() !== req.user._id.toString() &&
      req.user.role !== "admin"
    ) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized." });
    }
    if (!demoMayChange(product, req.user)) return refuseDemo(res);

    const fields = [
      "name",
      "description",
      "brand",
      "basePrice",
      "discountPercentage",
      "taxPercentage",
      "stock",
      "lowStockThreshold",
      "images",
      "categories",
      "variants",
    ];
    fields.forEach((f) => {
      if (req.body[f] !== undefined) product[f] = req.body[f];
    });

    if (req.body.name) {
      product.slug = slugify(req.body.name, { lower: true, strict: true });
    }

    const updated = await product.save();
    res.json({ success: true, product: updated, message: "Product updated." });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Delete Product ---------- */
export const deleteProduct = async (req, res) => {
  try {
    const product = await findForEditing(req.params.id, req.user);
    if (!product)
      return res
        .status(404)
        .json({ success: false, message: "Product not found." });

    if (
      product.seller.toString() !== req.user._id.toString() &&
      req.user.role !== "admin"
    ) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized." });
    }
    if (!demoMayChange(product, req.user)) return refuseDemo(res);

    // Image ids are supplied by the client when a product is saved, so a
    // product could point at somebody else's image. Only remove a file from
    // Cloudinary when nothing else in the store still uses it.
    for (const img of product.images) {
      if (typeof img.publicId !== "string" || !img.publicId) continue;
      // A demo draft may only take down files a demo session uploaded.
      if (product.isDemoDraft && !(await DemoUpload.exists({ publicId: img.publicId }))) {
        continue;
      }
      const usedElsewhere =
        (await Product.exists({ _id: { $ne: product._id }, "images.publicId": img.publicId })) ||
        (await Category.exists({ "image.publicId": img.publicId })) ||
        (await User.exists({ "avatar.publicId": img.publicId }));
      if (usedElsewhere) continue;
      await cloudinary.uploader.destroy(img.publicId, {
        invalidate: true,
        resource_type: "image",
      });
      if (product.isDemoDraft) await DemoUpload.deleteOne({ publicId: img.publicId });
    }

    await Product.deleteOne({ _id: product._id });
    res.json({ success: true, message: "Product deleted permanently." });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Toggle Status ---------- */
export const toggleProductStatus = async (req, res) => {
  try {
    const product = await findForEditing(req.params.id, req.user);
    if (!product)
      return res
        .status(404)
        .json({ success: false, message: "Product not found." });

    if (
      product.seller.toString() !== req.user._id.toString() &&
      req.user.role !== "admin"
    ) {
      return res
        .status(403)
        .json({ success: false, message: "Not authorized." });
    }
    if (!demoMayChange(product, req.user)) return refuseDemo(res);

    product.isActive = !product.isActive;
    await product.save();
    res.json({
      success: true,
      message: `Product ${
        product.isActive ? "restored" : "deactivated"
      } successfully.`,
      product,
    });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Count ---------- */
export const getProductCount = async (_req, res) => {
  try {
    const count = await Product.countDocuments({ isActive: true });
    res.json({ success: true, count });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Products by Category (with subcategories) ---------- */
export const getProductsByCategory = async (req, res) => {
  try {
    const { categoryId } = req.params;
    if (!isValidObjectId(categoryId)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid category ID." });
    }

    const categoryIds = [categoryId];
    const subCats = await Category.find({ ancestors: categoryId }).select(
      "_id"
    );
    subCats.forEach((c) => categoryIds.push(c._id));

    const products = await Product.find({
      categories: { $in: categoryIds },
      isActive: true,
    })
      .populate(populateFields)
      .sort({ createdAt: -1 });

    res.json({ success: true, products });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Bulk Stock Update (Seller) ---------- */
export const bulkUpdateStock = async (req, res) => {
  try {
    const { updates } = req.body; // [{ productId, stock }]

    if (!Array.isArray(updates) || updates.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "No updates provided." });
    }

    const results = [];
    for (const { productId, stock } of updates) {
      if (!isValidObjectId(productId)) {
        results.push({ productId, success: false, message: "Invalid ID" });
        continue;
      }

      const product = await findForEditing(productId, req.user);
      if (!product) {
        results.push({ productId, success: false, message: "Not found" });
        continue;
      }

      if (
        product.seller.toString() !== req.user._id.toString() &&
        req.user.role !== "admin"
      ) {
        results.push({ productId, success: false, message: "Not authorized" });
        continue;
      }
      if (!demoMayChange(product, req.user)) {
        results.push({ productId, success: false, message: DEMO_REFUSAL.message });
        continue;
      }

      product.stock = Math.max(0, Number(stock));
      await product.save();
      results.push({ productId, success: true, newStock: product.stock });
    }

    res.json({ success: true, results });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Related Products ---------- */
export const getRelatedProducts = async (req, res) => {
  try {
    const product = await Product.findById(req.params.id);
    if (!product) {
      return res.status(404).json({ success: false, message: "Product not found." });
    }

    const related = await Product.find({
      _id: { $ne: product._id },
      isActive: true,
      stock: { $gt: 0 },
      categories: { $in: product.categories },
    })
      .populate(populateFields)
      .sort({ ratingsAverage: -1 })
      .limit(8);

    res.json({ success: true, products: related });
  } catch (err) {
    serverError(res, err);
  }
};

/* ---------- Low Stock Products (Seller/Admin) ---------- */
export const getLowStockProducts = async (req, res) => {
  try {
    const baseQuery = {};
    if (req.user.role === "seller") {
      baseQuery.seller = req.user._id;
      if (isDemoSeller(req.user)) Object.assign(baseQuery, WITH_DEMO_DRAFTS);
    }

    const products = await Product.find({
      ...baseQuery,
      isActive: true,
      $expr: { $lte: ["$stock", "$lowStockThreshold"] },
    })
      .populate(populateFields)
      .sort({ stock: 1 })
      .limit(50);

    res.json({ success: true, products });
  } catch (err) {
    serverError(res, err);
  }
};