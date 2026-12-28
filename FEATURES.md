# E-Commerce Shop - Feature Tracker

> Last updated: 2026-12-28 | Sprints 1-8 done except the items marked "not built" below; demo accounts, hosted email and API tests added

---

## Completed Features

### Authentication & Authorization
- [x] User Registration with Email Verification
- [x] Login / Logout (User, Seller, Admin)
- [x] Forgot Password (OTP-based) + Reset Password
- [x] Role-Based Access Control (User / Seller / Admin). Sign-up can only create a user or a seller
- [x] JWT + Cookie Authentication

### Product Management
- [x] Product CRUD (create, edit, delete, toggle active). Delete is permanent; "toggle active" is the way to hide a product without losing it
- [x] Category Management (hierarchical, multi-parent)
- [x] Cloudinary Image Upload (single & multiple)
- [x] Auto-generated slug from product name
- [x] Price breakdown (base price, discount %, tax %)
- [x] Stock management

### Browsing & Discovery
- [x] Product Search (by product name)
- [x] Filtering by category, price range
- [x] Sorting (price asc/desc, popularity, newest)
- [x] Pagination

### Cart & Wishlist
- [x] Cart Management (Redux + localStorage)
- [x] Wishlist (Redux + localStorage)
- [x] Cart backend sync (model, API at `/api/cart`, syncs on login)

### Checkout & Payments
- [x] Multi-step Checkout (Address > Payment > Review)
- [x] Address Management (CRUD + default address)
- [x] Razorpay Payment Integration

### Orders
- [x] Order Creation & Order History
- [x] Order Details with item-level status
- [x] Seller Order Management (per-item status tracking)
- [x] Cancel individual order items

### Admin
- [x] Admin Dashboard with Stats (users, products, orders, revenue)
- [x] Admin User Management (list, edit, delete, toggle)
- [x] Admin Product & Category Management

### Reviews & Ratings (Sprint 1)
- [x] Review model with unique user+product constraint
- [x] Review API (CRUD, pagination, sorting)
- [x] Interactive star rating component
- [x] Submit/edit review form on Product Detail page
- [x] Review list with pagination and sort (latest/highest/lowest)
- [x] Auto-calculated average rating on Product model

### Order Emails & COD (Sprint 2)
- [x] Order confirmation email on order creation
- [x] Shipping status update email
- [x] Delivery confirmation email
- [x] Order cancellation email
- [x] Reusable HTML email templates (branded, responsive)
- [x] COD payment method (backend + improved checkout UI)
- [x] COD auto-marks order as paid when all items delivered

### Refunds & Returns (Sprint 3)
- [x] Razorpay refund integration (auto-refund on cancellation for paid orders)
- [x] Return request system (model, API, 7-day return window)
- [x] User: request return from order details with reason
- [x] Seller: view/approve/reject return requests (dedicated page)
- [x] Auto-refund on return approval + stock restoration
- [x] Return status tracking on order details (Pending/Approved/Rejected/Refunded)

### Seller & Admin Analytics (Sprint 4)
- [x] Seller Dashboard: stat cards (orders, revenue, products), revenue bar chart, order status pie chart, top products table
- [x] Admin Dashboard: stat cards with time filters (today/month/year/all), revenue+orders bar chart, user growth line chart, top products table
- [x] Backend aggregation pipelines for revenue trends, user growth, top products

### Inventory & Wishlist Sync (Sprint 5)
- [x] `lowStockThreshold` field on Product model with `isLowStock` virtual
- [x] Auto-hide out-of-stock products from public product listings
- [x] Low-stock alert section on seller dashboard
- [x] Inventory management page for sellers (low-stock tab + all products tab)
- [x] Bulk stock update API and UI (edit multiple products, save at once)
- [x] Low-stock and bulk-stock API endpoints (`/product/low-stock`, `/product/bulk-stock`)
- [x] Wishlist backend model and API (`/api/wishlist` — add, remove, list, clear)
- [x] Frontend wishlist syncs with backend when logged in, falls back to localStorage for guests
- [x] ProductDetail and Wishlist page updated for backend sync
- [x] Cart backend model and API (`/api/cart` — get, add, update, remove, clear, sync)
- [x] Frontend cart syncs with backend on login, localStorage fallback for guests

### Invoice PDF & Seller Registration (Sprint 6)
- [x] Order invoice PDF generation with pdfkit (items, prices, taxes, address, branded layout)
- [x] Download invoice button on order details page (for paid orders)
- [x] Seller application model (business name, type, address, phone, GST, status)
- [x] Seller application API (submit, view my apps, admin list/review)
- [x] Public seller application page at `/sell-on-shopease`
- [x] Admin seller application review page with approve/reject + notes
- [x] Auto-upgrade user role to seller on approval
- [x] Email notification on application approval/rejection

