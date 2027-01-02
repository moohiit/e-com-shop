import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Order from '../models/Order.js';
import SellerOrder from '../models/SellerOrder.js';
import Product from '../models/Product.js';
import Return from '../models/Return.js';
import sendEmail from '../utils/sendEmail.js';
import { razorpayInstance } from '../config/razorpay.js';
import { placeOrder, PAYMENT_COD, PAYMENT_ONLINE } from '../utils/placeOrder.js';
import { priceOrderItems } from '../utils/pricing.js';
import { makeUser, makeProduct, makeAddress, auth } from './helpers.js';

const refund = razorpayInstance.payments.refund;

let admin, buyer, seller, address, mug, lamp;

beforeEach(async () => {
  admin = await makeUser({ role: 'admin' });
  buyer = await makeUser();
  seller = await makeUser({ role: 'seller' });
  address = await makeAddress(buyer);
  // 100 with 10% off and 18% tax: 106.20 each
  mug = await makeProduct(seller, { basePrice: 100, discountPercentage: 10, taxPercentage: 18, stock: 10 });
  lamp = await makeProduct(seller, { basePrice: 200, stock: 10 });
  // Razorpay answers a moment later, as it does for real: long enough for a
  // second click to arrive while the first is still waiting.
  refund.mockImplementation(async () => {
    await new Promise((resolve) => setTimeout(resolve, 30));
    return { id: 'rfnd_test' };
  });
});

/** An order already placed and, for online payment, paid. lines: [[product, quantity]] */
const place = async (paymentMethod, lines) => {
  const priced = await priceOrderItems(lines.map(([p, quantity]) => ({ product: p._id.toString(), quantity })));
  const payment = paymentMethod === PAYMENT_ONLINE ? { paymentId: 'pay_1' } : null;
  return (await placeOrder({ user: buyer, priced, shippingAddress: address._id, paymentMethod, payment })).order;
};

const sellerOrderOf = (order) => SellerOrder.findOne({ order: order._id });
const lineOf = async (order, product) =>
  (await Order.findById(order._id)).orderItems.find((i) => i.product.equals(product._id));
const stockOf = async (product) => (await Product.findById(product._id)).stock;

const buyerCancel = (order, product) =>
  request(app)
    .put(`/api/orders/${order._id}/cancel-item`)
    .set(auth(buyer))
    .send({ productId: product._id.toString(), reason: 'Changed my mind' });

const sellerCancel = (sellerOrder, product) =>
  request(app)
    .put(`/api/seller-orders/${sellerOrder._id}/cancel-item`)
    .set(auth(seller))
    .send({ productId: product._id.toString(), reason: 'Out of stock' });

const deliver = async (order, product) => {
  const so = await sellerOrderOf(order);
  const res = await request(app)
    .put(`/api/seller-orders/${so._id}/item-status`)
    .set(auth(seller))
    .send({ productId: product._id.toString(), status: 'Delivered' });
  expect(res.status).toBe(200);
};

/** The buyer asks to return a delivered item; the pending return. */
const askReturn = async (order, product) => {
  const res = await request(app)
    .post('/api/returns')
    .set(auth(buyer))
    .send({ orderId: order._id.toString(), productId: product._id.toString(), reason: 'Too small' });
  expect(res.status).toBe(201);
  return res.body.returnRequest;
};

const approve = (ret) =>
  request(app).put(`/api/returns/${ret._id}/approve`).set(auth(seller)).send({ sellerNote: 'Sorry' });

const itemRefunds = (query = '') =>
  request(app).get(`/api/transactions/admin/refunds${query}`).set(auth(admin));

describe('a seller cancelling an item', () => {
  it('refunds a buyer who paid online, as the buyer\'s own cancel would', async () => {
    const order = await place(PAYMENT_ONLINE, [[mug, 2], [lamp, 1]]);
    const res = await sellerCancel(await sellerOrderOf(order), mug);

    expect(res.status).toBe(200);
    expect(res.body.refund).toMatchObject({ refunded: true, amount: 212.4, refundId: 'rfnd_test' });
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith('pay_1', { amount: 21240, speed: 'normal' });

    const line = await lineOf(order, mug);
    expect(line.isCancelled).toBe(true);
    expect(line.refund).toMatchObject({ status: 'refunded', amount: 212.4, refundId: 'rfnd_test' });
    const so = await sellerOrderOf(order);
    expect(so.items.find((i) => i.product.equals(mug._id)).orderStatus).toBe('Cancelled');
    expect(await stockOf(mug)).toBe(12);

    // The buyer hears about it, as after their own cancel.
    expect(sendEmail).toHaveBeenCalledWith(buyer.email, expect.stringMatching(/^Item Cancelled/), expect.any(String));

    // And it shows on the admin Payments page.
    const listed = await itemRefunds('?all=1');
    expect(listed.body.refunds).toMatchObject([{ status: 'refunded', amount: 212.4, name: mug.name }]);
  });

  it('refunds the shipping fee too when it cancels the last item left', async () => {
    const order = await place(PAYMENT_ONLINE, [[lamp, 1]]); // 200 + 50 shipping
    const res = await sellerCancel(await sellerOrderOf(order), lamp);
    expect(res.body.refund).toMatchObject({ refunded: true, amount: 250 });
    expect(refund).toHaveBeenCalledWith('pay_1', { amount: 25000, speed: 'normal' });
  });

  it('sends nothing back for cash on delivery, which has not been paid', async () => {
    const order = await place(PAYMENT_COD, [[mug, 2]]);
    const res = await sellerCancel(await sellerOrderOf(order), mug);
    expect(res.status).toBe(200);
    expect(res.body.refund).toBeNull();
    expect(refund).not.toHaveBeenCalled();
    expect((await lineOf(order, mug)).refund?.status).toBeUndefined();
    expect(await stockOf(mug)).toBe(12);
  });
});

