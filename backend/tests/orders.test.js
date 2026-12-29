import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Order from '../models/Order.js';
import SellerOrder from '../models/SellerOrder.js';
import SellerTransaction from '../models/SellerTransaction.js';
import Transaction from '../models/Transaction.js';
import Product from '../models/Product.js';
import { razorpayInstance } from '../config/razorpay.js';
import { placeOrder, PAYMENT_ONLINE } from '../utils/placeOrder.js';
import { priceOrderItems } from '../utils/pricing.js';
import { makeUser, makeProduct, makeAddress, auth, razorpaySignature } from './helpers.js';

const stockOf = async (product) => (await Product.findById(product._id)).stock;

let buyer, seller, address, cheap, pricey;

beforeEach(async () => {
  buyer = await makeUser();
  seller = await makeUser({ role: 'seller' });
  address = await makeAddress(buyer);
  // 100 with 10% off and 18% tax: 90 + 16.20 = 106.20 each
  cheap = await makeProduct(seller, { basePrice: 100, discountPercentage: 10, taxPercentage: 18, stock: 10 });
  pricey = await makeProduct(seller, { basePrice: 600, stock: 3 });
});

describe('cash on delivery', () => {
  const place = (body, user = buyer) => request(app).post('/api/orders').set(auth(user)).send(body);

  it('prices the order on the server and ignores numbers sent by the browser', async () => {
    const res = await place({
      orderItems: [{ product: cheap._id.toString(), quantity: 2, price: 1, finalPrice: 1 }],
      shippingAddress: address._id.toString(),
      paymentMethod: 'Online Payment', // a lie: this route is cash on delivery
      itemsPrice: 1,
      shippingPrice: 0,
      totalPrice: 1,
    });

    expect(res.status).toBe(201);
    const order = await Order.findById(res.body.order._id);
    expect(order.totalPrice).toBe(262.4); // 2 × 106.20 + 50 shipping
    expect(order.shippingPrice).toBe(50);
    expect(order.itemsPrice).toBe(200);
    expect(order.totalDiscount).toBe(20);
    expect(order.taxPrice).toBe(32.4);
    expect(order.paymentMethod).toBe('Cash on Delivery');
    expect(order.isPaid).toBe(false);
    expect(await stockOf(cheap)).toBe(8);

    const sellerOrders = await SellerOrder.find({ order: order._id });
    expect(sellerOrders).toHaveLength(1);
    expect(sellerOrders[0].totalPrice).toBe(212.4);
    expect(order.sellerOrders).toHaveLength(1);
  });

  it('ships free above 500', async () => {
    const res = await place({
      orderItems: [{ product: pricey._id.toString(), quantity: 1 }],
      shippingAddress: address._id.toString(),
    });
    expect(res.status).toBe(201);
    expect(res.body.order.shippingPrice).toBe(0);
    expect(res.body.order.totalPrice).toBe(600);
  });

  it('refuses a quantity that is not a whole number of 1 or more', async () => {
    for (const quantity of [-5, 0, 1.5, '2', null, { $gt: 0 }]) {
      const res = await place({
        orderItems: [{ product: cheap._id.toString(), quantity }],
        shippingAddress: address._id.toString(),
      });
      expect(res.status).toBe(400);
    }
    expect(await stockOf(cheap)).toBe(10);
    expect(await Order.countDocuments()).toBe(0);
  });

  it('refuses an address that belongs to somebody else', async () => {
    const stranger = await makeUser();
    const theirs = await makeAddress(stranger);
    const res = await place({
      orderItems: [{ product: cheap._id.toString(), quantity: 1 }],
      shippingAddress: theirs._id.toString(),
    });
    expect(res.status).toBe(400);
    expect(await Order.countDocuments()).toBe(0);
    expect(await stockOf(cheap)).toBe(10);
  });

  it('puts stock back when a later line cannot be filled', async () => {
    const res = await place({
      orderItems: [
        { product: cheap._id.toString(), quantity: 2 },
        { product: pricey._id.toString(), quantity: 4 }, // only 3 in stock
      ],
      shippingAddress: address._id.toString(),
    });
    expect(res.status).toBe(400);
    expect(await stockOf(cheap)).toBe(10);
    expect(await stockOf(pricey)).toBe(3);
    expect(await Order.countDocuments()).toBe(0);
  });
});

