import { describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';
import User from '../models/User.js';
import Category from '../models/Category.js';
import Product, { WITH_DEMO_DRAFTS } from '../models/Product.js';
import Review from '../models/Review.js';
import Address from '../models/Address.js';
import Cart from '../models/Cart.js';
import Wishlist from '../models/Wishlist.js';
import Order from '../models/Order.js';
import SellerOrder from '../models/SellerOrder.js';
import Transaction from '../models/Transaction.js';
import Return from '../models/Return.js';
import Conversation from '../models/Conversation.js';
import DemoUpload from '../models/DemoUpload.js';
import SellerApplication from '../models/SellerApplication.js';
import cloudinary from '../config/cloudinary.js';
import sendEmail from '../utils/sendEmail.js';
import { razorpayInstance } from '../config/razorpay.js';
import { copyDemoImages } from '../demo/world.js';
import { DEMO_REFUSAL, MASK, maskForDemo } from '../demo/guard.js';
import {
  DEMO_ACCOUNTS,
  DEMO_PERSONAS,
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_REVIEWS,
  DEMO_ORDERS,
  DEMO_WISHLIST,
} from '../demo/catalog.js';
import { makeUser, makeProduct, makeAddress, auth, razorpaySignature } from './helpers.js';

const PEOPLE = Object.keys(DEMO_ACCOUNTS).length + Object.keys(DEMO_PERSONAS).length;

/** Starts a demo session and returns the response plus the header to send. */
const demo = async (role) => {
  const res = await request(app).post('/api/auth/demo').send({ role });
  expect(res.status).toBe(200);
  return { res, h: { Authorization: `Bearer ${res.body.token}` }, user: res.body.user };
};

const sample = (key) => Product.findOne({ demoKey: key });

const expectRefused = (res) => {
  expect(res.status).toBe(403);
  expect(res.body.code).toBe('DEMO_RESTRICTED');
  expect(res.body.message).toBe("That's switched off in the demo. Create a free account to try it.");
};

/** A real customer with an address who has bought a sample product. */
const realCustomerWithOrder = async () => {
  const customer = await makeUser({ name: 'Real Person', email: 'real.person@example.test' });
  const address = await Address.create({
    user: customer._id,
    fullName: 'Real Person',
    mobileNumber: '9812345678',
    pincode: '110017',
    city: 'Delhi',
    state: 'Delhi',
    country: 'India',
    locality: 'Malviya Nagar',
    flatOrBuilding: '221B Private House',
    landmark: 'Behind the bakery',
  });
  const product = await sample('stoneware-mug');
  const res = await request(app)
    .post('/api/orders')
    .set(auth(customer))
    .send({ orderItems: [{ product: product._id.toString(), quantity: 1 }], shippingAddress: address._id.toString() });
  expect(res.status).toBe(201);
  const sellerOrder = await SellerOrder.findOne({ order: res.body.order._id });
  return { customer, address, order: res.body.order, sellerOrder };
};

const PRIVATE_STRINGS = [
  'Real Person',
  'real.person@example.test',
  '9812345678',
  '221B Private House',
  'Malviya Nagar',
  'Behind the bakery',
  '110017',
];
const expectNothingPrivate = (res) => {
  const text = JSON.stringify(res.body);
  for (const secret of PRIVATE_STRINGS) expect(text).not.toContain(secret);
};

describe('demo login', () => {
  it('signs in like a normal login, flagged as a demo', async () => {
    const { res, h } = await demo('buyer');
    expect(res.body).toMatchObject({
      success: true,
      isDemo: true,
      user: { name: 'Demo Shopper', email: 'buyer@demo.invalid', role: 'user', isEmailVerified: true, isDemo: true },
    });
    expect(res.body.token).toEqual(expect.any(String));
    expect(res.headers['set-cookie'].join(';')).toMatch(/jwt=/);

    // The token works on a signed-in route.
    expect((await request(app).get('/api/addresses').set(h)).status).toBe(200);

    expect((await demo('seller')).user.role).toBe('seller');
    expect((await demo('admin')).user.role).toBe('admin');
  });

  it('only offers the three roles', async () => {
    for (const role of ['superadmin', 'asha', '', null, { $ne: 1 }]) {
      const res = await request(app).post('/api/auth/demo').send({ role });
      expect(res.status).toBe(400);
    }
    expect(await User.countDocuments()).toBe(0);
  });

  it('cannot be entered with a password, and its address cannot be registered or reset', async () => {
    await demo('buyer');
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'buyer@demo.invalid', password: 'secret-password' });
    expect(login.status).toBe(401);

    const signUp = await request(app)
      .post('/api/auth/register')
      .send({ name: 'Sneaky', email: 'someone@demo.invalid', password: 'secret-password' });
    expect(signUp.status).toBe(400);

    expectRefused(await request(app).post('/api/auth/forgot-password').send({ email: 'buyer@demo.invalid' }));
    expect(sendEmail).not.toHaveBeenCalled();
  });
});

