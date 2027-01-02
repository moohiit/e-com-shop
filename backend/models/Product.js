import mongoose from "mongoose";
import slugify from "slugify";

const productSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    slug: {
      type: String,
      index: true,
      lowercase: true,
    },

    description: {
      type: String,
      required: true,
      trim: true,
    },

    brand: {
      type: String,
      default: "",
      trim: true,
    },

    // --- Pricing & Tax ---
    basePrice: {
      type: Number,
      required: true,
      min: 0,
    },
    discountPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },
    taxPercentage: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
    },

    stock: {
      type: Number,
      required: true,
      min: 0,
    },
    lowStockThreshold: {
      type: Number,
      default: 5,
      min: 0,
    },

    images: [
      {
        imageUrl: { type: String, required: true },
        publicId: { type: String, required: true },
      },
    ],

    // --- Category relationship (multi-category support) ---
    categories: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Category",
        required: true,
      },
    ],

    // --- Ratings ---
    ratingsAverage: {
      type: Number,
      default: 0,
      min: 0,
      max: 5,
      set: (v) => Math.round(v * 10) / 10, // round to 1 decimal
    },
    numReviews: {
      type: Number,
      default: 0,
    },

    // --- Variants (optional) ---
    variants: [
      {
        name: { type: String, required: true }, // e.g. "Size", "Color"
        options: [
          {
            value: { type: String, required: true }, // e.g. "XL", "Red"
            priceAdjustment: { type: Number, default: 0 }, // +/- from basePrice
            stock: { type: Number, default: 0, min: 0 },
          },
        ],
      },
    ],

    isActive: {
      type: Boolean,
      default: true,
    },

    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // --- Demo accounts (backend/demo) ---
    // Set only on the sample products; it is how they are found again.
    demoKey: { type: String, unique: true, sparse: true },
    // A product somebody created while signed in as the shared demo seller.
    // It is hidden from everyone else (see the query hook below) and deleted
    // when the next visitor starts a demo session.
    isDemoDraft: { type: Boolean, default: false },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/* ---------- Virtuals ---------- */
// Compute final price after discount + tax
productSchema.virtual("finalPrice").get(function () {
  const discounted = this.basePrice * (1 - this.discountPercentage / 100);
  const taxAmount = discounted * (this.taxPercentage / 100);
  return +(discounted + taxAmount).toFixed(2);
});

productSchema.virtual("discountAmount").get(function () {
  return +((this.basePrice * this.discountPercentage) / 100).toFixed(2);
});

productSchema.virtual("isLowStock").get(function () {
  return this.stock > 0 && this.stock <= this.lowStockThreshold;
});

productSchema.virtual("taxAmount").get(function () {
  const discounted = this.basePrice * (1 - this.discountPercentage / 100);
  return +(discounted * (this.taxPercentage / 100)).toFixed(2);
});

/* ---------- Hooks ---------- */
// Auto-generate slug if missing or name changed
productSchema.pre("save", function () {
  if (!this.slug || this.isModified("name")) {
    this.slug = slugify(this.name, { lower: true });
  }
});

// Demo drafts are left out of every query unless the query asks about
// isDemoDraft itself. A listing, search, product page, cart or order therefore
// cannot show one by accident; code that means to reach them spreads
// WITH_DEMO_DRAFTS into its filter.
const hideDemoDrafts = function () {
  if (!Object.hasOwn(this.getFilter(), "isDemoDraft")) {
    this.where({ isDemoDraft: { $ne: true } });
  }
};
productSchema.pre(
  ["find", "findOne", "countDocuments", "distinct", "findOneAndUpdate", "findOneAndDelete"],
  hideDemoDrafts
);
// The same for an aggregation, unless its first stage matches on isDemoDraft.
productSchema.pre("aggregate", function () {
  const first = this.pipeline()[0]?.$match;
  if (first && Object.hasOwn(first, "isDemoDraft")) return;
  this.pipeline().unshift({ $match: { isDemoDraft: { $ne: true } } });
});

/* ---------- Indexes ---------- */
productSchema.index({ isActive: 1, categories: 1 });
productSchema.index({ name: "text", description: "text" });

/** Add to a Product filter to include demo drafts in the result. */
export const WITH_DEMO_DRAFTS = { isDemoDraft: { $in: [true, false, null] } };

const Product = mongoose.model("Product", productSchema);
export default Product;
