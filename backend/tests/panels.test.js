import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Checkout from '../models/Checkout.js';
import Return from '../models/Return.js';
import SellerOrder from '../models/SellerOrder.js';
import { placeOrder, PAYMENT_COD, PAYMENT_ONLINE } from '../utils/placeOrder.js';
import { priceOrderItems } from '../utils/pricing.js';
import { makeUser, makeProduct, makeAddress, auth } from './helpers.js';

let admin, buyer, seller, address, product;

const order = async (paymentMethod = PAYMENT_COD, quantity = 1, payment = null) => {
  const priced = await priceOrderItems([{ product: product._id.toString(), quantity }]);
  return placeOrder({ user: buyer, priced, shippingAddress: address._id, paymentMethod, payment });
};

/** Sets every line of the seller's part of an order to this status. */
const setStatus = async (placed, orderStatus) => {
  const so = await SellerOrder.findOne({ order: placed.order._id });
  so.items.forEach((item) => {
    item.orderStatus = orderStatus;
    item.isCancelled = orderStatus === 'Cancelled';
    if (orderStatus === 'Delivered') item.deliveredAt = new Date();
  });
  await so.save();
  return so;
};

beforeEach(async () => {
  admin = await makeUser({ role: 'admin' });
  buyer = await makeUser({ name: 'Real Customer' });
  seller = await makeUser({ role: 'seller' });
  address = await makeAddress(buyer);
  // 600 with no tax: free delivery, so every order line is easy to add up
  product = await makeProduct(seller, { basePrice: 600, stock: 50 });
});

describe('admin orders', () => {
  it('filters by payment kind and finds an order by its number', async () => {
    const cod = await order(PAYMENT_COD);
    await order(PAYMENT_ONLINE, 1, { paymentId: 'pay_a' });

    const all = await request(app).get('/api/orders?limit=50').set(auth(admin));
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(2);

    const codOnly = await request(app).get('/api/orders?payment=cod').set(auth(admin));
    expect(codOnly.body.orders.map((o) => o._id)).toEqual([cod.order._id.toString()]);

    const number = cod.order._id.toString().slice(-8).toUpperCase();
    const found = await request(app).get(`/api/orders?q=%23${number}`).set(auth(admin));
    expect(found.body.orders.map((o) => o._id)).toEqual([cod.order._id.toString()]);

    const nonsense = await request(app).get('/api/orders?q=not-an-id').set(auth(admin));
    expect(nonsense.body.orders).toEqual([]);
  });

  it('filters by item status', async () => {
    const shipped = await order();
    await order();
    await setStatus(shipped, 'Shipped');
    // The buyer's copy of the order holds the status too.
    const { default: Order } = await import('../models/Order.js');
    await Order.updateOne({ _id: shipped.order._id }, { $set: { 'orderItems.$[].orderStatus': 'Shipped' } });

    const res = await request(app).get('/api/orders?status=Shipped').set(auth(admin));
    expect(res.body.orders.map((o) => o._id)).toEqual([shipped.order._id.toString()]);
  });

  it('is for admins only', async () => {
    expect((await request(app).get('/api/orders').set(auth(buyer))).status).toBe(403);
    expect((await request(app).get('/api/orders').set(auth(seller))).status).toBe(403);
  });

  it('hides real customers from the demo admin', async () => {
    await order();
    const demoAdmin = await makeUser({ role: 'admin', isDemo: true });
    const res = await request(app).get('/api/orders').set(auth(demoAdmin));
    expect(res.status).toBe(200);
    expect(res.body.orders[0].user.name).toBe('Private account');
    expect(res.body.orders[0].shippingAddress.mobileNumber).not.toBe('9000000000');
  });
});

describe('admin returns', () => {
  it('pages, filters and counts by status', async () => {
    const placed = await order();
    const base = {
      order: placed.order._id,
      user: buyer._id,
      seller: seller._id,
      itemName: 'Thing',
      quantity: 1,
      refundAmount: 600,
      reason: 'Too small',
    };
    const other = await makeProduct(seller);
    await Return.create({ ...base, product: product._id, status: 'Pending' });
    await Return.create({ ...base, product: other._id, status: 'Refunded' });

    const all = await request(app).get('/api/returns/admin').set(auth(admin));
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(2);
    expect(all.body.counts).toEqual({ Pending: 1, Refunded: 1 });

    const pending = await request(app).get('/api/returns/admin?status=Pending').set(auth(admin));
    expect(pending.body.returns).toHaveLength(1);
    expect(pending.body.returns[0].status).toBe('Pending');

    // An unknown status is ignored rather than passed to the database.
    const odd = await request(app).get('/api/returns/admin?status[$ne]=x').set(auth(admin));
    expect(odd.status).toBe(200);
  });
});