describe('the sample store', () => {
  it('is created on the first demo login and not again', async () => {
    await demo('buyer');
    const count = async () => ({
      users: await User.countDocuments({ isDemo: true }),
      categories: await Category.countDocuments(),
      products: await Product.countDocuments(),
      reviews: await Review.countDocuments(),
      applications: await SellerApplication.countDocuments(),
      orders: await Order.countDocuments(),
      addresses: await Address.countDocuments(),
    });
    const first = await count();
    expect(first).toEqual({
      users: PEOPLE,
      categories: DEMO_CATEGORIES.length,
      products: DEMO_PRODUCTS.length,
      reviews: DEMO_REVIEWS.length,
      applications: 2,
      orders: DEMO_ORDERS.length,
      addresses: 4,
    });

    await demo('seller');
    await demo('admin');
    expect(await count()).toEqual(first);
  });

  it('has a category tree with pictures and products with real totals', async () => {
    await demo('buyer');

    const audio = await Category.findOne({ demoKey: 'audio' });
    const electronics = await Category.findOne({ demoKey: 'electronics' });
    expect(audio.parents.map(String)).toEqual([electronics._id.toString()]);
    expect(audio.ancestors.map(String)).toEqual([electronics._id.toString()]);
    for (const category of await Category.find()) {
      expect(category.image.imageUrl).toMatch(/^https:\/\/images\.unsplash\.com\/photo-/);
    }

    const seller = await User.findOne({ email: 'seller@demo.invalid' });
    for (const product of await Product.find()) {
      expect(product.seller.toString()).toBe(seller._id.toString());
      expect(product.images).toHaveLength(1);
      expect(product.categories).toHaveLength(1);
      expect(product.stock).toBeGreaterThan(0);
    }

    // Ratings come from the seeded reviews.
    const headphones = await sample('aurora-headphones');
    expect(headphones.numReviews).toBe(3);
    expect(headphones.ratingsAverage).toBe(4.7);

    // The storefront lists them, and a parent category finds its children's products.
    const list = await request(app).get('/api/product?limit=100');
    expect(list.body.pagination.total).toBe(DEMO_PRODUCTS.length);
    const inElectronics = await request(app).get(`/api/product?limit=100&category=${electronics._id}`);
    expect(inElectronics.body.pagination.total).toBe(
      DEMO_PRODUCTS.filter((p) => ['audio', 'computers', 'wearables'].includes(p.category)).length
    );
  });

  it('gives the shopper an address, a wishlist and orders in every state', async () => {
    const { h, user } = await demo('buyer');

    const addresses = await request(app).get('/api/addresses').set(h);
    expect(addresses.body.addresses).toHaveLength(1);
    expect(addresses.body.addresses[0].fullName).toBe('Demo Shopper');

    const wishlist = await request(app).get('/api/wishlist').set(h);
    expect(wishlist.body.products).toHaveLength(DEMO_WISHLIST.length);

    const orders = await Order.find({ user: user._id }).sort({ createdAt: -1 });
    expect(orders).toHaveLength(5);
    const states = orders.map((o) => o.orderItems.map((i) => i.orderStatus));
    expect(states.flat()).toEqual(expect.arrayContaining(['Processing', 'Shipped', 'Delivered', 'Cancelled']));

    // Totals are what a real checkout would have charged.
    for (const order of orders) {
      const items = order.orderItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
      expect(order.totalPrice).toBeCloseTo(items + order.shippingPrice, 2);
      expect(order.shippingPrice).toBe(items > 500 ? 0 : 50);
      expect(order.sellerOrders).toHaveLength(1);
      expect(order.createdAt.getTime()).toBeLessThan(Date.now() - 60 * 60 * 1000);
    }

    // Paid online orders have a payment on record; cash orders do not.
    const online = orders.filter((o) => o.paymentMethod === 'Online Payment');
    expect(online.length).toBeGreaterThan(0);
    for (const order of online) {
      expect(order.isPaid).toBe(true);
      expect(await Transaction.countDocuments({ order: order._id, status: 'success' })).toBe(1);
    }

    // One delivered item is inside the return window, one has a return open.
    const pending = await Return.findOne({ user: user._id });
    expect(pending.status).toBe('Pending');
    const mine = await request(app).get('/api/orders/myorders').set(h);
    expect(mine.status).toBe(200);
    expect(mine.body.orders).toHaveLength(5);
  });

  it('adds to the store without touching what was already there', async () => {
    const owner = await makeUser({ role: 'seller', name: 'Owner', email: 'owner@example.test' });
    const ownProduct = await makeProduct(owner, { name: 'Owner Product', stock: 7 });
    // The owner already has a category with a slug the demo wants.
    const ownCategory = await Category.create({ name: 'Gadgets and gizmos', slug: 'electronics' });

    await demo('buyer');
    await demo('admin');

    const after = await Category.findById(ownCategory._id);
    expect(after.name).toBe('Gadgets and gizmos');
    expect(after.image?.imageUrl).toBeUndefined();
    expect(after.demoKey).toBeUndefined();
    expect(await Category.countDocuments({ slug: 'electronics' })).toBe(1);
    // The demo's child categories hang off the owner's category.
    const audio = await Category.findOne({ demoKey: 'audio' });
    expect(audio.parents.map(String)).toEqual([ownCategory._id.toString()]);

    const product = await Product.findById(ownProduct._id);
    expect(product.name).toBe('Owner Product');
    expect(product.stock).toBe(7);
    expect((await User.findById(owner._id)).isDemo).toBe(false);
  });

  it('will not take over a regular account that has a demo address', async () => {
    await makeUser({ email: 'buyer@demo.invalid' });
    const res = await request(app).post('/api/auth/demo').send({ role: 'buyer' });
    expect(res.status).toBe(503);
    expect((await User.findOne({ email: 'buyer@demo.invalid' })).isDemo).toBe(false);
  });
});

