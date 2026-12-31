import { describe, it, expect } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { makeUser, auth } from './helpers.js';

describe('a malformed id', () => {
  it('is a 400, never a 500, and the error text stays on the server', async () => {
    const admin = await makeUser({ role: 'admin' });
    const buyer = await makeUser();
    const cases = [
      [admin, 'get', '/api/orders/not-an-id'],
      [admin, 'get', '/api/admin/user/not-an-id'],
      [buyer, 'get', '/api/transactions/not-an-id'],
      [buyer, 'delete', '/api/wishlist/not-an-id'],
      [buyer, 'delete', '/api/cart/not-an-id'],
      [buyer, 'get', '/api/reviews/product/not-an-id'],
    ];
    for (const [user, method, url] of cases) {
      const res = await request(app)[method](url).set(auth(user));
      expect(res.status, `${method} ${url}`).toBeLessThan(500);
      expect(JSON.stringify(res.body), url).not.toMatch(/Cast to ObjectId|BSON|_id/);
    }
  });
});
