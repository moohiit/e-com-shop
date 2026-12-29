import { describe, it, expect } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import Order from '../models/Order.js';
import Review from '../models/Review.js';
import User from '../models/User.js';
import {
  orderCancelledEmail,
  orderConfirmationEmail,
  sellerApplicationStatusEmail,
} from '../utils/emailTemplates.js';
import { makeUser, makeProduct, makeAddress, auth } from './helpers.js';

/** An order for one product, delivered or not. */
const orderFor = async (buyer, product, { delivered }) =>
  Order.create({
    user: buyer._id,
    orderItems: [
      {
        product: product._id,
        name: product.name,
        quantity: 1,
        price: 100,
        basePrice: 100,
        seller: product.seller,
        orderStatus: delivered ? 'Delivered' : 'Shipped',
        isDelivered: delivered,
      },
    ],
    shippingAddress: (await makeAddress(buyer))._id,
    paymentMethod: 'Cash on Delivery',
    itemsPrice: 100,
    totalDiscount: 0,
    shippingPrice: 0,
    taxPrice: 0,
    totalPrice: 100,
  });

describe('reviews', () => {
  const review = (user, product) =>
    request(app)
      .post(`/api/reviews/${product._id}`)
      .set(auth(user))
      .send({ rating: 4, comment: 'Good' });

  it('come only from someone who received the product', async () => {
    const seller = await makeUser({ role: 'seller' });
    const product = await makeProduct(seller);
    const stranger = await makeUser();
    const waiting = await makeUser();
    const buyer = await makeUser();
    await orderFor(waiting, product, { delivered: false });
    await orderFor(buyer, product, { delivered: true });

    const a = await review(stranger, product);
    expect(a.status).toBe(403);
    expect(a.body.code).toBe('NOT_A_BUYER');

    const b = await review(waiting, product);
    expect(b.status).toBe(403);

    const c = await review(buyer, product);
    expect(c.status).toBe(201);
    expect(await Review.countDocuments({ product: product._id })).toBe(1);
  });

  it('a delivered order for a different product does not count', async () => {
    const seller = await makeUser({ role: 'seller' });
    const bought = await makeProduct(seller);
    const other = await makeProduct(seller);
    const buyer = await makeUser();
    await orderFor(buyer, bought, { delivered: true });
    expect((await review(buyer, other)).status).toBe(403);
  });
});

describe('sign-in', () => {
  const login = (body) => request(app).post('/api/auth/login').send(body);

  it('gives the same answer for an unknown address and a wrong password', async () => {
    const user = await makeUser();
    const unknown = await login({ email: 'nobody@example.test', password: 'secret-password' });
    const wrong = await login({ email: user.email, password: 'not-the-password' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body).toEqual(wrong.body);
  });

  it('issues a token that lasts as long as the cookie, 7 days', async () => {
    const user = await makeUser();
    const res = await login({ email: user.email, password: 'secret-password' });
    expect(res.status).toBe(200);
    const { iat, exp } = jwt.decode(res.body.token);
    expect(exp - iat).toBe(7 * 24 * 60 * 60);
  });
});

describe('profile', () => {
  it('does not change the email address', async () => {
    const user = await makeUser();
    const res = await request(app)
      .put('/api/user/profile')
      .set(auth(user))
      .send({ name: 'New Name', email: 'someone-else@example.test' });
    expect(res.status).toBe(400);
    const saved = await User.findById(user._id);
    expect(saved.email).toBe(user.email);
    expect(saved.name).toBe(user.name);
  });

  it('still saves a new name when the email is sent unchanged', async () => {
    const user = await makeUser();
    const res = await request(app)
      .put('/api/user/profile')
      .set(auth(user))
      .send({ name: 'New Name', email: user.email.toUpperCase() });
    expect(res.status).toBe(200);
    expect((await User.findById(user._id)).name).toBe('New Name');
  });

  it('refuses a new password shorter than the sign-up rule', async () => {
    const user = await makeUser();
    const res = await request(app)
      .put('/api/user/profile/update-password')
      .set(auth(user))
      .send({ currentPassword: 'secret-password', newPassword: 'abc' });
    expect(res.status).toBe(400);
    const saved = await User.findById(user._id);
    expect(await saved.matchPassword('secret-password')).toBe(true);
  });
});

describe('product search', () => {
  const list = (query) => request(app).get('/api/product').query(query);

  it('treats pattern characters in the search box as plain text', async () => {
    const seller = await makeUser({ role: 'seller' });
    await makeProduct(seller, { name: 'Pen (blue)' });
    await makeProduct(seller, { name: 'Pencil' });

    const broken = await list({ search: '(' });
    expect(broken.status).toBe(200);

    const exact = await list({ search: 'Pen (blue)' });
    expect(exact.status).toBe(200);
    expect(exact.body.products.map((p) => p.name)).toEqual(['Pen (blue)']);

    const wildcard = await list({ search: '.*' });
    expect(wildcard.status).toBe(200);
    expect(wildcard.body.products).toHaveLength(0);
  });

  it('never returns more than 50 products at once', async () => {
    const res = await list({ limit: 100000 });
    expect(res.status).toBe(200);
    expect(res.body.pagination.limit).toBe(50);
  });

  it('answers a repeated search parameter instead of failing', async () => {
    const res = await request(app).get('/api/product?search=a&search=b');
    expect(res.status).toBe(200);
  });
});

describe('emails', () => {
  const evil = '<img src=x onerror=alert(1)>';

  it('escape names, item names, reasons and notes', () => {
    const order = {
      _id: 'o1',
      paymentMethod: 'Cash on Delivery',
      orderItems: [{ name: evil, quantity: 1, price: 10 }],
      itemsPrice: 10,
      totalDiscount: 0,
      shippingPrice: 0,
      taxPrice: 0,
      totalPrice: 10,
    };
    const html = [
      orderConfirmationEmail(order, evil).html,
      orderCancelledEmail(order, evil, evil, evil).html,
      sellerApplicationStatusEmail(evil, 'Rejected', evil, evil).html,
    ].join('\n');
    expect(html).not.toContain('<img');
    expect(html).toContain('&#60;img');
  });
});