describe('reset on every demo login', () => {
  it('puts the shopper, the catalogue and the stock back', async () => {
    const { h, user } = await demo('buyer');
    const headphones = await sample('aurora-headphones');
    const mug = await sample('stoneware-mug');
    const startingStock = headphones.stock;

    // A visitor shops: cart, wishlist, a new address, two orders, a cancellation.
    await request(app).post('/api/cart').set(h).send({ productId: headphones._id.toString(), quantity: 2 });
    await request(app).post('/api/wishlist').set(h).send({ productId: headphones._id.toString() });
    const added = await request(app).post('/api/addresses').set(h).send({
      fullName: 'Visitor', mobileNumber: '9000000009', pincode: '400001', city: 'Mumbai',
      state: 'Maharashtra', country: 'India', locality: 'Fort', flatOrBuilding: '9',
    });
    expect(added.status).toBe(201);
    const placed = await request(app).post('/api/orders').set(h).send({
      orderItems: [
        { product: headphones._id.toString(), quantity: 3 },
        { product: mug._id.toString(), quantity: 40 },
      ],
      shippingAddress: added.body.address._id,
    });
    expect(placed.status).toBe(201);
    expect((await Product.findById(headphones._id)).stock).toBe(startingStock - 3);
    expect((await sample('stoneware-mug')).stock).toBe(100);

    const second = await request(app).post('/api/orders').set(h).send({
      orderItems: [{ product: mug._id.toString(), quantity: 2 }],
      shippingAddress: added.body.address._id,
    });
    const cancelled = await request(app)
      .put(`/api/orders/${second.body.order._id}/cancel-item`)
      .set(h)
      .send({ productId: mug._id.toString(), reason: 'Changed my mind' });
    expect(cancelled.status).toBe(200);

    // Somebody with admin rights edits a sample product in the meantime.
    await Product.updateOne({ _id: headphones._id }, { $set: { basePrice: 1, name: 'Hacked', isActive: false } });

    // The next visitor arrives.
    const next = await demo('buyer');
    expect(next.user._id).toBe(user._id);

    expect(await Cart.countDocuments({ user: user._id })).toBe(0);
    expect((await Wishlist.findOne({ user: user._id })).products).toHaveLength(DEMO_WISHLIST.length);
    const addresses = await Address.find({ user: user._id });
    expect(addresses.map((a) => a.fullName)).toEqual(['Demo Shopper']);
    expect(await Order.countDocuments({ user: user._id })).toBe(5);
    expect(await Order.countDocuments()).toBe(DEMO_ORDERS.length);
    expect(await SellerOrder.countDocuments()).toBe(DEMO_ORDERS.length);

    const restored = await Product.findById(headphones._id);
    expect(restored).toMatchObject({ name: 'Aurora Wireless Over-Ear Headphones', basePrice: 4999, isActive: true });
    expect(restored.stock).toBe(startingStock);
    expect((await sample('stoneware-mug')).stock).toBe(140);
  });

  it('removes what the demo seller made, including its uploads, and demo chats', async () => {
    const seller = await demo('seller');
    const category = await Category.findOne({ demoKey: 'audio' });
    await DemoUpload.create({ publicId: 'ecommerce/products/demo-upload-1' });
    await DemoUpload.create({ publicId: 'ecommerce/products/orphan-upload' });
    const created = await request(app).post('/api/product').set(seller.h).send({
      name: 'Visitor Product', description: 'Made in a demo session', basePrice: 10, stock: 3,
      categories: [category._id.toString()],
      images: [{ imageUrl: 'https://res.cloudinary.com/vitest/x.jpg', publicId: 'ecommerce/products/demo-upload-1' }],
    });
    expect(created.status).toBe(201);

    const buyer = await demo('buyer');
    // (that login reset the store, so make the mess again)
    await DemoUpload.create({ publicId: 'ecommerce/products/orphan-upload' });
    const again = await request(app).post('/api/product').set(seller.h).send({
      name: 'Visitor Product', description: 'Made in a demo session', basePrice: 10, stock: 3,
      categories: [category._id.toString()],
    });
    expect(again.status).toBe(201);
    const chat = await request(app)
      .post('/api/chat/conversations')
      .set(buyer.h)
      .send({ recipientId: seller.user._id });
    expect(chat.status).toBe(200);
    await request(app).post('/api/chat/messages').set(buyer.h).send({ conversationId: chat.body.conversation._id, text: 'hello' });
    expect(await Conversation.countDocuments()).toBe(1);
    cloudinary.uploader.destroy.mockClear();

    await demo('admin');

    expect(await Product.countDocuments({ ...WITH_DEMO_DRAFTS })).toBe(DEMO_PRODUCTS.length);
    expect(await DemoUpload.countDocuments()).toBe(0);
    expect(cloudinary.uploader.destroy).toHaveBeenCalledWith('ecommerce/products/orphan-upload', expect.anything());
    expect(await Conversation.countDocuments()).toBe(0);
    expect(await mongoose.connection.db.collection('messages').countDocuments()).toBe(0);
  });

  it('keeps a real customer\'s order of a sample product', async () => {
    await demo('buyer');
    const { order } = await realCustomerWithOrder();
    await demo('seller');
    expect(await Order.countDocuments({ _id: order._id })).toBe(1);
    expect(await Order.countDocuments()).toBe(DEMO_ORDERS.length + 1);
  });

  // A visitor waits for the reset, and nearly all of that wait is trips to
  // the database. Written one document at a time it took 122 of them.
  it('does its work in a few batches, not one document at a time', async () => {
    await demo('buyer'); // the first login also creates the sample store

    const calls = [];
    mongoose.set('debug', (collection, method) => calls.push(`${collection}.${method}`));
    try {
      await demo('buyer');
    } finally {
      mongoose.set('debug', false);
    }

    expect(calls.length).toBeLessThanOrEqual(30);
    for (const collection of ['addresses', 'orders', 'sellerorders', 'transactions', 'sellertransactions', 'returns']) {
      expect(calls.filter((call) => call.startsWith(`${collection}.insert`))).toEqual([`${collection}.insertMany`]);
    }
  });
});

