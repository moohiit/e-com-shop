import crypto from 'crypto';
import User from '../models/User.js';
import Product from '../models/Product.js';
import Address from '../models/Address.js';

let counter = 0;
const next = () => ++counter;

/** A saved user. Verified and active unless told otherwise. */
export const makeUser = async (overrides = {}) => {
  const n = next();
  return User.create({
    name: `User ${n}`,
    email: `user${n}@example.test`,
    password: 'secret-password',
    role: 'user',
    isEmailVerified: true,
    ...overrides,
  });
};

/** The Authorization header for a user. */
export const auth = (user) => ({ Authorization: `Bearer ${user.getSignedJwtToken()}` });

export const makeProduct = async (seller, overrides = {}) => {
  const n = next();
  return Product.create({
    name: `Product ${n}`,
    description: 'A product used in tests',
    basePrice: 100,
    discountPercentage: 0,
    taxPercentage: 0,
    stock: 10,
    seller: seller._id,
    ...overrides,
  });
};

export const makeAddress = (user) =>
  Address.create({
    user: user._id,
    fullName: 'Test Buyer',
    mobileNumber: '9000000000',
    pincode: '110001',
    city: 'Delhi',
    state: 'Delhi',
    country: 'India',
    locality: 'Connaught Place',
    flatOrBuilding: '1',
  });

/** The signature Razorpay would send for this order and payment. */
export const razorpaySignature = (orderId, paymentId) =>
  crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
