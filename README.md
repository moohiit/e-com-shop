# ShopEase

A multi-vendor marketplace built with the MERN stack: a storefront for shoppers, a panel for sellers and a panel for admins, with Razorpay and cash-on-delivery checkout, returns and refunds, reviews, buyer–seller chat and sales dashboards.

**Live:** https://shopease.mohitpatel.org

ShopEase is a portfolio project, not a real shop. The products are samples, online payments run in Razorpay's test mode, and nothing is shipped.

## Try it

No sign-up is needed. The [login page](https://shopease.mohitpatel.org/auth/login) has three buttons, each of which signs you in to a shared sample account:

| Button | What you get |
|---|---|
| **Shopper demo** | A shopper with a saved address, a wishlist and five orders in different states (processing, shipped, delivered, cancelled, and one with a return open). Browse, fill a cart, check out, cancel an item, ask for a return. |
| **Seller demo** | The seller who owns the sample catalogue: sales dashboard, products, stock, orders to ship and a return to answer. You can add products of your own; they stay hidden from the storefront. |
| **Admin demo** | The admin panel: store-wide dashboard, users, products, categories and seller applications. Read-only. |

Things to know while you are in a demo account:

- **Paying.** Choose "Pay Online" at checkout and use Razorpay's test card `4100 2800 0000 1007` (any future expiry date, any CVV) or the UPI ID `success@razorpay`. The payment step shows these too. No money moves.
- **Changes do not last.** Each demo login puts the sample data back the way it started, so what you do is wiped when the next visitor arrives.
- **Some things are switched off.** The sample accounts cannot change their profile or password, post reviews or change the sample catalogue, and the demo admin cannot change anything. Create a free account to try those.
- **Real customers stay private.** If somebody has signed up and ordered, the demo seller and demo admin see their orders with names, emails, phone numbers and addresses hidden.

![The home page: headline, demo buttons and a 3D shopping bag with parcels and coins around it](docs/screenshots/home.jpg)

| The shop | Seller panel | Admin panel |
|---|---|---|
| ![Product listing with filters](docs/screenshots/shop.jpg) | ![Seller dashboard with revenue and order status](docs/screenshots/seller-dashboard.jpg) | ![Admin dashboard with users, products and revenue](docs/screenshots/admin-dashboard.jpg) |

The pictures show the three demo accounts and the sample catalogue.

## Features

### Shopping
- Catalogue with search by name, category and price filters, sorting (price, rating, newest) and pagination
- Category tree with parent and child categories
- Product pages with reviews (from customers who received the product), ratings and related products; recently viewed products on the home page
- A home page with a 3D shopping bag drawn with React Three Fiber, loaded after the page and only where WebGL works, still for reduced motion
- Cart and wishlist, kept in the browser for guests and synced to the account when signed in

### Checkout and orders
- Three-step checkout: address, payment, review
- Address book with a default address
- Razorpay online payment and cash on delivery. Prices, tax, the delivery fee and the amount charged are all worked out on the server
- A paid order is never lost: if saving the order fails after paying, the payment is refunded straight away, and with the Razorpay webhook set up, a buyer who closes the tab right after paying still gets the order (or a refund and an email) a couple of minutes later
- PDF invoice with the rupee sign (Inter font, bundled)
- Order history with a status per item, cancelling single items, and a PDF invoice
- Shipping details: when a seller marks an item shipped they can add the courier and tracking number, which the buyer sees on the order and in the shipped email
- Emails for order confirmation, shipping, delivery and cancellation

### Returns and refunds
- Return request within 7 days of delivery
- The seller approves or rejects; approval refunds through Razorpay and puts the stock back
- Cancelling a paid item refunds it automatically, whether the buyer or the seller cancels it; a double click or a buyer and seller cancelling at once refund and restock only once
- A cash-on-delivery item can be returned and refunded as soon as it is delivered, even while another item of the order is still on its way

### Sellers
- Seller application with admin review; approval upgrades the account
- Dashboard with revenue chart, order status breakdown, top products and low-stock alerts
- Product management, stock updates in bulk, CSV product upload
- Order handling per item (processing, shipped, delivered, cancelled) and return requests
- Earnings page: delivered sales less refunds, what is still on the way, the last six months and the latest sales

### Admins
- Dashboard with totals for today, this month, this year and all time, revenue and sign-up charts
- Users, products, categories and seller applications
- Orders (search by order number, filter by item status and payment), returns across all sellers, and payments with totals and a list of payments that need a look (a refund Razorpay refused, or a paid checkout with no order), including refunds of cancelled or returned items that failed or never finished
- The seller and admin screens work on a phone: tables become cards below tablet width

### Chat
- Buyer–seller chat over Socket.IO with unread counts and typing indicators

### Accounts and security
- Email verification on sign-up, password reset with an emailed one-time code (stored hashed)
- JWT sessions in an httpOnly, SameSite=Strict cookie only: the browser keeps the profile, never the token, so a script on the page cannot take the session
- Roles: shopper, seller, admin. Sign-up can never create an admin
- Helmet security headers with a Content-Security-Policy, rate limits on login, sign-up, password reset, uploads, the contact form and demo logins

### Not built (yet)
- Product variants (size, colour) exist in the data model only: no form creates them and the product page does not offer them.
- No coupon codes, no notifications other than email, no Docker setup.

## Tech stack

| Layer | Technologies |
|---|---|
| Frontend | React 19.1, Vite 6.4, Redux Toolkit 2.8 with RTK Query, React Router 7, Tailwind CSS 4.1, Framer Motion 15, React Three Fiber 9 and three.js, Lucide icons, Recharts 3.8, React Hook Form 7, Socket.IO client 4.8 |
| Backend | Node.js 22, Express 5.1, Mongoose 9, Socket.IO 4.8, Multer 2 streaming to Cloudinary (SDK 2), pdfkit 0.18 |
| Database | MongoDB (Atlas in production) |
| Payments | Razorpay SDK 2.9 (orders and refunds), test mode |
| Email | Resend HTTPS API in production, SMTP through Nodemailer 11 in development |
| Security | Helmet 8, express-rate-limit 8, JSON Web Tokens, bcrypt 6 |
| Tests and CI | Vitest 4, Supertest 7, mongodb-memory-server 12, ESLint 9, GitHub Actions |
| Hosting | One Render web service serves the API and the built frontend, behind Cloudflare |

## Project structure

```
e-com-shop/
├── backend/
│   ├── config/          # Database, Cloudinary, Razorpay, Socket.IO
│   ├── controllers/     # Route handlers
│   ├── demo/            # Demo accounts: sample catalogue, reset, access rules
│   ├── middleware/      # Sign-in check, uploads
│   ├── models/          # Mongoose schemas
│   ├── routes/          # Express routers
│   ├── tests/           # API tests
│   ├── utils/           # Pricing, order placement, email, validation
│   ├── app.js           # Express app: security headers, limits, routes
│   ├── server.js        # Development entry (API only)
│   └── index.js         # Production entry (API + built frontend)
├── frontend/
│   ├── public/          # Favicon, share image, placeholder image
│   └── src/
│       ├── components/  # Reusable UI
│       ├── features/    # Redux slices and API services per area
│       ├── layouts/     # Storefront, seller and admin layouts
│       ├── pages/       # Route pages
│       └── routes/      # Route definitions and guards
├── .env.example
└── package.json         # Root scripts
```

## Getting started

### Prerequisites
- Node.js 20.19 or newer (22 is what CI and Render use)
- A MongoDB database (local or Atlas)
- A Cloudinary account for images
- A Razorpay account with test keys
- An SMTP mailbox for development email (or a Resend API key)

### Install

```bash
git clone https://github.com/moohiit/e-com-shop.git
cd e-com-shop
npm install
npm install --prefix frontend
```

### Environment variables

Copy `.env.example` to `.env` in the project root and fill it in.

| Variable | Needed | What it is |
|---|---|---|
| `NODE_ENV` | yes | `development` locally, `production` when hosted |
| `PORT` | no | Port for the API. Default 5000 |
| `CLIENT_URL` | yes | Address the site is served from. Used for CORS and for links in emails |
| `MONGO_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes | Long random string that signs sessions |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | yes | Cloudinary credentials for image uploads |
| `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` | yes | Razorpay keys. Use test keys (`rzp_test_...`) |
| `RAZORPAY_WEBHOOK_SECRET` | no | Secret of the Razorpay webhook (see "Deploying on Render"). Without it `/api/payments/razorpay-webhook` answers 503 |
| `MAIL_FROM` | yes | Sender of every email, for example `ShopEase <support@yourdomain.com>` |
| `CONTACT_EMAIL` | yes | Where contact-form messages are delivered |
| `RESEND_API_KEY` | hosted | When set, email is sent through Resend's HTTPS API. `MAIL_FROM` must then be on a domain verified in Resend |
| `SMTP_HOST`, `SMTP_PORT`, `EMAIL_USER`, `EMAIL_PASS` | local | SMTP mailbox, used when `RESEND_API_KEY` is empty |
| `KEEP_ALIVE_URLS` | no | Comma-separated URLs to request every 10 minutes from 10:00 to 19:00 IST (04:30-13:30 UTC), to keep a free Render instance awake inside the 750 free hours a month (`backend/utils/keepAlive.js`) |

The frontend has its own file, `frontend/.env` (see `frontend/.env.example`). Everything in it ends up in public JavaScript, so it must never hold a secret.

| Variable | What it is |
|---|---|
| `VITE_RAZORPAY_KEY_ID` | The Razorpay key id (the public half), the same value as `RAZORPAY_KEY_ID`. With a test key the checkout shows Razorpay's test card and UPI ID. The payment window itself opens with the key the server sends, so a stale value here cannot break a payment |
| `VITE_BACKEND_URL` | Development only: where the Vite dev server forwards `/api`. Default `http://localhost:5000` |

When hosting, set `VITE_RAZORPAY_KEY_ID` in the same environment as the server variables: the frontend build reads it from there.

### Run

```bash
# Development: API (nodemon, port 5000) and frontend (Vite, port 5173) together
npm run dev

# Production: build the frontend, then serve it and the API from one process
npm run build
npm start
```

The demo accounts and the sample catalogue are created the first time somebody clicks a demo button; there is no seed command to run.

## Tests and lint

```bash
npm test                         # API tests
npm run lint --prefix frontend   # ESLint for the frontend
```

The API tests run against an in-memory MongoDB, with email, Razorpay and Cloudinary replaced by stand-ins, so they need no accounts and touch nothing real. They cover sign-up, login and password reset, role and ownership checks, server-side pricing and payment verification, the demo accounts (creation, reset, every restriction, hidden drafts, masking of personal details), email sending and the health routes.

GitHub Actions runs the tests, the frontend lint and the frontend build on every push and pull request to `main`.

## Deploying on Render

- Build command `npm run build`, start command `npm start`.
- Set the variables from the tables above. Free Render services cannot use SMTP ports, so set `RESEND_API_KEY`.
- `GET /healthz` answers `ok` without touching the database (use it for keep-alive pings). `GET /api/health` answers 503 when MongoDB is not reachable (use it for an uptime monitor).
- Razorpay webhook (recommended): in the Razorpay dashboard add a webhook to `https://<your site>/api/payments/razorpay-webhook` with the events `payment.captured` and `order.paid`, choose a secret, and set the same secret as `RAZORPAY_WEBHOOK_SECRET`. Payments the browser never reported are then settled within about five minutes of the server being awake.
- `/robots.txt` keeps accounts, panels and checkout out of search engines; `/sitemap.xml` lists the public pages and every product on sale.

## API overview

All endpoints are under `/api`.

| Group | Base path | Purpose |
|---|---|---|
| Auth | `/api/auth` | Sign-up, login, demo login, logout, email verification, password reset, contact form |
| Users | `/api/user` | Own profile |
| Products | `/api/product` | Catalogue, search and filters, seller and admin lists, stock, CSV upload |
| Categories | `/api/category` | Category tree (changes are admin only) |
| Cart | `/api/cart` | Get, add, update, remove, clear, sync |
| Wishlist | `/api/wishlist` | Add, remove, list, clear |
| Addresses | `/api/addresses` | Address book |
| Orders | `/api/orders` | Cash-on-delivery orders, history, details, cancel items, invoice PDF |
| Seller orders | `/api/seller-orders` | A seller's orders, status per item, dashboard figures |
| Transactions | `/api/transactions` | Start and verify a Razorpay payment, payment records |
| Reviews | `/api/reviews` | Reviews and ratings |
| Returns | `/api/returns` | Return requests, approval, refunds |
| Seller applications | `/api/seller-applications` | Apply, review |
| Chat | `/api/chat` | Conversations and messages (plus Socket.IO events) |
| Uploads | `/api/upload` | Image uploads to Cloudinary |
| Admin | `/api/admin` | Dashboard figures and user management |
| Health | `/healthz`, `/api/health` | Liveness and database check |

A feature checklist with what is and is not built is in [FEATURES.md](FEATURES.md).

## Credits

Sample product and category photos are from [Unsplash](https://unsplash.com), used under the [Unsplash License](https://unsplash.com/license). Brand names and product details in the sample catalogue are made up.

## More projects

- [AI Playground](https://github.com/moohiit/ai-playground): ten GenAI tools in one Next.js app, plus Splitzy, its AI expense tracker [on Google Play](https://play.google.com/store/apps/details?id=com.moohiit.expensetracker) · [live](https://aiplayground.mohitpatel.org)
- [PrivateChat](https://github.com/moohiit/PrivateChat): one-to-one chat encrypted in the browser; the servers relay only ciphertext · [live demo](https://chat.mohitpatel.org/demo)
- [SastaGram](https://github.com/moohiit/sastagram): social app with stories, polls and real-time chat · [live](https://sastagram.mohitpatel.org)
- [Portfolio](https://github.com/moohiit/portfolio): every project above with its build story · [mohitpatel.org](https://mohitpatel.org)

## Author

**Mohit Patel** · https://mohitpatel.org · GitHub [@moohiit](https://github.com/moohiit)