describe('what the demo shopper may do', () => {
  it('can check out with cash on delivery and with Razorpay', async () => {
    const { h, user } = await demo('buyer');
    const address = await Address.findOne({ user: user._id });
    const mug = await sample('stoneware-mug');
    const items = [{ product: mug._id.toString(), quantity: 1 }];

    const cod = await request(app).post('/api/orders').set(h).send({ orderItems: items, shippingAddress: address._id.toString() });
    expect(cod.status).toBe(201);

    razorpayInstance.orders.create.mockResolvedValueOnce({ id: 'order_demo', amount: 44088, currency: 'INR' });
    const started = await request(app).post('/api/transactions/initiate').set(h).send({ orderItems: items });
    expect(started.status).toBe(200);
    // 349 + 12% tax + 50 shipping = 440.88
    expect(razorpayInstance.orders.create.mock.calls[0][0].amount).toBe(44088);
    // The demo's response filter leaves the key for the payment window alone.
    expect(started.body.keyId).toBe(process.env.RAZORPAY_KEY_ID);

    // No confirmation is mailed to a demo address... (the mailer itself drops
    // it; see email.test.js) and nothing else is sent either.
    const recipients = sendEmail.mock.calls.map((c) => c[0]);
    expect(recipients.every((to) => to.endsWith('@demo.invalid'))).toBe(true);
  });

  it('can only order the sample catalogue, so a real seller never sees a demo order', async () => {
    const realSeller = await makeUser({ role: 'seller' });
    const realProduct = await makeProduct(realSeller, { stock: 9 });
    const { h, user } = await demo('buyer');
    const address = await Address.findOne({ user: user._id });
    const mug = await sample('stoneware-mug');
    const items = [
      { product: mug._id.toString(), quantity: 1 },
      { product: realProduct._id.toString(), quantity: 9 },
    ];

    const cod = await request(app).post('/api/orders').set(h).send({ orderItems: items, shippingAddress: address._id.toString() });
    expect(cod.status).toBe(403);
    expect(cod.body.code).toBe('DEMO_RESTRICTED');
    expect(cod.body.message).toMatch(/only order the sample products/);

    const online = await request(app).post('/api/transactions/initiate').set(h).send({ orderItems: items });
    expect(online.status).toBe(403);
    expect(razorpayInstance.orders.create).not.toHaveBeenCalled();

    // Even a payment that somehow exists is refused and refunded.
    razorpayInstance.orders.fetch.mockResolvedValueOnce({ id: 'order_x', amount: 1, notes: { userId: user._id } });
    const verified = await request(app).post('/api/transactions/verify-and-create').set(h).send({
      razorpayOrderId: 'order_x',
      razorpayPaymentId: 'pay_x',
      razorpaySignature: razorpaySignature('order_x', 'pay_x'),
      orderData: { orderItems: items, shippingAddress: address._id.toString() },
    });
    expect(verified.status).toBe(403);
    expect(razorpayInstance.payments.refund).toHaveBeenCalledWith('pay_x', expect.anything());

    expect((await Product.findById(realProduct._id)).stock).toBe(9);
    expect(await SellerOrder.countDocuments({ seller: realSeller._id })).toBe(0);
    expect(await Order.countDocuments({ user: user._id })).toBe(5);
  });

  it('cannot pay through Razorpay once the store uses live keys', async () => {
    const { h } = await demo('buyer');
    const mug = await sample('stoneware-mug');
    const before = process.env.RAZORPAY_KEY_ID;
    process.env.RAZORPAY_KEY_ID = 'rzp_live_something';
    try {
      expectRefused(
        await request(app).post('/api/transactions/initiate').set(h).send({ orderItems: [{ product: mug._id.toString(), quantity: 1 }] })
      );
      expect(razorpayInstance.orders.create).not.toHaveBeenCalled();
    } finally {
      process.env.RAZORPAY_KEY_ID = before;
    }
  });

  it('cannot hand one of its addresses to another account', async () => {
    const victim = await makeUser();
    const { h, user } = await demo('buyer');
    const address = await Address.findOne({ user: user._id });

    const res = await request(app)
      .put(`/api/addresses/${address._id}`)
      .set(h)
      .send({ user: victim._id.toString(), city: 'Elsewhere', isDefault: true });
    expect(res.status).toBe(200);

    const after = await Address.findById(address._id);
    expect(after.user.toString()).toBe(user._id);
    expect(after.city).toBe('Elsewhere');
    expect(await Address.countDocuments({ user: victim._id })).toBe(0);
  });

  it('can cancel and return its own orders, with a simulated refund for sample payments', async () => {
    const { h, user } = await demo('buyer');
    const orders = await Order.find({ user: user._id });

    const shipped = orders.find((o) => o.orderItems[0].orderStatus === 'Shipped');
    const cancel = await request(app)
      .put(`/api/orders/${shipped._id}/cancel-item`)
      .set(h)
      .send({ productId: shipped.orderItems[0].product.toString(), reason: 'Found it cheaper' });
    expect(cancel.status).toBe(200);
    expect(cancel.body.refund.refunded).toBe(true);
    // The sample payment never went through Razorpay, so Razorpay is not asked.
    expect(razorpayInstance.payments.refund).not.toHaveBeenCalled();

    const delivered = orders.find(
      (o) => o.orderItems.every((i) => i.orderStatus === 'Delivered') && o.orderItems.length === 2 &&
        o.orderItems.some((i) => i.name.includes('Bottle'))
    );
    const back = await request(app).post('/api/returns').set(h).send({
      orderId: delivered._id.toString(),
      productId: delivered.orderItems[0].product.toString(),
      reason: 'Not what I expected',
    });
    expect(back.status).toBe(201);
  });

  it('cannot change the account or post public text', async () => {
    const { h, user } = await demo('buyer');
    const mug = await sample('stoneware-mug');

    expectRefused(await request(app).put('/api/user/profile').set(h).send({ name: 'Mine now', email: 'me@example.test' }));
    expectRefused(
      await request(app).put('/api/user/profile/update-password').set(h).send({ currentPassword: 'a', newPassword: 'bbbbbbbb' })
    );
    expectRefused(await request(app).delete('/api/user/profile').set(h));
    expectRefused(await request(app).post(`/api/reviews/${mug._id}`).set(h).send({ rating: 1, comment: 'spam' }));
    expectRefused(await request(app).post('/api/upload/single').set(h).set('x-upload-folder', 'User'));
    expectRefused(
      await request(app).post('/api/seller-applications').set(h).send({
        businessName: 'x', businessType: 'individual', businessAddress: 'x', phone: '1', description: 'x',
      })
    );

    const after = await User.findById(user._id);
    expect(after).toMatchObject({ name: 'Demo Shopper', email: 'buyer@demo.invalid', isActive: true });
    expect(await Review.countDocuments({ user: user._id })).toBe(0);
    expect(await SellerApplication.countDocuments({ user: user._id })).toBe(0);
  });

  it('cannot reach seller or admin routes', async () => {
    const { h } = await demo('buyer');
    expect((await request(app).get('/api/admin/users').set(h)).status).toBe(403);
    expect((await request(app).get('/api/seller-orders').set(h)).status).toBe(403);
  });
});

