import { describe, it, expect, vi } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import app from '../app.js';
import sendEmail from '../utils/sendEmail.js';
import { makeUser, makeProduct, makeAddress, auth } from './helpers.js';

describe('health checks', () => {
  it('answers /healthz with plain "ok" and no database work', async () => {
    const res = await request(app).get('/healthz');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/^text\/plain/);
    expect(res.text).toBe('ok');
  });

  it('reports the database on /api/health', async () => {
    const up = await request(app).get('/api/health');
    expect(up.status).toBe(200);
    expect(up.body).toMatchObject({ status: 'ok', database: 'connected' });

    const state = vi.spyOn(mongoose.connection, 'readyState', 'get').mockReturnValue(0);
    try {
      const down = await request(app).get('/api/health');
      expect(down.status).toBe(503);
      expect(down.body).toMatchObject({ status: 'unavailable', database: 'disconnected' });
    } finally {
      state.mockRestore();
    }
  });

  it('answers unknown API paths in JSON', async () => {
    const res = await request(app).get('/api/no-such-thing');
    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
  });
});

describe('page security headers', () => {
  it('allow the image and payment hosts the pages use, and nothing left over', async () => {
    const csp = (await request(app).get('/api/health')).headers['content-security-policy'];
    expect(csp).toContain('https://res.cloudinary.com');
    expect(csp).toContain('https://images.unsplash.com');
    expect(csp).toContain('https://checkout.razorpay.com');
    expect(csp).not.toContain('githubusercontent');
  });
});

describe('a mail service that is down', () => {
  it('does not fail or hold up an order', async () => {
    const buyer = await makeUser();
    const seller = await makeUser({ role: 'seller' });
    const product = await makeProduct(seller);
    const address = await makeAddress(buyer);
    // The mailer never answers.
    sendEmail.mockImplementationOnce(() => new Promise(() => {}));

    const res = await request(app)
      .post('/api/orders')
      .set(auth(buyer))
      .send({ orderItems: [{ product: product._id.toString(), quantity: 1 }], shippingAddress: address._id.toString() });

    expect(res.status).toBe(201);
    expect(sendEmail).toHaveBeenCalledTimes(1);
  });

  it('does not fail an order when the mailer throws', async () => {
    const buyer = await makeUser();
    const seller = await makeUser({ role: 'seller' });
    const product = await makeProduct(seller);
    const address = await makeAddress(buyer);
    sendEmail.mockRejectedValueOnce(new Error('Email sending failed'));

    const res = await request(app)
      .post('/api/orders')
      .set(auth(buyer))
      .send({ orderItems: [{ product: product._id.toString(), quantity: 1 }], shippingAddress: address._id.toString() });
    expect(res.status).toBe(201);
  });
});
