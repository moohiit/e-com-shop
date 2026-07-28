# ShopEase 🛒

A full-featured MERN e-commerce platform with buyer, seller, and admin roles — product catalog, cart and wishlist sync, Razorpay payments, returns and refunds, real-time buyer–seller chat, and rich analytics dashboards.

**Live demo:** https://shopease.mohitpatel.org/

---

## Features

### Shopping
- Product catalog with text search, category and price filters, sorting (price, popularity, newest), and pagination
- Hierarchical, multi-parent category browsing
- Product detail pages with image galleries, variants (per-option price adjustment and stock), reviews, and related products
- Recently viewed products (localStorage) shown on the homepage
- Cart and wishlist with backend sync for logged-in users and localStorage fallback for guests

### Checkout & Orders
- Multi-step checkout (Address → Payment → Review)
- Address book with CRUD and default address
- Razorpay online payments and Cash on Delivery
- Order history with item-level status tracking and per-item cancellation
- Invoice PDF download for paid orders (generated with pdfkit)
- Transactional emails: order confirmation, shipping, delivery, cancellation (branded HTML templates via Nodemailer)

### Returns & Refunds
- Return requests with a 7-day window and reason capture
- Seller approve/reject flow with auto Razorpay refund and stock restoration on approval
- Return status tracking on order details (Pending / Approved / Rejected / Refunded)

### Reviews
- One review per user per product, star ratings, pagination and sorting
- Auto-calculated average rating on products

### Seller
- Public seller application form (`/sell-on-shopease`) with admin review and auto role upgrade on approval
- Seller dashboard: revenue chart, order status breakdown, top products, low-stock alerts
- Per-item order status management and seller transactions
- Inventory management with bulk stock updates
- CSV bulk product upload with validation, category resolution, and error reporting

### Admin
- Dashboard with stats and time filters (today / month / year / all), revenue and user-growth charts
- User, product, category, and seller-application management

### Chat
- Real-time buyer–seller chat with Socket.io: conversations, unread counts, typing indicators

### Auth & Security
- JWT + httpOnly cookie authentication, bcrypt password hashing
- Email verification on registration and OTP-based password reset
- Role-based access control (User / Seller / Admin / SuperAdmin)
- Helmet security headers and rate limiting on auth/OTP endpoints

---

## Tech Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite, Redux Toolkit, React Router 7, Tailwind CSS 4, Material UI, Framer Motion, Recharts, React Hook Form, Axios, Socket.io Client |
| Backend | Node.js, Express 5, Socket.io, Multer + Cloudinary (image uploads), Nodemailer, pdfkit |
| Database | MongoDB with Mongoose |
| Payments | Razorpay (orders + refunds) |
| Auth | JWT, bcrypt, httpOnly cookies |
| Security | Helmet, express-rate-limit, CORS |

---

## Project Structure

```
e-com-shop/
├── backend/
│   ├── config/          # DB, Cloudinary, Razorpay, Socket.io setup
│   ├── controllers/     # Route handlers (products, orders, cart, chat, ...)
│   ├── middleware/      # Auth guard, upload handling
│   ├── models/          # Mongoose schemas (User, Product, Order, ...)
│   ├── routes/          # Express routers
│   ├── utils/           # Email templates, mailer, helpers
│   ├── app.js           # Express app + route mounting
│   └── server.js        # HTTP + Socket.io server entry
├── frontend/
│   ├── src/
│   │   ├── app/         # Redux store
│   │   ├── components/  # Reusable UI (products, chat, checkout, ...)
│   │   ├── features/    # Redux slices + API services per domain
│   │   ├── pages/       # Route pages (Home, Cart, Admin, Seller, ...)
│   │   ├── layouts/     # Page layouts
│   │   └── routes/      # Route definitions
│   └── vite.config.js
├── .env.example
└── package.json         # Root scripts (dev runs server + client)
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- MongoDB (local or Atlas)
- Cloudinary account (image hosting)
- Razorpay account (payments)
- SMTP credentials (e.g. Gmail app password) for emails

### Installation

```bash
git clone https://github.com/moohiit/e-com-shop.git
cd e-com-shop

# Install backend + frontend dependencies
npm install
npm install --prefix frontend
```

### Environment Variables

Create a `.env` file in the project root (see `.env.example`):

```env
PORT=5000
NODE_ENV=development
CLIENT_URL=http://localhost:5173
MONGO_URI=your_mongodb_uri
JWT_SECRET=your_jwt_secret

CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
CLOUDINARY_URL=your_cloudinary_url

RAZORPAY_KEY_ID=your_razorpay_key_id
RAZORPAY_KEY_SECRET=your_razorpay_key_secret

EMAIL_USER=your_email
EMAIL_PASS=your_email_app_password
CONTACT_EMAIL=your_contact_email
```

And `frontend/.env` (see `frontend/.env.example`):

```env
VITE_BACKEND_URL=http://localhost:5000
VITE_RAZORPAY_KEY_ID=your_razorpay_key_id
```

### Run

```bash
# Development: backend (nodemon) + frontend (Vite) together
npm run dev

# Production build
npm run build
npm start
```

Frontend runs at `http://localhost:5173`, API at `http://localhost:5000`.

---

## API Overview

All endpoints are prefixed with `/api`.

| Group | Base Path | Purpose |
|---|---|---|
| Auth | `/api/auth` | Register, login, logout, email verification, OTP password reset (rate-limited) |
| Users | `/api/user` | Profile management |
| Products | `/api/product` | CRUD, search/filter/sort, variants, low-stock, bulk stock, CSV bulk upload |
| Categories | `/api/category` | Hierarchical category management |
| Cart | `/api/cart` | Get, add, update, remove, clear, sync |
| Wishlist | `/api/wishlist` | Add, remove, list, clear |
| Addresses | `/api/addresses` | Address book CRUD + default |
| Orders | `/api/orders` | Create (Razorpay/COD), history, details, cancel items, invoice PDF |
| Seller Orders | `/api/seller-orders` | Per-item status management for sellers |
| Transactions | `/api/transactions` | Payment and seller transaction records |
| Reviews | `/api/reviews` | Review CRUD with pagination and sorting |
| Returns | `/api/returns` | Return requests, approval, refunds |
| Seller Applications | `/api/seller-applications` | Apply, review, approve/reject |
| Chat | `/api/chat` | Conversations, messages, unread counts (plus Socket.io events) |
| Uploads | `/api/upload` | Cloudinary image uploads |
| Admin | `/api/admin` | Stats, user/product/category management |

A detailed feature checklist lives in [FEATURES.md](FEATURES.md).

---

## Author

**Mohit Patel** — https://mohitpatel.org · GitHub [@moohiit](https://github.com/moohiit)

Live demo: https://shopease.mohitpatel.org/
