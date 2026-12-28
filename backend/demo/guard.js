// What a shared demo account may do, and what it may see.
//
// Anyone can sign in to the three demo accounts with one click, so they are
// treated as public:
//   1. Writes are refused unless the route is on the short list below.
//   2. Every JSON response is filtered, so that personal details of real
//      customers (who sign up and order in the same store) never reach a
//      demo session.
// Both are applied in `protect` (middleware/authMiddleware.js), which every
// signed-in route passes through. A route added later is therefore closed to
// demo accounts until it is listed here.
import crypto from "crypto";
import User from "../models/User.js";
import Product from "../models/Product.js";

export const DEMO_REFUSAL = {
  success: false,
  code: "DEMO_RESTRICTED",
  message: "That's switched off in the demo. Create a free account to try it.",
};

export const refuseDemo = (res) => res.status(403).json(DEMO_REFUSAL);

/* ---------- What a demo shopper may buy ---------- */

export const DEMO_ORDER_REFUSAL = {
  success: false,
  code: "DEMO_RESTRICTED",
  message:
    "The demo can only order the sample products. Remove the others from your cart, or create a free account to buy them.",
};

/**
 * Whether every one of these products belongs to the sample catalogue. A demo
 * order for anybody else's product would put a phantom order in a real
 * seller's list and take their stock, so it is refused.
 */
export const onlySampleProducts = async (productIds) => {
  const found = await Product.countDocuments({
    _id: { $in: productIds },
    demoKey: { $type: "string" },
  });
  return found === productIds.length;
};

/**
 * Demo checkouts may use Razorpay only while it runs on test keys. A demo
 * order is wiped at the next demo login, so it must never take real money.
 */
export const razorpayIsInTestMode = () =>
  String(process.env.RAZORPAY_KEY_ID || "").startsWith("rzp_test_");

/* ---------- 1. Writes a demo account may make ---------- */

// "METHOD /path", where :id stands for one path segment.
const ALLOWED_WRITES = {
  // Shopper: cart, wishlist, addresses, checkout, cancelling and returning.
  user: [
    "POST /api/cart",
    "DELETE /api/cart",
    "PUT /api/cart/sync",
    "PUT /api/cart/:id",
    "DELETE /api/cart/:id",
    "POST /api/wishlist",
    "DELETE /api/wishlist",
    "DELETE /api/wishlist/:id",
    "POST /api/addresses",
    "PUT /api/addresses/:id",
    "DELETE /api/addresses/:id",
    "PATCH /api/addresses/:id/default",
    "POST /api/orders",
    "PUT /api/orders/:id/cancel-item",
    "POST /api/transactions/initiate",
    "POST /api/transactions/verify-and-create",
    "POST /api/returns",
    "POST /api/chat/conversations",
    "POST /api/chat/messages",
  ],
  // Seller: its own hidden draft products, and the sample orders and returns.
  // The controllers narrow these further (drafts only, demo buyers only).
  seller: [
    "POST /api/product",
    "PUT /api/product/bulk-stock",
    "PUT /api/product/:id",
    "DELETE /api/product/:id",
    "PATCH /api/product/toggle/:id",
    "POST /api/upload/single",
    "POST /api/upload/multiple",
    "PUT /api/seller-orders/:id/item-status",
    "PUT /api/seller-orders/:id/cancel-item",
    "PUT /api/returns/:id/approve",
    "PUT /api/returns/:id/reject",
    "POST /api/chat/conversations",
    "POST /api/chat/messages",
  ],
  // Admin: read only.
  admin: [],
};