describe('what the demo seller may do', () => {
  const draftBody = (category) => ({
    name: 'My Draft Lamp', description: 'A product made in the demo', basePrice: 500, stock: 4,
    categories: [category._id.toString()],
  });

  it('sees the sample catalogue and its orders', async () => {
    const { h } = await demo('seller');
    const products = await request(app).get('/api/product/seller?limit=100').set(h);
    expect(products.body.pagination.total).toBe(DEMO_PRODUCTS.length);
    const orders = await request(app).get('/api/seller-orders').set(h);
    expect(orders.status).toBe(200);
    expect(orders.body.orders.length).toBeGreaterThan(0);
    expect((await request(app).get('/api/seller-orders/dashboard').set(h)).status).toBe(200);
    expect((await request(app).get('/api/returns/seller').set(h)).body.returns.length).toBe(2);
    expect((await request(app).get('/api/product/low-stock').set(h)).body.products.length).toBe(2);
  });

  it('cannot change the sample catalogue, bulk-upload or change its account', async () => {
    const { h, user } = await demo('seller');
    const mug = await sample('stoneware-mug');

    expectRefused(await request(app).put(`/api/product/${mug._id}`).set(h).send({ name: 'Free mug', basePrice: 0 }));
    expectRefused(await request(app).delete(`/api/product/${mug._id}`).set(h));
    expectRefused(await request(app).patch(`/api/product/toggle/${mug._id}`).set(h));
    expectRefused(await request(app).post('/api/product/bulk-upload').set(h));
    expectRefused(await request(app).put('/api/user/profile').set(h).send({ name: 'x' }));
    expectRefused(
      await request(app).put('/api/user/profile/update-password').set(h).send({ currentPassword: 'a', newPassword: 'bbbbbbbb' })
    );
    expectRefused(await request(app).post('/api/upload/single').set(h).set('x-upload-folder', 'User'));
    expectRefused(await request(app).post('/api/upload/single').set(h).set('x-upload-folder', 'others'));
    expectRefused(await request(app).post('/api/cart').set(h).send({ productId: mug._id.toString() }));

    const stock = await request(app).put('/api/product/bulk-stock').set(h).send({ updates: [{ productId: mug._id.toString(), stock: 0 }] });
    expect(stock.body.results[0].success).toBe(false);

    const after = await sample('stoneware-mug');
    expect(after).toMatchObject({ name: 'Stoneware Coffee Mug', basePrice: 349, stock: 140, isActive: true });
    expect((await User.findById(user._id)).name).toBe('Demo Seller');
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
  });

  it('can create products, which stay hidden drafts it can edit and delete', async () => {
    const { h } = await demo('seller');
    const category = await Category.findOne({ demoKey: 'decor' });

    const created = await request(app).post('/api/product').set(h).send({ ...draftBody(category), isDemoDraft: false });
    expect(created.status).toBe(201);
    expect(created.body.product.isDemoDraft).toBe(true);
    const id = created.body.product._id;

    const mine = await request(app).get('/api/product/seller?limit=100').set(h);
    expect(mine.body.pagination.total).toBe(DEMO_PRODUCTS.length + 1);

    const edited = await request(app).put(`/api/product/${id}`).set(h).send({ name: 'My Better Lamp', isDemoDraft: false });
    expect(edited.status).toBe(200);
    const toggled = await request(app).patch(`/api/product/toggle/${id}`).set(h);
    expect(toggled.status).toBe(200);
    const stocked = await request(app).put('/api/product/bulk-stock').set(h).send({ updates: [{ productId: id, stock: 9 }] });
    expect(stocked.body.results[0]).toMatchObject({ success: true, newStock: 9 });

    const saved = await Product.findOne({ _id: id, ...WITH_DEMO_DRAFTS });
    expect(saved).toMatchObject({ name: 'My Better Lamp', isDemoDraft: true, stock: 9 });

    const removed = await request(app).delete(`/api/product/${id}`).set(h);
    expect(removed.status).toBe(200);
    expect(await Product.countDocuments({ ...WITH_DEMO_DRAFTS })).toBe(DEMO_PRODUCTS.length);
  });

  it('can keep only a handful of drafts at a time', async () => {
    const { h } = await demo('seller');
    const category = await Category.findOne({ demoKey: 'decor' });
    for (let i = 0; i < 10; i++) {
      expect((await request(app).post('/api/product').set(h).send(draftBody(category))).status).toBe(201);
    }
    expect((await request(app).post('/api/product').set(h).send(draftBody(category))).status).toBe(400);
  });

  it('only deletes images a demo session uploaded', async () => {
    const { h } = await demo('seller');
    const category = await Category.findOne({ demoKey: 'decor' });
    await DemoUpload.create({ publicId: 'ecommerce/products/uploaded-in-demo' });
    const created = await request(app).post('/api/product').set(h).send({
      ...draftBody(category),
      images: [
        { imageUrl: 'https://res.cloudinary.com/vitest/a.jpg', publicId: 'ecommerce/products/uploaded-in-demo' },
        { imageUrl: 'https://res.cloudinary.com/vitest/b.jpg', publicId: 'ecommerce/others/somebody-elses-file' },
      ],
    });
    await request(app).delete(`/api/product/${created.body.product._id}`).set(h);
    const destroyed = cloudinary.uploader.destroy.mock.calls.map((c) => c[0]);
    expect(destroyed).toEqual(['ecommerce/products/uploaded-in-demo']);
  });

  it('can work through sample orders and returns but not a real customer\'s', async () => {
    const { h } = await demo('seller');
    const { sellerOrder, customer, order } = await realCustomerWithOrder();
    const productId = sellerOrder.items[0].product.toString();

    // A real customer's order: look, do not touch.
    expectRefused(
      await request(app).put(`/api/seller-orders/${sellerOrder._id}/item-status`).set(h).send({ productId, status: 'Delivered' })
    );
    expectRefused(
      await request(app).put(`/api/seller-orders/${sellerOrder._id}/cancel-item`).set(h).send({ productId, reason: 'no' })
    );
    const realReturn = await Return.create({
      order: order._id, user: customer._id, seller: sellerOrder.seller, product: productId,
      itemName: 'Mug', quantity: 1, refundAmount: 1, reason: 'x',
    });
    expectRefused(await request(app).put(`/api/returns/${realReturn._id}/approve`).set(h).send({}));
    expectRefused(await request(app).put(`/api/returns/${realReturn._id}/reject`).set(h).send({ sellerNote: 'no' }));
    expect((await SellerOrder.findById(sellerOrder._id)).items[0].orderStatus).toBe('Processing');
    expect((await Return.findById(realReturn._id)).status).toBe('Pending');
    expect(sendEmail.mock.calls.filter((c) => c[0] === customer.email && /shipped|delivered|cancel/i.test(c[1]))).toHaveLength(0);

    // A sample order: ship it.
    const buyer = await User.findOne({ email: 'buyer@demo.invalid' });
    const sampleOrder = await SellerOrder.findOne({ user: buyer._id, 'items.orderStatus': 'Processing' });
    const shipped = await request(app)
      .put(`/api/seller-orders/${sampleOrder._id}/item-status`)
      .set(h)
      .send({ productId: sampleOrder.items[0].product.toString(), status: 'Shipped' });
    expect(shipped.status).toBe(200);

    // A sample return: approve it. The refund is simulated.
    const pending = await Return.findOne({ user: buyer._id, status: 'Pending' });
    const approved = await request(app).put(`/api/returns/${pending._id}/approve`).set(h).send({ sellerNote: 'ok' });
    expect(approved.status).toBe(200);
    expect(approved.body.returnRequest.status).toBe('Refunded');
    expect(razorpayInstance.payments.refund).not.toHaveBeenCalled();
  });
});

