import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { forgetSitemap } from '../utils/sitemap.js';
import { makeUser, makeProduct } from './helpers.js';

beforeEach(() => forgetSitemap());

describe('sitemap', () => {
  it('lists the public pages and products on sale, nothing else', async () => {
    const seller = await makeUser({ role: 'seller' });
    const onSale = await makeProduct(seller);
    const hidden = await makeProduct(seller, { isActive: false });
    const draft = await makeProduct(seller, { isDemoDraft: true });

    const res = await request(app).get('/sitemap.xml');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/xml/);
    expect(res.text).toContain('<loc>http://localhost:5173/products</loc>');
    expect(res.text).toContain(`/product/${onSale._id}</loc>`);
    expect(res.text).not.toContain(String(hidden._id));
    expect(res.text).not.toContain(String(draft._id));
    expect(res.text).not.toContain('/admin');
  });
});