describe('online payment', () => {
  const initiate = (body, user = buyer) =>
    request(app).post('/api/transactions/initiate').set(auth(user)).send(body);
  const verify = (body, user = buyer) =>
    request(app).post('/api/transactions/verify-and-create').set(auth(user)).send(body);

  const cart = () => ({
    orderItems: [{ product: cheap._id.toString(), quantity: 2 }],
    shippingAddress: address._id.toString(),
    paymentMethod: 'Online Payment',
  });

  /** What Razorpay would report for an order this buyer started. */
  const razorpayHas = (amount, userId = buyer._id.toString()) =>
    razorpayInstance.orders.fetch.mockResolvedValue({ id: 'order_1', amount, notes: { userId } });

  const paid = (orderData = cart()) => ({
    razorpayOrderId: 'order_1',
    razorpayPaymentId: 'pay_1',
    razorpaySignature: razorpaySignature('order_1', 'pay_1'),
    orderData,
  });

  it('asks Razorpay for the server total, not the amount the browser sent', async () => {
    razorpayInstance.orders.create.mockImplementation(async (opts) => ({
      id: 'order_1',
      amount: opts.amount,
      currency: opts.currency,
    }));

    const res = await initiate({ amount: 1, orderItems: cart().orderItems });
    expect(res.status).toBe(200);
    expect(res.body.amount).toBe(26240); // ₹262.40 in paise

    const sent = razorpayInstance.orders.create.mock.calls[0][0];
    expect(sent.amount).toBe(26240);
    expect(sent.notes.userId).toBe(buyer._id.toString());

    // The checkout window opens with the key the order was created with.
    expect(res.body.keyId).toBe(process.env.RAZORPAY_KEY_ID);
    expect(JSON.stringify(res.body)).not.toContain(process.env.RAZORPAY_KEY_SECRET);
  });

  it('says so when Razorpay refuses the store\'s own keys', async () => {
    razorpayInstance.orders.create.mockRejectedValueOnce({
      statusCode: 401,
      error: { description: 'Authentication failed', code: 'BAD_REQUEST_ERROR' },
    });

    const res = await initiate({ orderItems: cart().orderItems });
    expect(res.status).toBe(503);
    expect(res.body.code).toBe('PAYMENTS_UNAVAILABLE');
    expect(res.body.message).toMatch(/Cash on Delivery/);
    expect(res.body.keyId).toBeUndefined();

    // Any other failure is still reported as before.
    razorpayInstance.orders.create.mockRejectedValueOnce(new Error('network down'));
    expect((await initiate({ orderItems: cart().orderItems })).status).toBe(500);
  });

  it('will not start a payment from an amount alone, or for more than is in stock', async () => {
    expect((await initiate({ amount: 1 })).status).toBe(400);
    const res = await initiate({ orderItems: [{ product: pricey._id.toString(), quantity: 9 }] });
    expect(res.status).toBe(400);
    expect(razorpayInstance.orders.create).not.toHaveBeenCalled();
  });

  it('creates a paid order when the amount collected matches', async () => {
    razorpayHas(26240);
    const res = await verify(paid());

    expect(res.status).toBe(200);
    const order = await Order.findById(res.body.order._id);
    expect(order.isPaid).toBe(true);
    expect(order.totalPrice).toBe(262.4);
    expect(order.shippingPrice).toBe(50);
    expect(order.paymentMethod).toBe('Online Payment');
    expect(await stockOf(cheap)).toBe(8);

    const tx = await Transaction.findOne({ paymentId: 'pay_1' });
    expect(tx.amount).toBe(262.4);
    expect(tx.email).toBe(buyer.email);
    expect(order.transaction.toString()).toBe(tx._id.toString());
    expect(await SellerTransaction.countDocuments({ paymentId: 'pay_1' })).toBe(1);
    expect(razorpayInstance.payments.refund).not.toHaveBeenCalled();
  });

  it('refuses and refunds a payment smaller than the order total', async () => {
    razorpayHas(100); // ₹1 was collected for a ₹262.40 order
    const res = await verify(paid());

    expect(res.status).toBe(400);
    expect(res.body.refunded).toBe(true);
    expect(razorpayInstance.payments.refund).toHaveBeenCalledWith('pay_1', expect.anything());
    expect(await Order.countDocuments()).toBe(0);
    expect(await Transaction.countDocuments()).toBe(0);
    expect(await stockOf(cheap)).toBe(10);
  });

  it('rejects a forged signature without touching anything', async () => {
    razorpayHas(26240);
    const res = await verify({ ...paid(), razorpaySignature: 'f'.repeat(64) });
    expect(res.status).toBe(400);
    expect(await Order.countDocuments()).toBe(0);
    expect(razorpayInstance.payments.refund).not.toHaveBeenCalled();
  });

  it('will not use a payment that another account started', async () => {
    const other = await makeUser();
    razorpayHas(26240, other._id.toString());
    const res = await verify(paid());
    expect(res.status).toBe(403);
    expect(await Order.countDocuments()).toBe(0);
    expect(razorpayInstance.payments.refund).not.toHaveBeenCalled();
  });

  it('refunds when stock ran out between paying and ordering', async () => {
    razorpayHas(26240);
    await Product.updateOne({ _id: cheap._id }, { stock: 1 });
    const res = await verify(paid());
    expect(res.status).toBe(400);
    expect(res.body.refunded).toBe(true);
    expect(await Order.countDocuments()).toBe(0);
    expect(await stockOf(cheap)).toBe(1);
  });

  it('turns one payment into one order, however often it is submitted', async () => {
    razorpayHas(26240);
    const first = await verify(paid());
    const second = await verify(paid());
    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(second.body.message).toMatch(/already processed/i);
    expect(await Order.countDocuments()).toBe(1);
    expect(await stockOf(cheap)).toBe(8);
    expect(razorpayInstance.payments.refund).not.toHaveBeenCalled();
  });

  it('leaves nothing behind when an order cannot be written completely', async () => {
    await Transaction.init(); // the rule that a payment id is used once
    const priced = await priceOrderItems([{ product: cheap._id.toString(), quantity: 2 }]);
    const order = {
      user: buyer,
      priced,
      shippingAddress: address._id,
      paymentMethod: PAYMENT_ONLINE,
      payment: { paymentId: 'pay_used_twice' },
    };

    const first = await placeOrder(order);
    // The second attempt fails on its last write, the payment record.
    await expect(placeOrder(order)).rejects.toMatchObject({ code: 11000 });

    expect((await Order.find()).map((o) => o._id.toString())).toEqual([first.order._id.toString()]);
    expect(await SellerOrder.countDocuments()).toBe(1);
    expect(await SellerTransaction.countDocuments()).toBe(1);
    expect(await Transaction.countDocuments()).toBe(1);

    // What was written is complete: the order points at its parts.
    const saved = await Order.findById(first.order._id);
    expect(saved.sellerOrders).toHaveLength(1);
    expect(await SellerOrder.countDocuments({ _id: saved.sellerOrders[0], order: saved._id })).toBe(1);
    expect(saved.transaction.toString()).toBe(first.transaction._id.toString());
  });
});