describe('what the demo admin may do', () => {
  it('can open every admin page', async () => {
    const { h } = await demo('admin');
    for (const url of [
      '/api/admin/users',
      '/api/admin/dashboard',
      '/api/product/admin',
      '/api/orders',
      '/api/transactions/admin',
      '/api/returns/admin',
      '/api/seller-applications/admin',
      '/api/category/all',
      '/api/product/low-stock',
    ]) {
      expect((await request(app).get(url).set(h)).status, url).toBe(200);
    }
  });

  it('cannot change anything', async () => {
    const { h } = await demo('admin');
    const victim = await makeUser();
    const category = await Category.findOne({ demoKey: 'audio' });
    const mug = await sample('stoneware-mug');
    const order = await Order.findOne();
    const transaction = await Transaction.findOne();
    const application = await SellerApplication.findOne({ status: 'Pending' });
    const review = await Review.findOne();
    const id = (doc) => doc._id.toString();

    const writes = [
      ['put', `/api/admin/users/${id(victim)}`, { role: 'admin', name: 'x' }],
      ['delete', `/api/admin/users/${id(victim)}`],
      ['patch', `/api/admin/users/${id(victim)}/toggle`],
      ['post', '/api/category', { name: 'Junk' }],
      ['put', `/api/category/${id(category)}`, { name: 'Renamed' }],
      ['patch', `/api/category/${id(category)}/toggle`],
      ['delete', `/api/category/${id(category)}`],
      ['put', `/api/product/${id(mug)}`, { basePrice: 1 }],
      ['patch', `/api/product/toggle/${id(mug)}`],
      ['delete', `/api/product/${id(mug)}`],
      ['put', '/api/product/bulk-stock', { updates: [{ productId: id(mug), stock: 0 }] }],
      ['delete', `/api/orders/${id(order)}`],
      ['put', `/api/transactions/${id(transaction)}/status`, { status: 'failed' }],
      ['delete', `/api/transactions/${id(transaction)}`],
      ['put', `/api/seller-applications/admin/${id(application)}`, { status: 'Approved' }],
      ['delete', `/api/reviews/${id(review)}`],
      ['delete', '/api/upload/ecommerce/products/some-image'],
      ['post', '/api/upload/single'],
      ['put', '/api/user/profile', { name: 'x' }],
      ['put', '/api/user/profile/update-password', { currentPassword: 'a', newPassword: 'bbbbbbbb' }],
      ['delete', '/api/user/profile'],
      ['post', '/api/cart', { productId: id(mug) }],
      ['post', '/api/chat/messages', { conversationId: id(mug), text: 'x' }],
    ];
    for (const [method, url, body] of writes) {
      const res = await request(app)[method](url).set(h).send(body);
      expect(res.status, `${method} ${url}`).toBe(403);
      expect(res.body.code, `${method} ${url}`).toBe('DEMO_RESTRICTED');
    }

    expect((await User.findById(victim._id)).role).toBe('user');
    expect(await Category.countDocuments()).toBe(DEMO_CATEGORIES.length);
    expect((await Category.findById(category._id)).name).toBe('Audio');
    expect((await sample('stoneware-mug')).basePrice).toBe(349);
    expect(await Order.countDocuments({ _id: order._id })).toBe(1);
    expect((await Transaction.findById(transaction._id)).status).toBe('success');
    expect((await SellerApplication.findById(application._id)).status).toBe('Pending');
    expect(await Review.countDocuments({ _id: review._id })).toBe(1);
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();
  });

  it('is refused on any write route that is not explicitly allowed', async () => {
    // A route that does not exist yet is closed too: demo accounts are
    // deny-by-default for everything that is not a read.
    for (const role of ['buyer', 'seller', 'admin']) {
      const { h } = await demo(role);
      // /api/transactions runs the sign-in check for everything under it.
      expectRefused(await request(app).post('/api/transactions/some-future-route').set(h).send({}));
    }
  });
});

describe('demo drafts stay hidden', () => {
  it('from every listing, search, product page, cart and order', async () => {
    const seller = await demo('seller');
    const category = await Category.findOne({ demoKey: 'decor' });
    const lamp = await sample('desk-lamp');
    const created = await request(app).post('/api/product').set(seller.h).send({
      name: 'Zzyzx Secret Draft', description: 'hidden', basePrice: 500, stock: 4,
      categories: [category._id.toString()],
    });
    const id = created.body.product._id;

    const everything = await request(app).get('/api/product?limit=200');
    expect(everything.body.pagination.total).toBe(DEMO_PRODUCTS.length);
    expect(JSON.stringify(everything.body)).not.toContain('Zzyzx');
    expect((await request(app).get('/api/product?search=Zzyzx')).body.products).toHaveLength(0);
    expect((await request(app).get(`/api/product/${id}`)).status).toBe(404);
    expect((await request(app).get(`/api/product/${id}/related`)).status).toBe(404);
    expect(JSON.stringify((await request(app).get(`/api/product/category/${category._id}`)).body)).not.toContain('Zzyzx');
    expect(JSON.stringify((await request(app).get(`/api/product/${lamp._id}/related`)).body)).not.toContain('Zzyzx');
    expect((await request(app).get('/api/product/count')).body.count).toBe(DEMO_PRODUCTS.length);
    expect((await request(app).get(`/api/reviews/product/${id}`)).body.reviews).toHaveLength(0);

    // A real admin and a real seller do not see it either.
    const admin = await makeUser({ role: 'admin' });
    const adminList = await request(app).get('/api/product/admin?limit=200').set(auth(admin));
    expect(JSON.stringify(adminList.body)).not.toContain('Zzyzx');
    const dashboard = await request(app).get('/api/admin/dashboard').set(auth(admin));
    expect(dashboard.body.data.all.products).toBe(DEMO_PRODUCTS.length);
    expect((await request(app).put(`/api/product/${id}`).set(auth(admin)).send({ name: 'x' })).status).toBe(404);

    // The demo admin does not see it.
    const demoAdmin = await demo('admin');
    // (that login wiped the draft; make another to check against)
    const again = await request(app).post('/api/product').set(seller.h).send({
      name: 'Zzyzx Secret Draft', description: 'hidden', basePrice: 500, stock: 4,
      categories: [category._id.toString()],
    });
    const draftId = again.body.product._id;
    expect(JSON.stringify((await request(app).get('/api/product/admin?limit=200').set(demoAdmin.h)).body)).not.toContain('Zzyzx');

    // A shopper cannot put it in a cart, a wishlist, a review or an order.
    const buyer = await makeUser();
    const address = await makeAddress(buyer);
    const h = auth(buyer);
    await request(app).post('/api/cart').set(h).send({ productId: draftId });
    expect((await request(app).get('/api/cart').set(h)).body.items).toHaveLength(0);
    const synced = await request(app).put('/api/cart/sync').set(h).send({ items: [{ product: draftId, quantity: 1 }] });
    expect(synced.body.items).toHaveLength(0);
    await request(app).post('/api/wishlist').set(h).send({ productId: draftId });
    expect((await request(app).get('/api/wishlist').set(h)).body.products).toHaveLength(0);
    expect((await request(app).post(`/api/reviews/${draftId}`).set(h).send({ rating: 5 })).status).toBe(404);
    const order = await request(app)
      .post('/api/orders')
      .set(h)
      .send({ orderItems: [{ product: draftId, quantity: 1 }], shippingAddress: address._id.toString() });
    expect(order.status).toBe(404);
    const pay = await request(app).post('/api/transactions/initiate').set(h).send({ orderItems: [{ product: draftId, quantity: 1 }] });
    expect(pay.status).toBe(404);

    // Its maker still does.
    const mine = await request(app).get('/api/product/seller?search=Zzyzx').set(seller.h);
    expect(mine.body.products).toHaveLength(1);
  });
});

