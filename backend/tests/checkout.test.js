import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import crypto from 'crypto';
import request from 'supertest';
import app from '../app.js';
import Checkout from '../models/Checkout.js';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Transaction from '../models/Transaction.js';
import { razorpayInstance } from '../config/razorpay.js';
import sendEmail from '../utils/sendEmail.js';
import { settleCheckout, sweepCheckouts, SETTLE_GRACE_MS } from '../utils/paidCheckout.js';
import { makeUser, makeProduct, makeAddress, auth, razorpaySignature } from './helpers.js';

const WEBHOOK_SECRET = 'vitest-webhook-secret';
const stockOf = async (product) => (await Product.findById(product._id)).stock;
// sendEmailInBackground does not wait; give it a moment.
const flush = () => new Promise((resolve) => setTimeout(resolve, 20));

let buyer, seller, address, cheap;

beforeEach(async () => {
  process.env.RAZORPAY_WEBHOOK_SECRET = WEBHOOK_SECRET;
  buyer = await makeUser();
  seller = await makeUser({ role: 'seller' });
  address = await makeAddress(buyer);
  // 100 with 10% off and 18% tax: 106.20 each; two of them plus 50 delivery = 262.40
  cheap = await makeProduct(seller, { basePrice: 100, discountPercentage: 10, taxPercentage: 18, stock: 10 });
  razorpayInstance.orders.create.mockImplementation(async (opts) => ({
    id: 'order_1',
    amount: opts.amount,
    currency: 'INR',
    notes: opts.notes,
  }));
});

afterEach(() => {
  delete process.env.RAZORPAY_WEBHOOK_SECRET;
});

const cart = () => ({
  orderItems: [{ product: cheap._id.toString(), quantity: 2 }],
  shippingAddress: address._id.toString(),
});

const initiate = (body = cart(), user = buyer) =>
  request(app).post('/api/transactions/initiate').set(auth(user)).send(body);

const verify = (user = buyer) =>
  request(app)
    .post('/api/transactions/verify-and-create')
    .set(auth(user))
    .send({
      razorpayOrderId: 'order_1',
      razorpayPaymentId: 'pay_1',
      razorpaySignature: razorpaySignature('order_1', 'pay_1'),
      orderData: { ...cart(), paymentMethod: 'Online Payment' },
    });

const webhook = (body, { secret = WEBHOOK_SECRET, signature } = {}) => {
  const raw = typeof body === 'string' ? body : JSON.stringify(body);
  const sig = signature ?? crypto.createHmac('sha256', secret).update(raw).digest('hex');
  return request(app)
    .post('/api/payments/razorpay-webhook')
    .set('Content-Type', 'application/json')
    .set('X-Razorpay-Signature', sig)
    .send(raw);
};

const captured = (amount = 26240, orderId = 'order_1', paymentId = 'pay_1') => ({
  event: 'payment.captured',
  payload: { payment: { entity: { id: paymentId, order_id: orderId, amount, status: 'captured' } } },
});

const razorpayHas = (amount, userId = buyer._id.toString()) =>
  razorpayInstance.orders.fetch.mockResolvedValue({ id: 'order_1', amount, notes: { userId } });

