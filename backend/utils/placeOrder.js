// Writes an order to the database: the buyer's order, one order per seller and,
// when the order is already paid, the payment records. Both checkout paths
// (cash on delivery and Razorpay) end here, so they cannot drift apart.
import Order from "../models/Order.js";
import SellerOrder from "../models/SellerOrder.js";
import SellerTransaction from "../models/SellerTransaction.js";
import Transaction from "../models/Transaction.js";

export const PAYMENT_COD = "Cash on Delivery";
export const PAYMENT_ONLINE = "Online Payment";

const sum = (lines, pick) =>
  +lines.reduce((total, line) => total + pick(line) * line.quantity, 0).toFixed(2);

const asOrderItem = (line) => ({
  ...line,
  orderStatus: "Processing",
  isCancelled: false,
  isDelivered: false,
});

/**
 * Builds everything one order consists of, already linked to each other, and
 * saves nothing. The demo store uses this to write its sample orders in bulk
 * (backend/demo/world.js), so they have exactly the shape of a real one.
 *
 * @param {object} args
 * @param {object} args.user            the buyer (needs _id and email)
 * @param {object} args.priced          result of priceOrderItems()
 * @param {string} args.shippingAddress id of one of the buyer's addresses
 * @param {string} args.paymentMethod   PAYMENT_COD or PAYMENT_ONLINE
 * @param {object} [args.payment]       { paymentId } when the order is already paid
 * @returns {{ order: object, sellerOrders: object[], sellerTransactions: object[], transaction: object|null }}
 */
export const buildOrderDocuments = ({ user, priced, shippingAddress, paymentMethod, payment = null }) => {
  const paid = Boolean(payment);
  const now = new Date();
  const paidFields = paid ? { isPaid: true, paidAt: now } : {};

  const order = new Order({
    user: user._id,
    orderItems: priced.lines.map(asOrderItem),
    shippingAddress,
    paymentMethod,
    itemsPrice: priced.itemsPrice,
    totalDiscount: priced.totalDiscount,
    shippingPrice: priced.shippingPrice,
    taxPrice: priced.taxPrice,
    totalPrice: priced.totalPrice,
    ...paidFields,
  });

  const bySeller = new Map();
  for (const line of priced.lines) {
    const key = line.seller.toString();
    if (!bySeller.has(key)) bySeller.set(key, []);
    bySeller.get(key).push(line);
  }

  const sellerOrders = [];
  const sellerTransactions = [];
  for (const [sellerId, lines] of bySeller) {
    const sellerTotal = sum(lines, (l) => l.price);
    const sellerOrder = new SellerOrder({
      order: order._id,
      seller: sellerId,
      user: user._id,
      items: lines.map(({ seller, ...rest }) => asOrderItem(rest)),
      itemsPrice: sum(lines, (l) => l.basePrice),
      totalDiscount: sum(lines, (l) => l.discountAmount),
      taxPrice: sum(lines, (l) => l.taxAmount),
      totalPrice: sellerTotal,
      ...paidFields,
    });
    sellerOrders.push(sellerOrder);

    if (paid) {
      // No raw gateway payload is stored.
      sellerTransactions.push(
        new SellerTransaction({
          seller: sellerId,
          sellerOrder: sellerOrder._id,
          paymentId: payment.paymentId,
          paymentMethod: "Razorpay",
          status: "success",
          amount: sellerTotal,
          currency: "INR",
          paymentTime: now,
        })
      );
    }
  }
  order.sellerOrders = sellerOrders.map((sellerOrder) => sellerOrder._id);

  let transaction = null;
  if (paid) {
    // paymentId is unique, so a payment can only ever back one order.
    transaction = new Transaction({
      user: user._id,
      order: order._id,
      paymentId: payment.paymentId,
      paymentMethod: "Razorpay",
      status: "success",
      amount: priced.totalPrice,
      currency: "INR",
      email: user.email,
      paymentTime: now,
    });
    order.transaction = transaction._id;
  }

  return { order, sellerOrders, sellerTransactions, transaction };
};

/**
 * Takes the same arguments as buildOrderDocuments and saves what it builds.
 * @returns {{ order: object, transaction: object|null }}
 *
 * If any write fails, everything this call created is deleted again and the
 * error is rethrown, so a half-written order is never left behind.
 */
export const placeOrder = async (args) => {
  const { order, sellerOrders, sellerTransactions, transaction } = buildOrderDocuments(args);

  try {
    await order.save();
    for (const sellerOrder of sellerOrders) {
      await sellerOrder.save();
      const sellerTransaction = sellerTransactions.find((t) => t.sellerOrder.equals(sellerOrder._id));
      if (sellerTransaction) await sellerTransaction.save();
    }
    // Last, because this is the write a payment that was already used fails on.
    if (transaction) await transaction.save();
    return { order, transaction };
  } catch (error) {
    await Promise.allSettled([
      transaction && Transaction.deleteOne({ _id: transaction._id }),
      SellerTransaction.deleteMany({ _id: { $in: sellerTransactions.map((t) => t._id) } }),
      SellerOrder.deleteMany({ _id: { $in: sellerOrders.map((s) => s._id) } }),
      Order.deleteOne({ _id: order._id }),
    ]);
    throw error;
  }
};
