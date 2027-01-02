// Single source of truth for cart/checkout pricing math.
// Mirrors backend Product virtuals & shipping rule (orderController.computeShipping).
// Whenever you change one of these formulas, update the matching backend code too.

export const FREE_SHIPPING_THRESHOLD = 500;
export const FLAT_SHIPPING_FEE = 50;

const round2 = (n) => Number((n || 0).toFixed(2));

// Per-unit numbers from a cart item (which mirrors a Product document).
const perUnit = (item) => {
  const basePrice = Number(item.basePrice) || 0;
  const discountPercentage = Number(item.discountPercentage) || 0;
  const taxPercentage = Number(item.taxPercentage) || 0;

  // discountAmount and taxAmount may already be present (from server). Prefer them
  // if defined; otherwise derive them so cart still works for legacy items.
  const discountAmount =
    item.discountAmount != null
      ? Number(item.discountAmount)
      : (basePrice * discountPercentage) / 100;

  const discounted = basePrice - discountAmount;

  const taxAmount =
    item.taxAmount != null
      ? Number(item.taxAmount)
      : (discounted * taxPercentage) / 100;

  const finalPrice =
    item.finalPrice != null
      ? Number(item.finalPrice)
      : discounted + taxAmount;

  return { basePrice, discountAmount, taxAmount, finalPrice };
};

export const computeShipping = (itemsTotalAfterTax) =>
  itemsTotalAfterTax > FREE_SHIPPING_THRESHOLD ? 0 : FLAT_SHIPPING_FEE;

export const calculateCartPricing = (cartItems = []) => {
  let itemsPrice = 0;
  let totalDiscount = 0;
  let taxPrice = 0;
  let itemsTotal = 0;

  for (const item of cartItems) {
    const { basePrice, discountAmount, taxAmount, finalPrice } = perUnit(item);
    const qty = Number(item.quantity) || 0;
    itemsPrice += basePrice * qty;
    totalDiscount += discountAmount * qty;
    taxPrice += taxAmount * qty;
    itemsTotal += finalPrice * qty;
  }

  const shippingPrice = computeShipping(itemsTotal);
  const totalPrice = round2(itemsTotal + shippingPrice);

  return {
    itemsPrice: round2(itemsPrice),
    totalDiscount: round2(totalDiscount),
    taxPrice: round2(taxPrice),
    shippingPrice,
    totalPrice,
  };
};

// What a product card, page or cart line shows next to the price. Only for
// display: what is charged comes from the server.
//   price      what the buyer pays for one (finalPrice, tax included)
//   listPrice  the price before the discount, with tax on the same basis.
//              Tax is charged on the discounted price, so comparing price
//              with the untaxed basePrice made a 10% discount with 18% tax
//              look like a price rise (list 1,899, shown 2,016.74).
//   discountPct, youSave  only when price really is below listPrice
export const displayPricing = (item) => {
  const { basePrice, finalPrice } = perUnit(item);
  const taxPercentage = Number(item?.taxPercentage) || 0;
  const listPrice = round2(basePrice * (1 + taxPercentage / 100));
  const saving = round2(listPrice - finalPrice);
  const hasDiscount = saving >= 0.01 && listPrice > 0;
  return {
    price: finalPrice,
    listPrice,
    hasDiscount,
    discountPct: hasDiscount ? Math.round((saving / listPrice) * 100) : 0,
    youSave: hasDiscount ? saving : 0,
  };
};

// Per-line numbers, used by cart/review rendering.
export const calculateLinePricing = (item) => {
  const { basePrice, discountAmount, taxAmount, finalPrice } = perUnit(item);
  const qty = Number(item.quantity) || 0;
  return {
    basePriceLine: round2(basePrice * qty),
    discountAmountLine: round2(discountAmount * qty),
    taxAmountLine: round2(taxAmount * qty),
    itemTotal: round2(finalPrice * qty),
  };
};
