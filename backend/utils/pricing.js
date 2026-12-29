// Single source of truth for what an order costs.
// The browser shows the same numbers (frontend/src/utils/pricing.js), but only
// the values computed here are ever charged or stored.
import Product from "../models/Product.js";
import { isObjectId } from "./validate.js";

export const FREE_SHIPPING_THRESHOLD = 500;
export const FLAT_SHIPPING_FEE = 50;
export const MAX_ORDER_LINES = 50;
export const MAX_LINE_QUANTITY = 100;

export const computeShipping = (itemsTotalAfterTax) =>
  itemsTotalAfterTax > FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;

/** Rupees to paise, the unit Razorpay works in. */
export const toPaise = (rupees) => Math.round(rupees * 100);

/**
 * Checks the order lines a client sent. Returns { items } with one entry per
 * product ({ product, quantity }), or { error } with a message for the buyer.
 * A quantity must be a whole number from 1 to MAX_LINE_QUANTITY: a negative
 * one would pass the stock test and add stock.
 */
export const parseOrderItems = (orderItems) => {
  if (!Array.isArray(orderItems) || orderItems.length === 0) {
    return { error: "No order items" };
  }
  if (orderItems.length > MAX_ORDER_LINES) {
    return { error: `An order can have at most ${MAX_ORDER_LINES} different products` };
  }

  const byProduct = new Map();
  for (const item of orderItems) {
    const product = item && typeof item === "object" ? item.product : null;
    const quantity = item && typeof item === "object" ? item.quantity : null;
    if (!isObjectId(product)) return { error: "Invalid product in order" };
    if (!Number.isInteger(quantity) || quantity < 1) {
      return { error: "Quantity must be a whole number of 1 or more" };
    }
    const total = (byProduct.get(product) || 0) + quantity;
    if (total > MAX_LINE_QUANTITY) {
      return { error: `You can order at most ${MAX_LINE_QUANTITY} of one product` };
    }
    byProduct.set(product, total);
  }

  return {
    items: [...byProduct].map(([product, quantity]) => ({ product, quantity })),
  };
};

/**
 * Prices validated order lines against products that are already loaded
 * (byId: product id as a string -> Product document). Reads nothing.
 * Returns { error, status } when a product is missing, inactive or short on
 * stock; otherwise the lines and every total.
 */
export const priceLines = (items, byId) => {
  let itemsPrice = 0;
  let totalDiscount = 0;
  let taxPrice = 0;
  let itemsTotal = 0;
  const lines = [];

  for (const { product: productId, quantity } of items) {
    const product = byId.get(productId);
    if (!product || product.isActive === false) {
      return { status: 404, error: "A product in your cart is no longer available" };
    }
    if (product.stock < quantity) {
      return { status: 400, error: `Insufficient stock for: ${product.name}` };
    }

    const { basePrice, discountAmount, taxAmount, finalPrice } = product;
    itemsPrice += basePrice * quantity;
    totalDiscount += discountAmount * quantity;
    taxPrice += taxAmount * quantity;
    itemsTotal += finalPrice * quantity;

    lines.push({
      product: product._id,
      name: product.name,
      quantity,
      price: finalPrice,
      basePrice,
      discountPercentage: product.discountPercentage,
      discountAmount,
      taxPercentage: product.taxPercentage,
      taxAmount,
      seller: product.seller,
    });
  }

  const shippingPrice = computeShipping(itemsTotal);

  return {
    lines,
    itemsPrice: +itemsPrice.toFixed(2),
    totalDiscount: +totalDiscount.toFixed(2),
    taxPrice: +taxPrice.toFixed(2),
    shippingPrice,
    totalPrice: +(itemsTotal + shippingPrice).toFixed(2),
  };
};

/**
 * Prices validated order lines from the database. Nothing is reserved here.
 * Returns what priceLines returns, all computed on the server.
 */
export const priceOrderItems = async (items) => {
  const products = await Product.find({ _id: { $in: items.map((i) => i.product) } });
  return priceLines(items, new Map(products.map((p) => [p._id.toString(), p])));
};

/**
 * Takes the stock for every line, one atomic conditional update each, so two
 * buyers cannot both get the last unit. If any line cannot be filled, the
 * lines already taken are put back and { error } is returned.
 */
export const reserveStock = async (lines) => {
  const taken = [];
  for (const line of lines) {
    const reserved = await Product.findOneAndUpdate(
      { _id: line.product, stock: { $gte: line.quantity } },
      { $inc: { stock: -line.quantity } },
      { new: true }
    );
    if (!reserved) {
      await releaseStock(taken);
      return { error: `Insufficient stock for: ${line.name}` };
    }
    taken.push(line);
  }
  return { taken };
};

/** Puts reserved stock back. Best effort: a failure is logged, not thrown. */
export const releaseStock = async (lines) => {
  for (const line of lines) {
    try {
      await Product.findByIdAndUpdate(line.product, { $inc: { stock: line.quantity } });
    } catch (err) {
      console.error("Stock rollback failed for", String(line.product), err.message);
    }
  }
};