describe('one item, one refund', () => {
  it('refunds and restocks once when the buyer clicks cancel twice', async () => {
    const order = await place(PAYMENT_ONLINE, [[mug, 2], [lamp, 1]]);
    const answers = await Promise.all([buyerCancel(order, mug), buyerCancel(order, mug)]);

    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(await stockOf(mug)).toBe(12);
  });

  it('refunds and restocks once when the buyer and the seller cancel at the same moment', async () => {
    const order = await place(PAYMENT_ONLINE, [[mug, 2], [lamp, 1]]);
    const so = await sellerOrderOf(order);
    const answers = await Promise.all([buyerCancel(order, mug), sellerCancel(so, mug)]);

    expect(answers.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(await stockOf(mug)).toBe(12);
  });

  it('refunds and restocks once when the seller approves a return twice', async () => {
    const order = await place(PAYMENT_ONLINE, [[mug, 2], [lamp, 1]]);
    await deliver(order, mug);
    const ret = await askReturn(order, mug);

    const answers = await Promise.all([approve(ret), approve(ret)]);
    expect(answers.map((r) => r.status).sort()).toEqual([200, 400]);
    expect(refund).toHaveBeenCalledTimes(1);
    expect(refund).toHaveBeenCalledWith('pay_1', { amount: 21240, speed: 'normal' });
    expect(await stockOf(mug)).toBe(12);
    expect(await Return.findById(ret._id)).toMatchObject({ status: 'Refunded', refundId: 'rfnd_test' });
  });
});

describe('a refund that fails', () => {
  const refused = () =>
    refund.mockRejectedValueOnce({ statusCode: 400, error: { description: 'The refund amount is invalid' } });

  it('is recorded on the cancelled item and listed for the admin, not kept quietly', async () => {
    const order = await place(PAYMENT_ONLINE, [[mug, 2], [lamp, 1]]);
    refused();
    const res = await buyerCancel(order, mug);

    // The cancellation stands; the buyer is told the refund did not go through.
    expect(res.status).toBe(200);
    expect(res.body.refund).toMatchObject({ refunded: false, amount: 212.4 });
    expect(res.body.refund.message).toMatch(/The refund amount is invalid.*recorded/);

    const line = await lineOf(order, mug);
    expect(line.isCancelled).toBe(true);
    expect(line.refund).toMatchObject({ status: 'failed', amount: 212.4, note: 'The refund amount is invalid' });
    expect(await stockOf(mug)).toBe(12);

    const listed = await itemRefunds();
    expect(listed.status).toBe(200);
    expect(listed.body.refunds).toMatchObject([
      { status: 'failed', amount: 212.4, order: order._id.toString(), user: { email: buyer.email } },
    ]);
    // Only an admin sees it.
    expect((await request(app).get('/api/transactions/admin/refunds').set(auth(seller))).status).toBe(403);
  });

  it('on a return, says so, keeps the return approved and lists it for the admin', async () => {
    const order = await place(PAYMENT_ONLINE, [[mug, 2], [lamp, 1]]);
    await deliver(order, mug);
    const ret = await askReturn(order, mug);
    refused();

    const res = await approve(ret);
    expect(res.status).toBe(502);
    expect(res.body.message).toMatch(/approved.*refund failed: The refund amount is invalid/);

    // Approved, not Refunded, and not Pending: approving again cannot send
    // a second refund before somebody has looked at the first.
    expect((await Return.findById(ret._id)).status).toBe('Approved');
    expect((await approve(ret)).status).toBe(400);
    expect(refund).toHaveBeenCalledTimes(1);

    expect((await lineOf(order, mug)).refund).toMatchObject({ status: 'failed', amount: 212.4 });
    expect(await stockOf(mug)).toBe(12);
    expect((await itemRefunds()).body.refunds).toMatchObject([{ status: 'failed', amount: 212.4 }]);
  });

  it('lists a refund left unfinished for ten minutes, when the server stopped half way', async () => {
    const order = await place(PAYMENT_ONLINE, [[mug, 2], [lamp, 1]]);
    const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000);
    await Order.updateOne(
      { _id: order._id },
      {
        $set: {
          'orderItems.0.isCancelled': true,
          'orderItems.0.refund': { status: 'pending', at: minutesAgo(11) },
          'orderItems.1.isCancelled': true,
          'orderItems.1.refund': { status: 'pending', at: minutesAgo(1) }, // may still finish
        },
      }
    );
    const listed = await itemRefunds();
    expect(listed.body.refunds).toHaveLength(1);
    expect(listed.body.refunds[0]).toMatchObject({ status: 'pending', name: mug.name });
  });
});

describe('returns on cash on delivery', () => {
  it('refund a delivered item while another item of the order is still on its way', async () => {
    const order = await place(PAYMENT_COD, [[mug, 2], [lamp, 1]]);
    await deliver(order, mug); // the lamp is still on its way, so the order is not marked paid
    expect((await Order.findById(order._id)).isPaid).toBe(false);
    const ret = await askReturn(order, mug);

    const res = await approve(ret);
    expect(res.status).toBe(200);
    expect(res.body.returnRequest.status).toBe('Refunded');
    expect(res.body.returnRequest.refundId).toMatch(/^COD_REFUND_/);
    expect(refund).not.toHaveBeenCalled(); // paid in cash: sent back by bank transfer
    expect((await lineOf(order, mug)).refund).toMatchObject({ status: 'refunded', method: 'bank_transfer' });
    expect(await stockOf(mug)).toBe(12);
  });
});