describe('personal details of real customers', () => {
  it('are hidden from the demo admin in users, orders and payments', async () => {
    await demo('buyer');
    const { customer, order } = await realCustomerWithOrder();
    await User.updateOne(
      { _id: customer._id },
      { $set: { otp: 'a'.repeat(64), otpExpires: new Date(Date.now() + 60000), emailVerificationToken: 'tok-secret' } }
    );
    await Transaction.create({
      user: customer._id, order: order._id, paymentId: 'pay_real_1', paymentMethod: 'Razorpay',
      status: 'success', amount: 100, email: 'real.person@example.test',
    });
    const { h } = await demo('admin');
    const realId = customer._id.toString();

    const users = await request(app).get('/api/admin/users?limit=100').set(h);
    expectNothingPrivate(users);
    // Not even the account's id is shown: public pages print ids next to
    // names (reviews), so a real id here would give the name back.
    expect(JSON.stringify(users.body)).not.toContain(realId);
    const hidden = users.body.users.filter((u) => u.name === MASK.name);
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toMatchObject({ email: MASK.email, role: 'user' });
    expect(hidden[0]._id).toMatch(/^[a-f0-9]{24}$/);
    for (const field of ['otp', 'otpExpires', 'emailVerificationToken', 'password']) {
      expect(JSON.stringify(users.body)).not.toContain(`"${field}"`);
    }
    // Sample people are shown as they are.
    expect(users.body.users.map((u) => u.name)).toEqual(expect.arrayContaining(['Demo Shopper', 'Asha K.']));

    expectNothingPrivate(await request(app).get(`/api/admin/user/${customer._id}`).set(h));

    // Searching must not confirm that an address or a name exists.
    for (const keyword of ['real.person@example.test', 'Real', 'example.test']) {
      const found = await request(app).get(`/api/admin/users?keyword=${encodeURIComponent(keyword)}`).set(h);
      expect(found.body.users).toHaveLength(0);
    }
    expect((await request(app).get('/api/admin/users?keyword=Asha').set(h)).body.users).toHaveLength(1);

    const orders = await request(app).get('/api/orders').set(h);
    expectNothingPrivate(orders);
    expect(JSON.stringify(orders.body)).not.toContain(realId);
    const realOrder = orders.body.orders.find((o) => o._id === order._id);
    expect(realOrder.user).toMatchObject({ name: MASK.name, email: MASK.email });
    // The same person gets the same stand-in id everywhere.
    expect(realOrder.user._id).toBe(hidden[0]._id);
    expect(realOrder.shippingAddress).toMatchObject({ fullName: MASK.name, mobileNumber: MASK.digits, city: 'Delhi' });
    // A sample order next to it is not masked.
    const sampleOrder = orders.body.orders.find((o) => o.user.email === 'buyer@demo.invalid' || o.user.email?.endsWith('@demo.invalid'));
    expect(sampleOrder.shippingAddress.mobileNumber).toMatch(/^90000000/);

    expectNothingPrivate(await request(app).get(`/api/orders/${order._id}`).set(h));
    const payments = await request(app).get('/api/transactions/admin').set(h);
    expectNothingPrivate(payments);
    expect(JSON.stringify(payments.body)).not.toContain(realId);
    expect(JSON.stringify(payments.body)).not.toContain('pay_real_1');
    expectNothingPrivate(await request(app).get(`/api/transactions/user/${customer._id}`).set(h));
    expectNothingPrivate(await request(app).get('/api/returns/admin').set(h));
    expect(JSON.stringify((await request(app).get(`/api/orders/${order._id}`).set(h)).body)).not.toContain(realId);

    // A PDF cannot be filtered, so the invoice of a real order is refused.
    expectRefused(await request(app).get(`/api/orders/${order._id}/invoice`).set(h));
    const sampleInvoice = await request(app).get(`/api/orders/${sampleOrder._id}/invoice`).set(h);
    expect(sampleInvoice.status).toBe(200);
    expect(sampleInvoice.headers['content-type']).toBe('application/pdf');
  });

  it('are hidden from the demo seller in orders and returns', async () => {
    await demo('buyer');
    const { customer, order, sellerOrder } = await realCustomerWithOrder();
    await Return.create({
      order: order._id, user: customer._id, seller: sellerOrder.seller, product: sellerOrder.items[0].product,
      itemName: 'Mug', quantity: 1, refundAmount: 1, reason: 'x',
    });
    // (the seller's own session must come after the order, without a reset in between)
    const sellerUser = await User.findOne({ email: 'seller@demo.invalid' });
    const h = auth(sellerUser);

    const list = await request(app).get('/api/seller-orders').set(h);
    expect(list.status).toBe(200);
    expectNothingPrivate(list);
    expect(JSON.stringify(list.body)).not.toContain(customer._id.toString());
    const listed = list.body.orders.find((o) => o._id === sellerOrder._id.toString());
    expect(listed.order.user).toMatchObject({ name: MASK.name, email: MASK.email });
    expect(listed.order.shippingAddress).toMatchObject({ fullName: MASK.name, flatOrBuilding: MASK.text });
    expect(listed.seller.email).toBe('seller@demo.invalid');

    const one = await request(app).get(`/api/seller-orders/${sellerOrder._id}`).set(h);
    expect(one.status).toBe(200);
    expectNothingPrivate(one);

    const returns = await request(app).get('/api/returns/seller').set(h);
    expectNothingPrivate(returns);
    expect(returns.body.returns.some((r) => r.user.name === MASK.name)).toBe(true);
  });

  it('are still shown to the people they belong to and to real staff', async () => {
    await demo('buyer');
    const { customer, order } = await realCustomerWithOrder();
    const admin = await makeUser({ role: 'admin' });

    const own = await request(app).get(`/api/orders/${order._id}`).set(auth(customer));
    expect(own.body.order.shippingAddress.fullName).toBe('Real Person');
    const staff = await request(app).get('/api/orders').set(auth(admin));
    expect(JSON.stringify(staff.body)).toContain('real.person@example.test');
    // ...but nobody is sent password-reset codes or verification tokens.
    const users = await request(app).get('/api/admin/users?limit=100').set(auth(admin));
    expect(JSON.stringify(users.body)).not.toMatch(/"otp"|"emailVerificationToken"|"password"/);
  });

  it('are masked when the owner of an address cannot be told', () => {
    const ids = new Set(['d1']);
    const masked = maskForDemo(
      {
        loose: { fullName: 'Somebody', mobileNumber: '9812345678', locality: 'Here', city: 'Delhi' },
        mine: { user: 'd1', fullName: 'Demo Shopper', mobileNumber: '9000000000' },
        review: { user: { _id: 'r1', name: 'Real Reviewer', avatar: { imageUrl: 'x' } }, comment: 'fine' },
        application: { user: 'r1', businessName: 'Real Biz', businessAddress: '1 Real Road', phone: '98', description: 'd' },
        product: { name: 'Stoneware Coffee Mug', seller: 'aaaaaaaaaaaaaaaaaaaaaaaa' },
        order: { user: 'bbbbbbbbbbbbbbbbbbbbbbbb', readBy: ['d1', 'cccccccccccccccccccccccc'] },
      },
      ids
    );
    // Bare ids of real people are replaced as well; demo ids are kept.
    expect(masked.product.seller).not.toBe('aaaaaaaaaaaaaaaaaaaaaaaa');
    expect(masked.order.user).not.toBe('bbbbbbbbbbbbbbbbbbbbbbbb');
    expect(masked.order.readBy[0]).toBe('d1');
    expect(masked.order.readBy[1]).not.toBe('cccccccccccccccccccccccc');
    expect(masked.loose).toMatchObject({ fullName: MASK.name, mobileNumber: MASK.digits, locality: MASK.text, city: 'Delhi' });
    expect(masked.mine).toMatchObject({ fullName: 'Demo Shopper', mobileNumber: '9000000000' });
    expect(masked.review.user).toEqual({ _id: expect.stringMatching(/^[a-f0-9]{24}$/), name: MASK.name });
    expect(masked.application).toMatchObject({ businessName: MASK.text, businessAddress: MASK.text, phone: MASK.digits });
    expect(masked.product.name).toBe('Stoneware Coffee Mug');
  });
});

