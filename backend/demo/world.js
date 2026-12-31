// Builds the sample store for the demo accounts and puts it back the way it
// started each time somebody begins a demo session.
//
// Two rules hold throughout:
//   - Only additions. Nothing that was in the store before (the owner's users,
//     products and categories) is edited or deleted. Demo orders cannot touch
//     them either: the demo shopper buys from the sample catalogue only
//     (see onlySampleProducts in guard.js).
//   - Safe to run again. Everything is found by a fixed key (an email or a
//     demoKey), so a second run creates nothing.
//
// A visitor waits for all of this after pressing a demo button, and most of
// that wait is the trips to the database. So whatever does not depend on an
// earlier answer is sent together, and the starting state is built in memory
// and written with one insert per collection.
import crypto from "crypto";
import mongoose from "mongoose";
import slugify from "slugify";
import cloudinary from "../config/cloudinary.js";
import User from "../models/User.js";
import Category from "../models/Category.js";
import Product from "../models/Product.js";
import Review from "../models/Review.js";
import Address from "../models/Address.js";
import Cart from "../models/Cart.js";
import Wishlist from "../models/Wishlist.js";
import Order from "../models/Order.js";
import SellerOrder from "../models/SellerOrder.js";
import Transaction from "../models/Transaction.js";
import SellerTransaction from "../models/SellerTransaction.js";
import Return from "../models/Return.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";
import SellerApplication from "../models/SellerApplication.js";
import DemoUpload from "../models/DemoUpload.js";
import { priceLines } from "../utils/pricing.js";
import { buildOrderDocuments, PAYMENT_COD, PAYMENT_ONLINE } from "../utils/placeOrder.js";
import { getDemoUserIds } from "./guard.js";
import {
  DEMO_ACCOUNTS,
  DEMO_PERSONAS,
  DEMO_ADDRESSES,
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_REVIEWS,
  DEMO_ORDERS,
  DEMO_WISHLIST,
  DEMO_SELLER_APPLICATIONS,
  DEMO_PAYMENT_PREFIX,
  photoUrl,
} from "./catalog.js";

const DAY = 24 * 60 * 60 * 1000;
const PEOPLE = { ...DEMO_ACCOUNTS, ...DEMO_PERSONAS };

const remoteImage = (kind, key, photo) => ({
  imageUrl: photoUrl(photo),
  publicId: `demo/remote/${kind}/${key}`,
});

const productFields = (def, sellerId, categories) => ({
  name: def.name,
  slug: slugify(def.name, { lower: true, strict: true }),
  description: def.description,
  brand: def.brand,
  basePrice: def.price,
  discountPercentage: def.discount,
  taxPercentage: def.tax,
  stock: def.stock,
  lowStockThreshold: 5,
  categories: [categories.get(def.category)._id],
  variants: [],
  isActive: true,
  isDemoDraft: false,
  seller: sellerId,
});

/**
 * Promise.all that waits for every promise before it fails, so nothing of a
 * failed reset is still being written when the next one starts.
 */
const settleAll = async (promises) => {
  const results = await Promise.allSettled(promises);
  const failed = results.find((result) => result.status === "rejected");
  if (failed) throw failed.reason;
  return results.map((result) => result.value);
};

/* ---------- Creating what is missing ---------- */

/**
 * What already exists: the accounts, the sample categories and the sample
 * products. The three reads do not depend on each other.
 */
const readCatalogue = () =>
  Promise.all([
    User.find({ email: { $in: Object.values(PEOPLE).map((p) => p.email) } }),
    Category.find({
      $or: [
        { demoKey: { $in: DEMO_CATEGORIES.map((c) => c.key) } },
        { slug: { $in: DEMO_CATEGORIES.map((c) => c.slug) } },
      ],
    }),
    Product.find({ demoKey: { $in: DEMO_PRODUCTS.map((p) => p.key) } }),
  ]);

