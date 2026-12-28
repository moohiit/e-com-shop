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
 * @param {object} args
 * @param {object} args.user            the buyer (needs _id and email)
 * @param {object} args.priced          result of priceOrderItems()
 * @param {string} args.shippingAddress id of one of the buyer's addresses
 * @param {string} args.paymentMethod   PAYMENT_COD or PAYMENT_ONLINE
 * @param {object} [args.payment]       { paymentId } when the order is already paid
 * @returns {{ order: object, transaction: object|null }}
 *
 * If any write fails, everything this call created is deleted again and the
 * error is rethrown, so a half-written order is never left behind.
 */
export const placeOrder = async ({ user, priced, shippingAddress, paymentMethod, payment = null }) => {
  const paid = Boolean(payment);
  const now = new Date();
  const paidFields = paid ? { isPaid: true, paidAt: now } : {};
  const created = { order: null, sellerOrders: [], sellerTransactions: [], transaction: null };

  try {
    const order = await new Order({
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
    }).save();
    created.order = order._id;

    const bySeller = new Map();
    for (const line of priced.lines) {
      const key = line.seller.toString();
      if (!bySeller.has(key)) bySeller.set(key, []);
      bySeller.get(key).push(line);
    }

    for (const [sellerId, lines] of bySeller) {
      const sellerTotal = sum(lines, (l) => l.price);
      const sellerOrder = await new SellerOrder({
        order: order._id,
        seller: sellerId,
        user: user._id,
        items: lines.map(({ seller, ...rest }) => asOrderItem(rest)),
        itemsPrice: sum(lines, (l) => l.basePrice),
        totalDiscount: sum(lines, (l) => l.discountAmount),
        taxPrice: sum(lines, (l) => l.taxAmount),
        totalPrice: sellerTotal,
        ...paidFields,
      }).save();
      created.sellerOrders.push(sellerOrder._id);

      if (paid) {
        // No raw gateway payload is stored.
        const sellerTransaction = await SellerTransaction.create({
          seller: sellerId,
          sellerOrder: sellerOrder._id,
          paymentId: payment.paymentId,
          paymentMethod: "Razorpay",
          status: "success",
          amount: sellerTotal,
          currency: "INR",
          paymentTime: now,
        });
        created.sellerTransactions.push(sellerTransaction._id);
      }
    }

    order.sellerOrders = created.sellerOrders;

    let transaction = null;
    if (paid) {
      // paymentId is unique, so a payment can only ever back one order.
      transaction = await Transaction.create({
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
      created.transaction = transaction._id;
      order.transaction = transaction._id;
    }

    await order.save();
    return { order, transaction };
  } catch (error) {
    await Promise.allSettled([
      created.transaction && Transaction.deleteOne({ _id: created.transaction }),
      SellerTransaction.deleteMany({ _id: { $in: created.sellerTransactions } }),
      SellerOrder.deleteMany({ _id: { $in: created.sellerOrders } }),
      created.order && Order.deleteOne({ _id: created.order }),
    ]);
    throw error;
  }
};