describe('demo chat', () => {
  it('stays between demo accounts and never notifies anyone', async () => {
    const buyer = await demo('buyer');
    const seller = await User.findOne({ email: 'seller@demo.invalid' });
    const realSeller = await makeUser({ role: 'seller' });
    const realBuyer = await makeUser();
    const emitted = [];
    app.set('io', { to: () => ({ emit: (...args) => emitted.push(args) }) });

    try {
      expectRefused(
        await request(app).post('/api/chat/conversations').set(buyer.h).send({ recipientId: realSeller._id.toString() })
      );
      const refused = await request(app)
        .post('/api/chat/conversations')
        .set(auth(realBuyer))
        .send({ recipientId: seller._id.toString() });
      expect(refused.status).toBe(403);
      expect(await Conversation.countDocuments()).toBe(0);

      const chat = await request(app)
        .post('/api/chat/conversations')
        .set(buyer.h)
        .send({ recipientId: seller._id.toString() });
      expect(chat.status).toBe(200);
      const sent = await request(app)
        .post('/api/chat/messages')
        .set(buyer.h)
        .send({ conversationId: chat.body.conversation._id, text: 'Is this in stock?' });
      expect(sent.status).toBe(201);
      expect(emitted).toHaveLength(0);

      // Real accounts still notify each other.
      const real = await request(app)
        .post('/api/chat/conversations')
        .set(auth(realBuyer))
        .send({ recipientId: realSeller._id.toString() });
      await request(app)
        .post('/api/chat/messages')
        .set(auth(realBuyer))
        .send({ conversationId: real.body.conversation._id, text: 'hello' });
      expect(emitted).toHaveLength(1);
    } finally {
      app.set('io', undefined);
    }
  });
});

describe('sample photos', () => {
  const configured = { cloud_name: 'vitest', api_key: 'key', api_secret: 'secret' };

  it('are served by the photo host when Cloudinary is not set up', async () => {
    await demo('buyer');
    expect(await copyDemoImages()).toBe(0);
    expect(cloudinary.uploader.upload).not.toHaveBeenCalled();
  });

  it('are copied to Cloudinary when it is, keeping the original where a copy fails', async () => {
    await demo('buyer');
    cloudinary.config.mockReturnValue(configured);
    cloudinary.uploader.upload.mockImplementation(async (url, options) => {
      if (options.public_id.endsWith('/gel-pen')) throw new Error('upload refused');
      return {
        secure_url: `https://res.cloudinary.com/vitest/image/upload/v1/${options.public_id}.jpg`,
        public_id: options.public_id,
      };
    });

    try {
      const total = DEMO_PRODUCTS.length + DEMO_CATEGORIES.length;
      expect(await copyDemoImages()).toBe(total - 1);

      const [url, options] = cloudinary.uploader.upload.mock.calls[0];
      expect(url).toMatch(/^https:\/\/images\.unsplash\.com\/photo-/);
      expect(options).toMatchObject({ overwrite: false, resource_type: 'image' });
      expect(options.public_id).toMatch(/^ecommerce\/demo\/products\//);

      const mug = await sample('stoneware-mug');
      expect(mug.images[0]).toMatchObject({
        imageUrl: 'https://res.cloudinary.com/vitest/image/upload/v1/ecommerce/demo/products/stoneware-mug.jpg',
        publicId: 'ecommerce/demo/products/stoneware-mug',
      });
      expect((await Category.findOne({ demoKey: 'audio' })).image.publicId).toBe('ecommerce/demo/categories/audio');
      // The one that failed still has a working picture.
      expect((await sample('gel-pen')).images[0].imageUrl).toMatch(/^https:\/\/images\.unsplash\.com\//);

      // A second run only retries what is still missing, and a reset keeps the copies.
      cloudinary.uploader.upload.mockClear();
      expect(await copyDemoImages()).toBe(0);
      expect(cloudinary.uploader.upload).toHaveBeenCalledTimes(1);
      cloudinary.config.mockReset();
      await demo('seller');
      expect((await sample('stoneware-mug')).images[0].publicId).toBe('ecommerce/demo/products/stoneware-mug');
    } finally {
      cloudinary.config.mockReset();
      cloudinary.uploader.upload.mockReset();
    }
  });
});

describe('the refusal', () => {
  it('reads the same everywhere', () => {
    expect(DEMO_REFUSAL).toEqual({
      success: false,
      code: 'DEMO_RESTRICTED',
      message: "That's switched off in the demo. Create a free account to try it.",
    });
  });
});
