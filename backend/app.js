import express, { urlencoded } from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import mongoose from 'mongoose';
import { stripMongoOperators } from './utils/validate.js';

const app = express();

// On Render the app sits behind one proxy. Trusting it makes req.ip the
// visitor's address instead of the proxy's, which the rate limiters below
// depend on: without it every visitor would share one allowance.
if (process.env.NODE_ENV === 'production') {
  app.set('trust proxy', 1);
}

// Keep-alive target: answered before any other middleware, touches nothing.
// A pinger calls it every ten minutes so the free instance stays awake.
app.get('/healthz', (req, res) => {
  res.type('text/plain').send('ok');
});

// For search engines (robots.txt itself is a static file in frontend/public).
import { buildSitemap } from './utils/sitemap.js';
app.get('/sitemap.xml', async (req, res, next) => {
  try {
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(await buildSitemap());
  } catch (error) {
    next(error);
  }
});

// The built frontend is served by this same app, so these headers decide what
// its pages may load. Helmet's defaults allow only this site's own files,
// which blocked every product image (Cloudinary) and the Razorpay checkout.
const RAZORPAY = 'https://*.razorpay.com';
app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        // blob: is the preview shown before an image is uploaded.
        // images.unsplash.com serves the sample catalogue's photos until they
        // have been copied to Cloudinary (see demo/world.js).
        'img-src': ["'self'", 'data:', 'blob:', 'https://res.cloudinary.com', 'https://images.unsplash.com', RAZORPAY],
        'script-src': ["'self'", 'https://checkout.razorpay.com'],
        'frame-src': ["'self'", RAZORPAY],
        // wss: is the chat socket; 'self' alone does not cover it in every browser
        'connect-src': ["'self'", 'wss:', RAZORPAY],
      },
    },
    // Card and netbanking payments open Razorpay's bank page in a popup and
    // read the result back from it. Helmet's default, same-origin, cuts that
    // link: the popup stays blank and Razorpay reports "Please use another
    // method". allow-popups keeps this page isolated but leaves its popups
    // connected.
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
  })
);
// Razorpay's webhook is checked against the exact bytes it signed, so it is
// read as raw bytes, before the JSON parser below would turn them into an object.
import { razorpayWebhook } from './controllers/razorpayWebhookController.js';
app.post('/api/payments/razorpay-webhook', express.raw({ type: '*/*', limit: '1mb' }), razorpayWebhook);

app.use(express.json({ limit: '1mb' }));
app.use(urlencoded({ extended: true, limit: '1mb' }))
app.use(stripMongoOperators);
const corsOptions = {
  origin: [process.env.CLIENT_URL, 'http://localhost:5173'],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'],
  credentials: true,
}
app.use(cors(corsOptions));
app.use(cookieParser());

// Rate limiters — protect auth/OTP from brute force and abuse
// (switched off under NODE_ENV=test, where one process plays every user)
const skipInTests = () => process.env.NODE_ENV === 'test';
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 min
  max: 20,
  skip: skipInTests,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many auth attempts. Try again later." },
});
const otpLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 5,
  skip: skipInTests,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many OTP requests. Try again later." },
});

// Each demo login rebuilds the sample data, so it gets a budget of its own.
const demoLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 20,
  skip: skipInTests,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many demo sessions started. Try again in a few minutes." },
});
// Every contact message is an email sent on the site's quota.
const contactLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  max: 5,
  skip: skipInTests,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: "Too many messages. Try again later." },
});

// Reports whether the database answers. 503 tells an uptime monitor that the
// site is up but cannot serve data.
app.get('/api/health', async (req, res) => {
  let database = false;
  try {
    if (mongoose.connection.readyState === 1) {
      await Promise.race([
        mongoose.connection.db.admin().ping(),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000)),
      ]);
      database = true;
    }
  } catch {
    database = false;
  }
  res.status(database ? 200 : 503).json({
    status: database ? 'ok' : 'unavailable',
    database: database ? 'connected' : 'disconnected',
    uptime: Math.round(process.uptime()),
  });
});

// Import and use the auth routes (with brute-force protection)
import authRoutes from './routes/authRoutes.js';
app.use('/api/auth/demo', demoLimiter);
app.use('/api/auth/contact', contactLimiter);
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);
app.use('/api/auth/forgot-password', otpLimiter);
app.use('/api/auth/verify-otp', otpLimiter);
app.use('/api/auth/reset-password', otpLimiter);
app.use('/api/auth/resend-verification', otpLimiter);
app.use('/api/auth', authRoutes);
// Import and use the admin routes
import adminRoutes from './routes/adminRoutes.js';
app.use('/api/admin', adminRoutes);
// Import and use the category routes
import categoryRoutes from './routes/categoryRoutes.js';
app.use('/api/category', categoryRoutes);
// Import and use the product routes
import productRoutes from './routes/productRoutes.js';
app.use('/api/product', productRoutes);
// Import and use the user routes
import userRoutes from './routes/userRoutes.js';
app.use('/api/user', userRoutes);
// Import and use the image upload routes
import uploadRoutes from './routes/uploadRoutes.js';
app.use('/api/upload', uploadRoutes);
// Import and use the address routes
import addressRoutes from './routes/addressRoutes.js';
app.use('/api/addresses', addressRoutes);
// Import and use the order routes
import orderRoutes from './routes/orderRoutes.js';
app.use('/api/orders', orderRoutes);
// Import and use the seller order routes
import sellerOrderRoutes from './routes/sellerOrderRoutes.js';
app.use('/api/seller-orders', sellerOrderRoutes);
// Import and use the transaction routes
import transactionRoutes from './routes/transactionRoutes.js';
app.use('/api/transactions', transactionRoutes);
// Import and use the review routes
import reviewRoutes from './routes/reviewRoutes.js';
app.use('/api/reviews', reviewRoutes);
// Import and use the return routes
import returnRoutes from './routes/returnRoutes.js';
app.use('/api/returns', returnRoutes);
// Import and use the wishlist routes
import wishlistRoutes from './routes/wishlistRoutes.js';
app.use('/api/wishlist', wishlistRoutes);
// Import and use the cart routes
import cartRoutes from './routes/cartRoutes.js';
app.use('/api/cart', cartRoutes);
// Import and use the seller application routes
import sellerApplicationRoutes from './routes/sellerApplicationRoutes.js';
app.use('/api/seller-applications', sellerApplicationRoutes);
// Import and use the chat routes
import chatRoutes from './routes/chatRoutes.js';
app.use('/api/chat', chatRoutes);

// Unknown API paths answer in JSON, like the rest of the API.
app.use('/api', (req, res) => {
  res.status(404).json({ success: false, message: 'Not found' });
});

// Last: anything a route threw. The details go to the log, never to the client.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error(err.stack || err);
  if (res.headersSent) return;
  const status = err.status >= 400 && err.status < 500 ? err.status : 500;
  res.status(status).json({
    success: false,
    message: status === 500 ? 'Something went wrong. Please try again.' : 'Bad request',
  });
});

export default app;