const ensurePeople = async (found) => {
  const byEmail = new Map(found.map((u) => [u.email, u]));
  const people = {};
  let createdAny = false;

  for (const [key, def] of Object.entries(PEOPLE)) {
    let user = byEmail.get(def.email);
    if (user && !user.isDemo) {
      // Somebody registered this address before it was reserved. Leave their
      // account alone; the demo cannot start until the clash is sorted out.
      throw new Error(`${def.email} belongs to a regular account`);
    }
    if (!user) {
      user = await User.create({
        ...def,
        // Nobody knows this password: the only way in is the demo button.
        password: crypto.randomBytes(32).toString("hex"),
        isEmailVerified: true,
        isDemo: true,
      });
      createdAny = true;
    } else if (
      user.name !== def.name ||
      user.role !== def.role ||
      !user.isActive ||
      !user.isEmailVerified
    ) {
      // An admin edited or deactivated a demo account: put it back.
      user.name = def.name;
      user.role = def.role;
      user.isActive = true;
      user.isEmailVerified = true;
      await user.save();
    }
    people[key] = user;
  }

  // The response filter keeps a list of demo accounts; tell it about new ones.
  if (createdAny) await getDemoUserIds({ fresh: true });
  return people;
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const ensureCategories = async (found) => {
  const categories = new Map();

  for (const def of DEMO_CATEGORIES) {
    // A category of the owner's with the same slug or name is used as it is.
    let category =
      found.find((c) => c.demoKey === def.key) || found.find((c) => c.slug === def.slug);

    if (!category) {
      const parent = def.parent ? categories.get(def.parent) : null;
      try {
        category = await Category.create({
          name: def.name,
          slug: def.slug,
          parents: parent ? [parent._id] : [],
          ancestors: parent ? [...parent.ancestors, parent._id] : [],
          image: remoteImage("categories", def.key, def.photo),
          demoKey: def.key,
        });
      } catch (error) {
        if (error?.code !== 11000) throw error;
        category = await Category.findOne({
          $or: [
            { demoKey: def.key },
            { slug: def.slug },
            { name: new RegExp(`^\\s*${escapeRegex(def.name)}\\s*$`, "i") },
          ],
        });
        if (!category) throw error;
      }
    }
    categories.set(def.key, category);
  }
  return categories;
};

const ensureProducts = async (found, seller, categories) => {
  const products = new Map(found.map((p) => [p.demoKey, p]));

  const missing = DEMO_PRODUCTS.filter((def) => !products.has(def.key));
  if (missing.length > 0) {
    const created = await Product.insertMany(
      missing.map((def) => ({
        ...productFields(def, seller._id, categories),
        images: [remoteImage("products", def.key, def.photo)],
        demoKey: def.key,
      }))
    );
    for (const product of created) products.set(product.demoKey, product);
  }
  return products;
};

const ensureReviews = async (people, products) => {
  const personaIds = Object.keys(DEMO_PERSONAS).map((key) => people[key]._id);
  const existing = await Review.find({ user: { $in: personaIds } }).select("product user").lean();
  const have = new Set(existing.map((r) => `${r.product}:${r.user}`));

  const missing = DEMO_REVIEWS.map(([productKey, personaKey, rating, comment], index) => ({
    product: products.get(productKey)._id,
    user: people[personaKey]._id,
    rating,
    comment,
    // Spread over the past month, oldest first.
    createdAt: new Date(Date.now() - (30 - index) * DAY),
  })).filter((r) => !have.has(`${r.product}:${r.user}`));
  if (missing.length === 0) return;

  await Review.insertMany(missing, { ordered: false });
  // insertMany does not run the hook that keeps a product's rating up to date.
  const touched = new Map(missing.map((r) => [r.product.toString(), r.product]));
  await Promise.all([...touched.values()].map((id) => Review.calcAverageRating(id)));
};

const keyOf = (products, id) => {
  for (const [key, product] of products) if (product._id.toString() === id) return key;
  return null;
};

const ensureSellerApplications = async (people) => {
  const personaIds = Object.keys(DEMO_PERSONAS).map((key) => people[key]._id);
  if (await SellerApplication.exists({ user: { $in: personaIds } })) return;
  await SellerApplication.insertMany(
    DEMO_SELLER_APPLICATIONS.map(({ persona, ...rest }, index) => ({
      ...rest,
      user: people[persona]._id,
      ...(rest.status === "Pending"
        ? {}
        : { reviewedBy: people.admin._id, reviewedAt: new Date(Date.now() - DAY) }),
      createdAt: new Date(Date.now() - (index + 2) * DAY),
    }))
  );
};

/** The accounts and the catalogue: what everything else refers to. */
const ensureCatalogue = async () => {
  const [foundPeople, foundCategories, foundProducts] = await readCatalogue();
  const people = await ensurePeople(foundPeople);
  const categories = await ensureCategories(foundCategories);
  const products = await ensureProducts(foundProducts, people.seller, categories);
  return { people, categories, products };
};

/** The sample reviews and seller applications. Only ever added, never reset. */
const ensureExtras = ({ people, products }) =>
  settleAll([ensureReviews(people, products), ensureSellerApplications(people)]);

/**
 * Makes sure the demo accounts and the sample catalogue exist.
 * Returns { people, categories, products }, each keyed as in catalog.js.
 */
export const ensureDemoWorld = async () => {
  const world = await ensureCatalogue();
  await ensureExtras(world);
  return world;
};

/* ---------- Product photos ---------- */

/**
 * Whether sample photos can be copied into this app's own Cloudinary account.
 * DEMO_IMAGES=remote keeps them on the photo host (used by the local preview).
 */
export const canCopyImages = () => {
  if (process.env.DEMO_IMAGES === "remote") return false;
  const config = cloudinary.config() || {};
  return Boolean(config.cloud_name && config.api_key && config.api_secret);
};

const isOnOurCloudinary = (url) => {
  const { cloud_name: cloudName } = cloudinary.config() || {};
  return typeof url === "string" && url.startsWith(`https://res.cloudinary.com/${cloudName}/`);
};

const inBatches = async (items, size, work) => {
  for (let i = 0; i < items.length; i += size) {
    await Promise.all(items.slice(i, i + size).map(work));
  }
};

/**
 * Copies every sample photo that is still served by the photo host into
 * ecommerce/demo/ on Cloudinary and points the product or category at the
 * copy, so the store stops depending on the other host. A photo that cannot be
 * copied keeps its original address and is tried again another time.
 * Returns how many were copied.
 */
export const copyDemoImages = async () => {
  if (!canCopyImages()) return 0;
  let copied = 0;

  const copy = async (kind, key, photo) => {
    const result = await cloudinary.uploader.upload(photoUrl(photo), {
      public_id: `ecommerce/demo/${kind}/${key}`,
      overwrite: false,
      resource_type: "image",
    });
    if (!result?.secure_url || !result?.public_id) throw new Error("no URL returned");
    copied += 1;
    return { imageUrl: result.secure_url, publicId: result.public_id };
  };

  const report = (kind, key, error) =>
    console.error(`Demo photo not copied (${kind}/${key}):`, error?.message || error);

  const products = await Product.find({ demoKey: { $in: DEMO_PRODUCTS.map((p) => p.key) } })
    .select("demoKey images")
    .lean();
  const productJobs = DEMO_PRODUCTS.filter((def) => {
    const doc = products.find((p) => p.demoKey === def.key);
    return doc && !isOnOurCloudinary(doc.images?.[0]?.imageUrl);
  });
  await inBatches(productJobs, 4, async (def) => {
    try {
      const image = await copy("products", def.key, def.photo);
      await Product.updateOne({ demoKey: def.key }, { $set: { images: [image] } });
    } catch (error) {
      report("products", def.key, error);
    }
  });

  const categories = await Category.find({ demoKey: { $in: DEMO_CATEGORIES.map((c) => c.key) } })
    .select("demoKey image")
    .lean();
  const categoryJobs = DEMO_CATEGORIES.filter((def) => {
    const doc = categories.find((c) => c.demoKey === def.key);
    return doc && !isOnOurCloudinary(doc.image?.imageUrl);
  });
  await inBatches(categoryJobs, 4, async (def) => {
    try {
      const image = await copy("categories", def.key, def.photo);
      await Category.updateOne({ demoKey: def.key }, { $set: { image } });
    } catch (error) {
      report("categories", def.key, error);
    }
  });

  return copied;
};

const COPY_RETRY_MS = 10 * 60 * 1000;
let copyRunning = false;
let copyLastTried = 0;

/** Starts the photo copy in the background, at most once every ten minutes. */
const copyDemoImagesInBackground = () => {
  if (!canCopyImages() || copyRunning || Date.now() - copyLastTried < COPY_RETRY_MS) return;
  copyRunning = true;
  copyLastTried = Date.now();
  copyDemoImages()
    .then((copied) => {
      if (copied > 0) console.log(`Copied ${copied} demo photo(s) to Cloudinary`);
    })
    .catch((error) => console.error("Demo photo copy failed:", error.message))
    .finally(() => {
      copyRunning = false;
    });
};

/* ---------- Putting everything back ---------- */

const removeDemoUploads = async () => {
  const uploads = await DemoUpload.find().select("publicId").lean();
  if (uploads.length === 0) return;
  await Promise.allSettled(
    uploads.map((u) =>
      cloudinary.uploader.destroy(u.publicId, { invalidate: true, resource_type: "image" })
    )
  );
  await DemoUpload.deleteMany({ _id: { $in: uploads.map((u) => u._id) } });
};

/** What one item of a sample order looks like in the given state. */
const itemState = (spec, productKey, now) => {
  const at = (ago) => new Date(now - ago);
  const state = {};

  if (spec.state === "Shipped") {
    // A made-up courier booking, so the demo shows what the buyer sees.
    Object.assign(state, {
      orderStatus: "Shipped",
      shippedAt: at(24 * 60 * 60 * 1000),
      carrier: "Delhivery",
      trackingNumber: `DEMO-${productKey.slice(0, 6).toUpperCase()}`,
    });
  }
  if (spec.state === "Delivered") {
    Object.assign(state, {
      orderStatus: "Delivered",
      isDelivered: true,
      deliveredAt: at(spec.deliveredAgo),
    });
  }
  if (spec.state === "Cancelled") {
    Object.assign(state, {
      orderStatus: "Cancelled",
      isCancelled: true,
      cancelledAt: at(spec.cancelledAgo),
      cancellationReason: spec.cancellationReason,
    });
  }

  // A refunded return shows as a cancelled item, as it does after a seller
  // approves a real one (returnController.approveReturn).
  const returned = spec.returnRequest;
  if (returned?.status === "Refunded" && returned.product === productKey) {
    Object.assign(state, {
      orderStatus: "Cancelled",
      isCancelled: true,
      cancelledAt: at(returned.resolvedAgo),
      cancellationReason: `Return approved: ${returned.reason}`,
    });
  }
  return state;
};

/**
 * Builds one sample order in memory, with the same code a real checkout
 * builds its documents with, and moves it to the state the sample describes.
 * Saves nothing. `pricedFrom` maps a product id to the product as it will be
 * once the reset has restored it.
 */
const buildSampleOrder = (spec, world, pricedFrom, addresses, now) => {
  const { people, products } = world;
  const buyer = people[spec.buyer];
  const online = spec.payment === "online";
  const placedAt = new Date(now - spec.placedAgo);
  const productKey = (id) => keyOf(products, id.toString());

  const priced = priceLines(
    spec.items.map(([key, quantity]) => ({ product: products.get(key)._id.toString(), quantity })),
    pricedFrom
  );
  if (priced.error) throw new Error(`Sample order could not be priced: ${priced.error}`);

  const { order, sellerOrders, sellerTransactions, transaction } = buildOrderDocuments({
    user: buyer,
    priced,
    shippingAddress: addresses.get(spec.buyer),
    paymentMethod: online ? PAYMENT_ONLINE : PAYMENT_COD,
    payment: online
      ? { paymentId: `${DEMO_PAYMENT_PREFIX}${crypto.randomBytes(8).toString("hex")}` }
      : null,
  });

  // What was built is an order "placed now, processing". Move it to where the
  // sample says it is.
  const setItemStates = (items) => {
    for (const item of items) item.set(itemState(spec, productKey(item.product), now));
  };
  const dates = { createdAt: placedAt, updatedAt: placedAt };

  // Cash on delivery counts as paid once everything has been delivered.
  const delivered = spec.state === "Delivered";
  const paid = online
    ? { isPaid: true, paidAt: placedAt }
    : delivered
      ? { isPaid: true, paidAt: new Date(now - spec.deliveredAgo) }
      : {};

  setItemStates(order.orderItems);
  order.set({ ...paid, ...dates });
  for (const sellerOrder of sellerOrders) {
    setItemStates(sellerOrder.items);
    sellerOrder.set({ ...(online ? { isPaid: true, paidAt: placedAt } : {}), ...dates });
  }
  for (const payment of [transaction, ...sellerTransactions]) {
    if (payment) payment.set({ paymentTime: placedAt, ...dates });
  }

  let returnRequest = null;
  const returned = spec.returnRequest;
  if (returned) {
    const line = priced.lines.find((l) => productKey(l.product) === returned.product);
    const requestedAt = new Date(now - returned.requestedAgo);
    returnRequest = new Return({
      order: order._id,
      user: buyer._id,
      seller: line.seller,
      product: line.product,
      itemName: line.name,
      quantity: line.quantity,
      refundAmount: line.price * line.quantity,
      reason: returned.reason,
      status: returned.status,
      sellerNote: returned.sellerNote,
      ...(returned.status === "Refunded"
        ? {
            refundId: `demo_refund_${crypto.randomBytes(6).toString("hex")}`,
            resolvedAt: new Date(now - returned.resolvedAgo),
          }
        : {}),
      createdAt: requestedAt,
      updatedAt: requestedAt,
    });
  }

  return { order, sellerOrders, sellerTransactions, transaction, returnRequest };
};

const idsOf = (docs) => docs.map((doc) => doc._id);

/**
 * Wipes what visitors changed and restores the starting state: the sample
 * products' details and stock, and the demo accounts' carts, wishlists,
 * addresses, orders, returns and conversations. Products and uploads made by
 * the demo seller are deleted.
 */
export const resetDemoWorld = async (world) => {
  const { people, categories, products } = world;
  const demoUsers = Object.values(people).map((u) => u._id);
  const now = Date.now();

  // The starting state, built in memory first.

  // Sample products back to their listed details and stock, which also
  // returns whatever the wiped orders had taken. The copies in memory get the
  // same values now, because the sample orders are priced from them.
  const restored = new Map();
  for (const def of DEMO_PRODUCTS) {
    const product = products.get(def.key);
    product.set(productFields(def, people.seller._id, categories));
    restored.set(product._id.toString(), product);
  }

  const addresses = new Map(
    Object.keys(DEMO_ADDRESSES).map((key) => [key, new mongoose.Types.ObjectId()])
  );
  const addressDocs = Object.entries(DEMO_ADDRESSES).map(([key, address]) => ({
    ...address,
    _id: addresses.get(key),
    user: people[key]._id,
  }));

  const samples = DEMO_ORDERS.map((spec) => buildSampleOrder(spec, world, restored, addresses, now));
  const orders = samples.map((sample) => sample.order);
  const sellerOrders = samples.flatMap((sample) => sample.sellerOrders);
  const transactions = samples.map((sample) => sample.transaction).filter(Boolean);
  const sellerTransactions = samples.flatMap((sample) => sample.sellerTransactions);
  const returns = samples.map((sample) => sample.returnRequest).filter(Boolean);

  const wipeAndRestore = async () => {
    // Two rounds, each small enough for the connections the server keeps open
    // to the database (config/db.js). The first restores everything that is
    // not an order and, alongside, looks up what the second needs to know.
    const [oldSellerOrders, oldConversations] = await settleAll([
      SellerOrder.find({ user: { $in: demoUsers } }).distinct("_id"),
      Conversation.find({ participants: { $in: demoUsers } }).distinct("_id"),

      Cart.deleteMany({ user: { $in: demoUsers } }),
      Product.deleteMany({ seller: people.seller._id, isDemoDraft: true }),
      // Photos are left alone unless a product has lost all of them.
      Product.bulkWrite([
        ...DEMO_PRODUCTS.map((def) => ({
          updateOne: {
            filter: { demoKey: def.key },
            update: { $set: productFields(def, people.seller._id, categories) },
          },
        })),
        ...DEMO_PRODUCTS.map((def) => ({
          updateOne: {
            filter: { demoKey: def.key, "images.0": { $exists: false } },
            update: { $set: { images: [remoteImage("products", def.key, def.photo)] } },
          },
        })),
      ]),

      // A wishlist is one document per account, so the shopper's is
      // overwritten where it is and the other accounts' are removed.
      Wishlist.deleteMany({
        user: { $in: demoUsers.filter((id) => !id.equals(people.buyer._id)) },
      }),
      Wishlist.updateOne(
        { user: people.buyer._id },
        { $set: { products: DEMO_WISHLIST.map((key) => products.get(key)._id) } },
        { upsert: true }
      ),

      // Each delete here and below either names the old documents or leaves
      // out the new ones, so it does not matter which of a pair reaches the
      // database first.
      Address.deleteMany({ user: { $in: demoUsers }, _id: { $nin: [...addresses.values()] } }),
      Address.insertMany(addressDocs),
    ]);

    // Orders and chats: out with the old and in with the new, together.
    await settleAll([
      Order.deleteMany({ user: { $in: demoUsers }, _id: { $nin: idsOf(orders) } }),
      SellerOrder.deleteMany({ _id: { $in: oldSellerOrders } }),
      Transaction.deleteMany({ user: { $in: demoUsers }, _id: { $nin: idsOf(transactions) } }),
      SellerTransaction.deleteMany({ sellerOrder: { $in: oldSellerOrders } }),
      Return.deleteMany({ user: { $in: demoUsers }, _id: { $nin: idsOf(returns) } }),
      ...(oldConversations.length > 0
        ? [
            Message.deleteMany({ conversation: { $in: oldConversations } }),
            Conversation.deleteMany({ _id: { $in: oldConversations } }),
          ]
        : []),

      Order.insertMany(orders),
      SellerOrder.insertMany(sellerOrders),
      Transaction.insertMany(transactions),
      SellerTransaction.insertMany(sellerTransactions),
      Return.insertMany(returns),
    ]);
  };

  await settleAll([removeDemoUploads(), wipeAndRestore()]);
};

/* ---------- One at a time ---------- */

let queue = Promise.resolve();

/**
 * What the demo login calls: creates anything missing, resets, and returns the
 * world. Calls are run one after another, so two visitors arriving together
 * cannot interleave a reset.
 */
export const prepareDemoWorld = () => {
  const run = queue.then(async () => {
    const world = await ensureCatalogue();
    // The reset does not touch reviews or seller applications, so making sure
    // of those does not have to finish first.
    await settleAll([ensureExtras(world), resetDemoWorld(world)]);
    copyDemoImagesInBackground();
    return world;
  });
  queue = run.catch(() => {});
  return run;
};
