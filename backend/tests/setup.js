import { beforeAll, afterAll, afterEach, vi } from 'vitest';
import { MongoMemoryServer } from 'mongodb-memory-server-core';
import mongoose from 'mongoose';

// These must be set before any backend file is imported. Several config files
// call dotenv, which fills in whatever is missing from the developer's real
// .env, so every secret a test could reach is given a harmless value here:
// no test may touch the real database, mail server, Razorpay or Cloudinary.
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'vitest-jwt-secret';
process.env.CLIENT_URL = 'http://localhost:5173';
process.env.MONGO_URI = 'mongodb://127.0.0.1:1/unused';
process.env.RAZORPAY_KEY_ID = 'rzp_test_vitest';
process.env.RAZORPAY_KEY_SECRET = 'vitest-razorpay-secret';
process.env.CLOUDINARY_CLOUD_NAME = 'vitest';
process.env.CLOUDINARY_API_KEY = 'vitest';
process.env.CLOUDINARY_API_SECRET = 'vitest';
process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = '1';
process.env.EMAIL_USER = 'vitest@example.test';
process.env.EMAIL_PASS = 'vitest';
process.env.CONTACT_EMAIL = 'vitest@example.test';
process.env.MAIL_FROM = 'ShopEase <vitest@example.test>';
process.env.RESEND_API_KEY = '';
process.env.KEEP_ALIVE_URLS = '';

// Stand-ins for everything that would leave this machine.
vi.mock('../utils/sendEmail.js', () => ({ default: vi.fn(async () => {}) }));

vi.mock('../config/razorpay.js', () => ({
  razorpayInstance: {
    orders: { create: vi.fn(), fetch: vi.fn() },
    payments: { refund: vi.fn(async () => ({ id: 'rfnd_test' })) },
  },
}));

vi.mock('../config/cloudinary.js', () => ({
  default: {
    config: vi.fn(),
    uploader: {
      destroy: vi.fn(async () => ({ result: 'ok' })),
      upload: vi.fn(),
    },
  },
}));

let mongod;

beforeAll(async () => {
  mongod = await MongoMemoryServer.create();
  process.env.MONGO_URI = mongod.getUri();
  await mongoose.connect(process.env.MONGO_URI);
});

afterEach(async () => {
  // Every test starts from an empty database
  const collections = await mongoose.connection.db.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
  // The list of demo accounts is cached in memory; the accounts are gone.
  // (Imported here, not at the top: no backend file may load before the
  // environment above is in place.)
  const { forgetDemoUserIds } = await import('../demo/guard.js');
  forgetDemoUserIds();
  vi.clearAllMocks();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
