import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Order from '../models/Order.js';
import Category from '../models/Category.js';
import { priceOrderItems } from '../utils/pricing.js';
// What the product cards show (no JSX in it, so it loads here as it is).
import { displayPricing } from '../../frontend/src/utils/pricing.js';
import { makeUser, makeProduct, makeAddress, auth } from './helpers.js';

let buyer, seller, discounted, flat, pricey;

beforeEach(async () => {
  buyer = await makeUser();
  seller = await makeUser({ role: 'seller' });
  // The product the review found: listed at 1,899 with 10% off and 18% tax,
  // shown (and charged) at 1,709.10 + 307.64 = 2,016.74.
  discounted = await makeProduct(seller, { name: 'Discounted', basePrice: 1899, discountPercentage: 10, taxPercentage: 18 });
  // Dearer by basePrice, cheaper by the price shown.
  flat = await makeProduct(seller, { name: 'Flat', basePrice: 2000 });
  pricey = await makeProduct(seller, { name: 'Pricey', basePrice: 2100 });
});

const names = (res) => res.body.products.map((p) => p.name);

describe('price filters and sorts', () => {
  it('sort on the price the shopper sees', async () => {
    expect(names(await request(app).get('/api/product?sort=price_asc'))).toEqual(['Flat', 'Discounted', 'Pricey']);
    expect(names(await request(app).get('/api/product?sort=price_desc'))).toEqual(['Pricey', 'Discounted', 'Flat']);

    // Pages follow the same order.
    const second = await request(app).get('/api/product?sort=price_asc&limit=2&page=2');
    expect(names(second)).toEqual(['Pricey']);
    expect(second.body.pagination).toMatchObject({ total: 3, pages: 2, page: 2 });
  });

  it('filter on the price the shopper sees', async () => {
    // 2,016.74 is above 2,010 although the list price, 1,899, is below it.
    expect(names(await request(app).get('/api/product?maxPrice=2010&sort=price_asc'))).toEqual(['Flat']);
    expect(names(await request(app).get('/api/product?minPrice=2010&sort=price_asc'))).toEqual(['Discounted', 'Pricey']);
    // The bounds include the price as shown, to the paisa.
    expect(names(await request(app).get('/api/product?minPrice=2016.74&maxPrice=2016.74'))).toEqual(['Discounted']);
  });

  it('sort within a category, as the category pages ask', async () => {
    const lamps = await Category.create({ name: 'Lamps', slug: 'lamps' });
    await makeProduct(seller, { name: 'Lamp, taxed', basePrice: 1000, taxPercentage: 18, categories: [lamps._id] }); // 1,180
    await makeProduct(seller, { name: 'Lamp, plain', basePrice: 1100, categories: [lamps._id] }); // 1,100
    for (const category of [lamps._id.toString(), 'lamps']) {
      const res = await request(app).get(`/api/product?category=${category}&sort=price_asc`);
      expect(names(res), category).toEqual(['Lamp, plain', 'Lamp, taxed']);
    }
  });

  it('answer 400, not 500, to a price that is not a number', async () => {
    for (const query of ['minPrice=abc', 'maxPrice=1e400', 'minPrice=1&minPrice=2']) {
      const res = await request(app).get(`/api/product?${query}`);
      expect(res.status, query).toBe(400);
      expect(res.body.success).toBe(false);
    }
  });

  it('keep the demo seller\'s drafts in its own list, and out of the shop', async () => {
    const demoSeller = await makeUser({ role: 'seller', isDemo: true });
    await makeProduct(demoSeller, { name: 'Draft', basePrice: 5, isDemoDraft: true });
    await makeProduct(demoSeller, { name: 'Live', basePrice: 7 });

    const own = await request(app).get('/api/product/seller?sort=price_asc').set(auth(demoSeller));
    expect(names(own)).toEqual(['Draft', 'Live']);
    expect(names(await request(app).get('/api/product?sort=price_asc&maxPrice=10'))).toEqual(['Live']);
  });
});

describe('what a buyer is charged', () => {
  it('has not changed', async () => {
    const priced = await priceOrderItems([
      { product: discounted._id.toString(), quantity: 1 },
      { product: flat._id.toString(), quantity: 2 },
    ]);
    expect(priced.lines.map(({ price, basePrice, discountAmount, taxAmount }) => ({ price, basePrice, discountAmount, taxAmount })))
      .toEqual([
        { price: 2016.74, basePrice: 1899, discountAmount: 189.9, taxAmount: 307.64 },
        { price: 2000, basePrice: 2000, discountAmount: 0, taxAmount: 0 },
      ]);
    expect(priced).toMatchObject({
      itemsPrice: 5899,
      totalDiscount: 189.9,
      taxPrice: 307.64,
      shippingPrice: 0,
      totalPrice: 6016.74,
    });

    // And through the checkout itself.
    const address = await makeAddress(buyer);
    const res = await request(app)
      .post('/api/orders')
      .set(auth(buyer))
      .send({ orderItems: [{ product: discounted._id.toString(), quantity: 1 }], shippingAddress: address._id.toString() });
    expect(res.status).toBe(201);
    expect((await Order.findById(res.body.order._id)).totalPrice).toBe(2016.74);
  });
});

describe('what a product card shows', () => {
  it('compares the price with the list price on the same tax basis', async () => {
    const shown = displayPricing(discounted.toJSON());
    expect(shown).toEqual({ price: 2016.74, listPrice: 2240.82, hasDiscount: true, discountPct: 10, youSave: 224.08 });
  });

  it('claims no discount when there is none', async () => {
    const taxed = await makeProduct(seller, { basePrice: 1000, taxPercentage: 18 });
    expect(displayPricing(taxed.toJSON())).toMatchObject({ price: 1180, listPrice: 1180, hasDiscount: false, discountPct: 0 });
    expect(displayPricing(flat.toJSON())).toMatchObject({ price: 2000, hasDiscount: false, discountPct: 0 });
  });
});
