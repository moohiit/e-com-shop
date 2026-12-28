import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Category from '../models/Category.js';
import Product from '../models/Product.js';
import Transaction from '../models/Transaction.js';
import cloudinary from '../config/cloudinary.js';
import { makeUser, makeProduct, auth } from './helpers.js';
import mongoose from 'mongoose';

const makeTransaction = (user) =>
  Transaction.create({
    user: user._id,
    order: new mongoose.Types.ObjectId(),
    paymentId: `pay_${Math.random()}`,
    paymentMethod: 'Razorpay',
    status: 'success',
    amount: 100,
  });

describe('transactions', () => {
  it('lets only an admin list, change or delete other people\'s payments', async () => {
    const buyer = await makeUser();
    const seller = await makeUser({ role: 'seller' });
    const admin = await makeUser({ role: 'admin' });
    const tx = await makeTransaction(buyer);

    for (const who of [buyer, seller]) {
      const h = auth(who);
      expect((await request(app).get('/api/transactions/admin').set(h)).status).toBe(403);
      expect((await request(app).get(`/api/transactions/user/${buyer._id}`).set(h)).status).toBe(403);
      expect(
        (await request(app).put(`/api/transactions/${tx._id}/status`).set(h).send({ status: 'failed' })).status
      ).toBe(403);
      expect((await request(app).delete(`/api/transactions/${tx._id}`).set(h)).status).toBe(403);
    }
    expect((await Transaction.findById(tx._id)).status).toBe('success');

    const h = auth(admin);
    expect((await request(app).get('/api/transactions/admin').set(h)).status).toBe(200);
    expect((await request(app).get(`/api/transactions/user/${buyer._id}`).set(h)).status).toBe(200);
    expect(
      (await request(app).put(`/api/transactions/${tx._id}/status`).set(h).send({ status: 'nonsense' })).status
    ).toBe(400);
    expect(
      (await request(app).put(`/api/transactions/${tx._id}/status`).set(h).send({ status: 'failed' })).status
    ).toBe(200);
  });

  it('shows a buyer their own payment but not somebody else\'s', async () => {
    const buyer = await makeUser();
    const other = await makeUser();
    const tx = await makeTransaction(buyer);
    expect((await request(app).get(`/api/transactions/${tx._id}`).set(auth(buyer))).status).toBe(200);
    expect((await request(app).get(`/api/transactions/${tx._id}`).set(auth(other))).status).toBe(403);
  });

  it('no longer has the old pay-for-an-existing-order routes', async () => {
    const buyer = await makeUser();
    const a = await request(app).post('/api/transactions/create').set(auth(buyer)).send({ orderId: 'x' });
    const b = await request(app).post('/api/transactions/verify').set(auth(buyer)).send({});
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
  });
});

describe('categories', () => {
  it('can be changed by an admin only', async () => {
    const seller = await makeUser({ role: 'seller' });
    const buyer = await makeUser();
    const admin = await makeUser({ role: 'admin' });
    const cat = await Category.create({ name: 'Shoes', slug: 'shoes' });

    for (const who of [seller, buyer]) {
      const h = auth(who);
      expect((await request(app).post('/api/category').set(h).send({ name: 'Junk' })).status).toBe(403);
      expect((await request(app).put(`/api/category/${cat._id}`).set(h).send({ name: 'Hacked' })).status).toBe(403);
      expect((await request(app).patch(`/api/category/${cat._id}/toggle`).set(h)).status).toBe(403);
      expect((await request(app).delete(`/api/category/${cat._id}`).set(h)).status).toBe(403);
    }
    const untouched = await Category.findById(cat._id);
    expect(untouched.name).toBe('Shoes');
    expect(untouched.isActive).toBe(true);
    expect(await Category.countDocuments()).toBe(1);

    const created = await request(app).post('/api/category').set(auth(admin)).send({ name: 'Bags' });
    expect(created.status).toBeLessThan(300);
    // Reading stays open to everyone
    expect((await request(app).get('/api/category')).status).toBe(200);
  });
});

describe('images', () => {
  it('lets only an admin delete an image by its id', async () => {
    const buyer = await makeUser();
    const seller = await makeUser({ role: 'seller' });
    const admin = await makeUser({ role: 'admin' });

    for (const who of [buyer, seller]) {
      const res = await request(app).delete('/api/upload/ecommerce/products/someone-elses').set(auth(who));
      expect(res.status).toBe(403);
    }
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled();

    const res = await request(app).delete('/api/upload/ecommerce/products/an-image').set(auth(admin));
    expect(res.status).toBe(200);
    expect(cloudinary.uploader.destroy).toHaveBeenCalledWith(
      'ecommerce/products/an-image',
      expect.anything()
    );
  });

  it('refuses an upload into a folder the account has no business in', async () => {
    const buyer = await makeUser();
    const seller = await makeUser({ role: 'seller' });

    const a = await request(app).post('/api/upload/multiple').set(auth(buyer)).set('x-upload-folder', 'products');
    expect(a.status).toBe(403);
    const b = await request(app).post('/api/upload/multiple').set(auth(buyer)).set('x-upload-folder', 'categories');
    expect(b.status).toBe(403);
    const c = await request(app).post('/api/upload/single').set(auth(seller)).set('x-upload-folder', 'categories');
    expect(c.status).toBe(403);
    expect((await request(app).post('/api/upload/single')).status).toBe(401);
  });

  it('keeps an image another product still uses when a product is deleted', async () => {
    const victim = await makeUser({ role: 'seller' });
    const attacker = await makeUser({ role: 'seller' });
    const image = { imageUrl: 'https://res.cloudinary.com/x/image/upload/a.jpg', publicId: 'ecommerce/products/a' };
    const own = { imageUrl: 'https://res.cloudinary.com/x/image/upload/b.jpg', publicId: 'ecommerce/products/b' };

    await makeProduct(victim, { images: [image] });
    // The attacker's product points at the victim's image as well as its own
    const copycat = await makeProduct(attacker, { images: [image, own] });

    const res = await request(app).delete(`/api/product/${copycat._id}`).set(auth(attacker));
    expect(res.status).toBe(200);
    expect(await Product.countDocuments()).toBe(1);

    const destroyed = cloudinary.uploader.destroy.mock.calls.map((c) => c[0]);
    expect(destroyed).toEqual(['ecommerce/products/b']);
  });
});
