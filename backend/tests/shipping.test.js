import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import Order from '../models/Order.js';
import SellerOrder from '../models/SellerOrder.js';
import sendEmail from '../utils/sendEmail.js';
import { placeOrder, PAYMENT_COD } from '../utils/placeOrder.js';
import { priceOrderItems } from '../utils/pricing.js';
import { makeUser, makeProduct, makeAddress, auth } from './helpers.js';

const flush = () => new Promise((resolve) => setTimeout(resolve, 20));
let buyer, seller, product, sellerOrder;

const setStatus = (body) =>
  request(app)
    .put(`/api/seller-orders/${sellerOrder._id}/item-status`)
    .set(auth(seller))
    .send({ productId: product._id.toString(), ...body });

beforeEach(async () => {
  buyer = await makeUser();
  seller = await makeUser({ role: 'seller' });
  product = await makeProduct(seller, { basePrice: 600, stock: 5 });
  const address = await makeAddress(buyer);
  const priced = await priceOrderItems([{ product: product._id.toString(), quantity: 1 }]);
  const placed = await placeOrder({ user: buyer, priced, shippingAddress: address._id, paymentMethod: PAYMENT_COD });
  sellerOrder = await SellerOrder.findOne({ order: placed.order._id });
});

describe('shipping an item', () => {
  it('keeps the courier and tracking number on both copies and emails them', async () => {
    const res = await setStatus({ status: 'Shipped', carrier: 'Delhivery', trackingNumber: 'DL-12345678' });
    expect(res.status).toBe(200);

    const so = await SellerOrder.findById(sellerOrder._id);
    expect(so.items[0]).toMatchObject({ orderStatus: 'Shipped', carrier: 'Delhivery', trackingNumber: 'DL-12345678' });
    expect(so.items[0].shippedAt).toBeInstanceOf(Date);
    const order = await Order.findById(sellerOrder.order);
    expect(order.orderItems[0]).toMatchObject({ orderStatus: 'Shipped', carrier: 'Delhivery', trackingNumber: 'DL-12345678' });

    await flush();
    expect(sendEmail).toHaveBeenCalledWith(buyer.email, expect.stringContaining('Shipped'), expect.stringContaining('DL-12345678'));
  });

  it('works without shipping details too', async () => {
    expect((await setStatus({ status: 'Shipped' })).status).toBe(200);
  });

  it('checks the tracking number and wants its courier', async () => {
    expect((await setStatus({ status: 'Shipped', carrier: 'Delhivery', trackingNumber: 'no spaces <b>' })).status).toBe(400);
    expect((await setStatus({ status: 'Shipped', trackingNumber: 'DL-12345678' })).status).toBe(400);
  });

  it('refuses a status that is not on the list', async () => {
    expect((await setStatus({ status: 'Lost' })).status).toBe(400);
    expect((await setStatus({ status: 'Cancelled' })).status).toBe(400);
  });

  it('clears the shipping details when moved back to processing', async () => {
    await setStatus({ status: 'Shipped', carrier: 'Blue Dart', trackingNumber: 'BD-99887766' });
    expect((await setStatus({ status: 'Processing' })).status).toBe(200);
    const so = await SellerOrder.findById(sellerOrder._id);
    expect(so.items[0].carrier).toBeUndefined();
    expect(so.items[0].trackingNumber).toBeUndefined();
  });

  it('does not change a delivered item', async () => {
    expect((await setStatus({ status: 'Delivered' })).status).toBe(200);
    const res = await setStatus({ status: 'Processing' });
    expect(res.status).toBe(400);
    expect((await SellerOrder.findById(sellerOrder._id)).items[0].orderStatus).toBe('Delivered');
  });
});