const toMatcher = (rule) => {
  const [method, route] = rule.split(" ");
  const pattern = route
    .split("/")
    .map((part) => (part.startsWith(":") ? "[^/]+" : part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")))
    .join("/");
  return { method, pattern: new RegExp(`^${pattern}/?$`) };
};

const MATCHERS = Object.fromEntries(
  Object.entries(ALLOWED_WRITES).map(([role, rules]) => [role, rules.map(toMatcher)])
);

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** Whether a demo account with this role may make this request. */
export const demoMayRequest = (role, method, url) => {
  if (READ_METHODS.has(method)) return true;
  const path = url.split("?")[0];
  return (MATCHERS[role] || []).some((m) => m.method === method && m.pattern.test(path));
};

/* ---------- 2. What a demo account may see ---------- */

const CACHE_MS = 5 * 60 * 1000;
let demoIds = null;
let demoIdsLoadedAt = 0;

/** The ids of every demo account, as strings. Cached for a few minutes. */
export const getDemoUserIds = async ({ fresh = false } = {}) => {
  if (!fresh && demoIds && Date.now() - demoIdsLoadedAt < CACHE_MS) return demoIds;
  const users = await User.find({ isDemo: true }).select("_id").lean();
  demoIds = new Set(users.map((u) => u._id.toString()));
  demoIdsLoadedAt = Date.now();
  return demoIds;
};

export const forgetDemoUserIds = () => {
  demoIds = null;
};

/** Whether this user id belongs to a demo account. */
export const isDemoUserId = async (id) => (await getDemoUserIds()).has(String(id));

export const MASK = {
  name: "Private account",
  email: "hidden@private.invalid",
  text: "Hidden in the demo",
  digits: "••••••••••",
};

// Never sent to a demo session, whoever they belong to.
const SECRET_USER_FIELDS = [
  "password",
  "otp",
  "otpExpires",
  "otpAttempts",
  "emailVerificationToken",
  "emailVerificationExpires",
];

// Keys under which the API returns a person, sometimes without an email,
// or just a person's id.
const PERSON_KEYS = new Set([
  "user",
  "seller",
  "sender",
  "reviewedBy",
  "participants",
  "buyer",
  "readBy",
]);

// A real person's id is replaced too. Public pages (a review, a product's
// "sold by") show ids next to names, so an untouched id in a masked order
// would give the name straight back. The stand-in is the same every time
// within one run of the server, which keeps lists and links consistent, and
// it cannot be turned back into the id.
const PSEUDONYM_KEY = crypto.randomBytes(32);
const OBJECT_ID = /^[a-f\d]{24}$/i;
const pseudonym = (id) =>
  crypto.createHmac("sha256", PSEUDONYM_KEY).update(id).digest("hex").slice(0, 24);

const idOf = (value) => {
  if (typeof value === "string") return value;
  if (value && typeof value === "object") {
    if (typeof value._id === "string") return value._id;
    if (typeof value.id === "string") return value.id;
  }
  return null;
};

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

const looksLikePayment = (node) => "paymentId" in node;
const looksLikeApplication = (node) => "businessName" in node && "businessAddress" in node;
const looksLikeAddress = (node) => typeof node.fullName === "string" && "mobileNumber" in node;
const looksLikePerson = (node, key) =>
  !looksLikePayment(node) &&
  !looksLikeApplication(node) &&
  !looksLikeAddress(node) &&
  (typeof node.email === "string" || (PERSON_KEYS.has(key) && typeof node.name === "string"));

const setIfPresent = (node, field, value) => {
  if (node[field] !== undefined && node[field] !== null && node[field] !== "") node[field] = value;
};

/**
 * Walks a JSON value and hides the personal details of everyone who is not a
 * demo account. `ownerId` is the person the surrounding object belongs to
 * (its `user`), which is how an address inside an order is attributed. When
 * the owner cannot be told, the details are hidden.
 */
const walk = (node, ids, ownerId, key) => {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, ids, ownerId, key);
    return;
  }
  if (!isObject(node)) return;

  const isDemo = (id) => typeof id === "string" && ids.has(id);

  if (looksLikePerson(node, key)) {
    for (const field of SECRET_USER_FIELDS) delete node[field];
    if (!isDemo(idOf(node))) {
      for (const field of ["_id", "id"]) {
        if (typeof node[field] === "string") node[field] = pseudonym(node[field]);
      }
      setIfPresent(node, "name", MASK.name);
      setIfPresent(node, "email", MASK.email);
      setIfPresent(node, "phone", MASK.digits);
      setIfPresent(node, "mobileNumber", MASK.digits);
      delete node.avatar;
    }
    return;
  }

  // From here down, things belong to this object's `user` when it has one.
  const owner = "user" in node ? idOf(node.user) : ownerId;
  const ownerIsDemo = isDemo(owner);

  if (looksLikeAddress(node) && !ownerIsDemo) {
    node.fullName = MASK.name;
    node.mobileNumber = MASK.digits;
    setIfPresent(node, "flatOrBuilding", MASK.text);
    setIfPresent(node, "locality", MASK.text);
    setIfPresent(node, "landmark", MASK.text);
    setIfPresent(node, "pincode", "••••••");
  }

  if (looksLikePayment(node) && !ownerIsDemo) {
    setIfPresent(node, "email", MASK.email);
    setIfPresent(node, "paymentId", MASK.text);
    delete node.rawResponse;
  }

  if (looksLikeApplication(node) && !ownerIsDemo) {
    node.businessName = MASK.text;
    node.businessAddress = MASK.text;
    setIfPresent(node, "phone", MASK.digits);
    setIfPresent(node, "gstNumber", MASK.text);
    setIfPresent(node, "description", MASK.text);
  }

  const hideId = (value) =>
    typeof value === "string" && OBJECT_ID.test(value) && !ids.has(value) ? pseudonym(value) : value;

  for (const [childKey, child] of Object.entries(node)) {
    if (PERSON_KEYS.has(childKey)) {
      // A bare id (or a list of them) where a person would be.
      if (typeof child === "string") node[childKey] = hideId(child);
      else if (Array.isArray(child)) node[childKey] = child.map(hideId);
    }
    if (child && typeof child === "object") walk(node[childKey], ids, owner, childKey);
  }
};

/** A copy of `body` that is safe to send to a demo session. */
export const maskForDemo = (body, ids) => {
  if (body === null || typeof body !== "object") return body;
  // Through JSON first: Mongoose documents become the plain objects that
  // res.json would have sent anyway.
  const plain = JSON.parse(JSON.stringify(body));
  walk(plain, ids, null, null);
  return plain;
};

/**
 * Applies both rules to a request from a demo account. Returns false when the
 * request was refused (the response has been sent).
 */
export const applyDemoRules = async (req, res) => {
  if (!demoMayRequest(req.user.role, req.method, req.originalUrl)) {
    refuseDemo(res);
    return false;
  }
  const ids = await getDemoUserIds();
  const sendJson = res.json.bind(res);
  res.json = (body) => sendJson(maskForDemo(body, ids));
  return true;
};