describe('admin payments', () => {
  it('sums payments by status', async () => {
    await order(PAYMENT_ONLINE, 1, { paymentId: 'pay_a' });
    await order(PAYMENT_ONLINE, 2, { paymentId: 'pay_b' });
    const res = await request(app).get('/api/transactions/admin').set(auth(admin));
    expect(res.status).toBe(200);
    expect(res.body.total).toBe(2);
    expect(res.body.summary.success).toEqual({ amount: 1800, count: 2 });
  });

  it('lists checkouts that need a look, and only to admins', async () => {
    const old = new Date(Date.now() - 60 * 60 * 1000);
    await Checkout.create({ razorpayOrderId: 'order_bad', user: buyer._id, status: 'refund_failed', paymentId: 'pay_bad', expiresAt: null });
    await Checkout.create({ razorpayOrderId: 'order_stuck', user: buyer._id, status: 'paid', paymentId: 'pay_stuck', paidAt: old });
    await Checkout.create({ razorpayOrderId: 'order_new', user: buyer._id, status: 'paid', paymentId: 'pay_new', paidAt: new Date() });
    await Checkout.create({ razorpayOrderId: 'order_fine', user: buyer._id, status: 'ordered', paymentId: 'pay_fine' });

    const res = await request(app).get('/api/transactions/admin/checkouts').set(auth(admin));
    expect(res.status).toBe(200);
    expect(res.body.checkouts.map((c) => c.razorpayOrderId).sort()).toEqual(['order_bad', 'order_stuck']);

    const all = await request(app).get('/api/transactions/admin/checkouts?all=1').set(auth(admin));
    expect(all.body.checkouts).toHaveLength(4);

    expect((await request(app).get('/api/transactions/admin/checkouts').set(auth(seller))).status).toBe(403);
  });
});

describe('seller earnings', () => {
  it('counts delivered lines, less refunds, and keeps the rest apart', async () => {
    const delivered = await order(PAYMENT_COD, 2); // 1200
    await setStatus(delivered, 'Delivered');
    const paidOnline = await order(PAYMENT_ONLINE, 1, { paymentId: 'pay_e' }); // 600
    await setStatus(paidOnline, 'Delivered');
    await order(PAYMENT_COD, 1); // 600, still processing
    const cancelled = await order(PAYMENT_COD, 1); // 600
    await setStatus(cancelled, 'Cancelled');

    await Return.create({
      order: paidOnline.order._id,
      user: buyer._id,
      seller: seller._id,
      product: product._id,
      itemName: 'Thing',
      quantity: 1,
      refundAmount: 600,
      reason: 'Broken',
      status: 'Refunded',
      resolvedAt: new Date(),
    });

    const res = await request(app).get('/api/seller-orders/earnings').set(auth(seller));
    expect(res.status).toBe(200);
    const { totals, months, recent, orders } = res.body.data;
    expect(totals).toMatchObject({
      earned: 1200, // 1200 + 600 delivered, less the 600 refunded
      onTheWay: 600,
      cancelled: 600,
      refunded: 600,
      cashOnDelivery: 1200,
      online: 600,
    });
    expect(orders).toBe(4);
    expect(months).toHaveLength(6);
    expect(months[5]).toMatchObject({ earned: 1200, refunded: 600 });
    expect(recent).toHaveLength(4);
    expect(recent.find((r) => r.order === cancelled.order._id.toString()).amount).toBe(0);
  });

  it('shows a seller only their own sales', async () => {
    await setStatus(await order(), 'Delivered');
    const otherSeller = await makeUser({ role: 'seller' });
    const res = await request(app).get('/api/seller-orders/earnings').set(auth(otherSeller));
    expect(res.body.data.totals.earned).toBe(0);
    expect(res.body.data.recent).toEqual([]);
    expect((await request(app).get('/api/seller-orders/earnings').set(auth(buyer))).status).toBe(403);
  });
});