### Product Variants, Bulk Upload & Discovery (Sprint 7)
- [x] Product variants schema (name/options with priceAdjustment and stock per option)
- [x] Variant selection UI on product detail page with price adjustment display
- [ ] Variant-aware cart and checkout: **not built**. The option picked on the product page is not kept in the cart, the order or the price, and option stock is not reduced
- [x] CSV bulk upload endpoint with validation and category name resolution
- [x] Bulk upload UI with template download, results display, error reporting
- [x] Recently viewed products tracked in localStorage, shown on homepage
- [x] Related products API (same category) + section on product detail page

### Chat, Docker & CI/CD (Sprint 8)
- [x] Real-time chat with Socket.io (Conversation + Message models)
- [x] Chat backend: create/list conversations, send/get messages, unread counts
- [x] Socket.io: join rooms, typing indicators, real-time message delivery
- [x] Chat UI: conversation list, chat window with auto-scroll, typing indicator
- [x] "Chat with Seller" button on product detail page
- [x] Accessible at `/chat` for users, sellers, and admins
- [ ] Dockerfile + docker-compose: **not built** (the site runs as one Render web service)
- [x] GitHub Actions CI pipeline (API tests, frontend lint, frontend build)

### Demo Accounts, Hosting & Tests (December 2026)
- [x] One-click shopper, seller and admin demo accounts on the login page, with a sample catalogue (categories, products, reviews, orders in every state) created on first use
- [x] Sample data is reset on every demo login; demo accounts are restricted (no profile or password changes, no public text, read-only admin) and never see real customers' personal details
- [x] Razorpay test card and test UPI ID shown at the payment step while test keys are in use
- [x] Email through the Resend HTTPS API when hosted (Render blocks SMTP), SMTP fallback for local development
- [x] Health routes (`/healthz`, `/api/health`) and an optional keep-alive loop
- [x] Open Graph / Twitter share tags, share image and favicon
- [x] Backend API tests (Vitest + Supertest + in-memory MongoDB)

### Other
- [x] Contact Form with Email
- [x] Dark Mode
- [x] Responsive Design
- [x] RTK Query API caching

---

## Remaining Features (To Implement)

### Completed High Priority

- [x] ~~**1. Product Reviews & Ratings UI**~~ — Sprint 1
- [x] ~~**2. Payment Refunds**~~ — Sprint 3
- [x] ~~**3. Return/Exchange (RMA) System**~~ — Sprint 3
- [x] ~~**4. Order Status Email Notifications**~~ — Sprint 2

### Completed Medium Priority

- [x] ~~**6. Seller Dashboard Analytics**~~ — Sprint 4
- [x] ~~**7. Admin Analytics & Reports**~~ — Sprint 4
- [x] ~~**8. Inventory Management**~~ — Sprint 5
- [x] ~~**9. Wishlist Backend Sync**~~ — Sprint 5
- [x] ~~**10. COD (Cash on Delivery)**~~ — Sprint 2

### Completed Medium/Lower Priority

- [x] ~~**11. Order Invoice/Receipt PDF**~~ — Sprint 6
- [x] ~~**13. Seller Registration & Verification**~~ — Sprint 6

### Completed Lower Priority

- [ ] **14. Product Variants** — Sprint 7 built the schema and the picker on the product page only (see above)
- [x] ~~**15. Bulk Product Upload (CSV)**~~ — Sprint 7
- [x] ~~**16. Recently Viewed Products**~~ — Sprint 7
- [x] ~~**17. Related/Recommended Products**~~ — Sprint 7

### All Features Complete

- [x] ~~**18. Live Chat / Customer Support**~~ — Sprint 8
- [x] ~~**20. Deployment Setup (CI/CD)**~~ — Sprint 8 (Docker was planned and not built)
- [x] **19. Tests** — backend API tests added December 2026; frontend component tests and end-to-end tests are not built

---

## Progress Summary

| Category         | Count |
|------------------|-------|
| Completed        | 38 features |
| Partially Done   | 2 (product variants stop at the product page; seller earnings have an API and no page) |
| Not built        | Docker setup, frontend and end-to-end tests, admin pages for orders, returns and payments |

---

## Notes

- Feature #5 (Coupon/Discount Codes) and #12 (Push/In-App Notifications) are intentionally excluded from scope.
- Numbering matches the original planning list for reference continuity (5 and 12 are skipped).
- Check off features and move them to the "Completed" section as they are implemented.