describe('starting a payment saves the checkout', () => {
  it('keeps the cart, the address and the amount', async () => {
    const res = await initiate();
    expect(res.status).toBe(200);

    const checkout = await Checkout.findOne({ razorpayOrderId: 'order_1' });
    expect(checkout.status).toBe('started');
    expect(checkout.user.toString()).toBe(buyer._id.toString());
    expect(checkout.shippingAddress.toString()).toBe(address._id.toString());
    expect(checkout.orderItems.map((i) => [i.product.toString(), i.quantity])).toEqual([[cheap._id.toString(), 2]]);
    expect(checkout.amount).toBe(26240);
    expect(checkout.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it('still works without an address (pages loaded before this change)', async () => {
    const res = await initiate({ orderItems: cart().orderItems });
    expect(res.status).toBe(200);
    expect((await Checkout.findOne()).shippingAddress).toBeUndefined();
  });

  it('refuses somebody else\'s address', async () => {
    const other = await makeUser();
    const theirs = await makeAddress(other);
    const res = await initiate({ ...cart(), shippingAddress: theirs._id.toString() });
    expect(res.status).toBe(400);
    expect(razorpayInstance.orders.create).not.toHaveBeenCalled();
    expect(await Checkout.countDocuments()).toBe(0);
  });
});

describe('the webhook', () => {
  it('is switched off until its secret is set', async () => {
    delete process.env.RAZORPAY_WEBHOOK_SECRET;
    const res = await webhook(captured());
    expect(res.status).toBe(503);
  });

  it('refuses a body that Razorpay did not sign', async () => {
    await initiate();
    const res = await webhook(captured(), { secret: 'wrong-secret' });
    expect(res.status).toBe(400);
    expect((await Checkout.findOne()).status).toBe('started');

    const unsigned = await request(app)
      .post('/api/payments/razorpay-webhook')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(captured()));
    expect(unsigned.status).toBe(400);
  });

  it('acknowledges events it does not handle', async () => {
    const res = await webhook({ event: 'refund.processed', payload: {} });
    expect(res.status).toBe(200);
    expect(res.body.ignored).toBe(true);
  });

  it('marks the checkout as paid, once, however often it is sent', async () => {
    await initiate();
    expect((await webhook(captured())).status).toBe(200);
    expect((await webhook(captured())).status).toBe(200);

    const checkout = await Checkout.findOne();
    expect(checkout.status).toBe('paid');
    expect(checkout.paymentId).toBe('pay_1');
    expect(checkout.amountPaid).toBe(26240);
    expect(await Checkout.countDocuments()).toBe(1);
    // Nothing is placed straight away: the browser gets its chance first.
    expect(await Order.countDocuments()).toBe(0);
  });

  it('leaves alone a payment this shop did not start', async () => {
    razorpayInstance.orders.fetch.mockResolvedValue({ id: 'order_x', amount: 500, notes: {} });
    const res = await webhook(captured(500, 'order_x', 'pay_x'));
    expect(res.status).toBe(200);
    expect(await Checkout.countDocuments()).toBe(0);
  });
});

describe('settling a payment the browser never reported', () => {
  const paidCheckout = async () => {
    await initiate();
    await webhook(captured());
    return Checkout.findOne();
  };

  it('places the order from the saved cart', async () => {
    const checkout = await paidCheckout();
    expect(await settleCheckout(checkout._id)).toBe('ordered');

    const order = await Order.findOne();
    expect(order.isPaid).toBe(true);
    expect(order.totalPrice).toBe(262.4);
    expect(order.user.toString()).toBe(buyer._id.toString());
    expect(await stockOf(cheap)).toBe(8);
    expect((await Transaction.findOne({ paymentId: 'pay_1' })).order.toString()).toBe(order._id.toString());

    const after = await Checkout.findById(checkout._id);
    expect(after.status).toBe('ordered');
    expect(after.order.toString()).toBe(order._id.toString());
    expect(razorpayInstance.payments.refund).not.toHaveBeenCalled();

    await flush();
    expect(sendEmail).toHaveBeenCalledWith(buyer.email, expect.stringContaining('Order Confirmed'), expect.any(String));

    // Settling again does nothing.
    expect(await settleCheckout(checkout._id)).toBeNull();
    expect(await Order.countDocuments()).toBe(1);
  });

  it('and the browser, coming back late, gets that same order', async () => {
    const checkout = await paidCheckout();
    await settleCheckout(checkout._id);
    razorpayHas(26240);

    const res = await verify();
    expect(res.status).toBe(200);
    expect(res.body.message).toBe('Payment already processed');
    expect(await Order.countDocuments()).toBe(1);
  });

  it('does nothing when the browser placed it first', async () => {
    const checkout = await paidCheckout();
    razorpayHas(26240);
    expect((await verify()).status).toBe(200);
    expect((await Checkout.findById(checkout._id)).status).toBe('ordered');

    expect(await settleCheckout(checkout._id)).toBeNull();
    expect(await Order.countDocuments()).toBe(1);
    expect(await stockOf(cheap)).toBe(8);
  });

  it('refunds, and tells the buyer, when the stock ran out in the meantime', async () => {
    const checkout = await paidCheckout();
    await Product.updateOne({ _id: cheap._id }, { stock: 1 });

    expect(await settleCheckout(checkout._id)).toBe('refunded');
    expect(razorpayInstance.payments.refund).toHaveBeenCalledWith('pay_1', expect.anything());
    expect(await Order.countDocuments()).toBe(0);
    expect(await stockOf(cheap)).toBe(1);
    expect((await Checkout.findById(checkout._id)).status).toBe('refunded');

    await flush();
    expect(sendEmail).toHaveBeenCalledWith(buyer.email, 'Your ShopEase payment is being refunded', expect.stringContaining('₹262.40'));
  });

  it('refunds a payment it has no cart for', async () => {
    // A Razorpay order this shop created before checkouts were saved.
    razorpayHas(26240);
    await webhook(captured());
    const checkout = await Checkout.findOne();
    expect(checkout.status).toBe('paid');
    expect(checkout.orderItems).toHaveLength(0);

    expect(await settleCheckout(checkout._id)).toBe('refunded');
    expect(await Order.countDocuments()).toBe(0);
  });

  it('keeps a failed refund for somebody to look at', async () => {
    const checkout = await paidCheckout();
    await Product.updateOne({ _id: cheap._id }, { stock: 0 });
    razorpayInstance.payments.refund.mockRejectedValueOnce(new Error('refund refused'));

    expect(await settleCheckout(checkout._id)).toBe('refund_failed');
    const after = await Checkout.findById(checkout._id);
    expect(after.status).toBe('refund_failed');
    expect(after.expiresAt).toBeNull();
  });

  it('the sweep waits out the grace period first', async () => {
    const checkout = await paidCheckout();
    expect(await sweepCheckouts()).toBe(0);
    expect(await Order.countDocuments()).toBe(0);

    await Checkout.updateOne({ _id: checkout._id }, { paidAt: new Date(Date.now() - SETTLE_GRACE_MS - 1000) });
    expect(await sweepCheckouts()).toBe(1);
    expect(await Order.countDocuments()).toBe(1);
  });
});

describe('when the browser reports a payment', () => {
  it('records the order on the checkout', async () => {
    await initiate();
    razorpayHas(26240);
    const res = await verify();
    expect(res.status).toBe(200);
    const checkout = await Checkout.findOne();
    expect(checkout.status).toBe('ordered');
    expect(checkout.order.toString()).toBe(res.body.order._id);
  });

  it('refunds straight away when something unexpected breaks after paying', async () => {
    await initiate();
    razorpayHas(26240);
    const spy = vi.spyOn(Order.prototype, 'save').mockRejectedValueOnce(new Error('database went away'));

    const res = await verify();
    spy.mockRestore();

    expect(res.status).toBe(500);
    expect(res.body.refunded).toBe(true);
    expect(res.body.message).toMatch(/refunded/);
    expect(razorpayInstance.payments.refund).toHaveBeenCalledWith('pay_1', expect.anything());
    expect(await Order.countDocuments()).toBe(0);
    expect(await stockOf(cheap)).toBe(10);
    expect((await Checkout.findOne()).status).toBe('refunded');
  });

  it('records a refusal on the checkout, so the sweep leaves it alone', async () => {
    await initiate();
    await webhook(captured());
    razorpayHas(100); // less than the order total
    const res = await verify();
    expect(res.status).toBe(400);
    expect((await Checkout.findOne()).status).toBe('refunded');

    await Checkout.updateMany({}, { paidAt: new Date(Date.now() - SETTLE_GRACE_MS - 1000) });
    expect(await sweepCheckouts()).toBe(0);
    expect(razorpayInstance.payments.refund).toHaveBeenCalledTimes(1);
  });
});
