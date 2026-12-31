// /sitemap.xml: the public pages and every product on sale, for search engines.
// Built from the database at most once an hour.
import Product from "../models/Product.js";

const STATIC_PATHS = [
  ["/", "daily", "1.0"],
  ["/products", "daily", "0.9"],
  ["/about", "monthly", "0.4"],
  ["/contact", "monthly", "0.3"],
  ["/faqs", "monthly", "0.3"],
  ["/shipping", "monthly", "0.3"],
  ["/returns", "monthly", "0.3"],
  ["/terms", "yearly", "0.2"],
  ["/privacy", "yearly", "0.2"],
  ["/sell-on-shopease", "monthly", "0.4"],
];
const MAX_PRODUCTS = 5000;
const CACHE_MS = 60 * 60 * 1000;

let cached = null;
let cachedAt = 0;

const siteUrl = () => (process.env.CLIENT_URL || "https://shopease.mohitpatel.org").replace(/\/$/, "");
const xmlEscape = (s) => String(s).replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const buildSitemap = async () => {
  if (cached && Date.now() - cachedAt < CACHE_MS) return cached;
  const base = siteUrl();
  // Hidden demo drafts are left out by the Product model itself.
  const products = await Product.find({ isActive: true })
    .select("_id updatedAt")
    .sort({ updatedAt: -1 })
    .limit(MAX_PRODUCTS)
    .lean();

  const urls = [
    ...STATIC_PATHS.map(
      ([path, changefreq, priority]) =>
        `<url><loc>${xmlEscape(base + path)}</loc><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`
    ),
    ...products.map(
      (p) =>
        `<url><loc>${xmlEscape(`${base}/product/${p._id}`)}</loc>${
          p.updatedAt ? `<lastmod>${new Date(p.updatedAt).toISOString().slice(0, 10)}</lastmod>` : ""
        }<changefreq>weekly</changefreq><priority>0.7</priority></url>`
    ),
  ];
  cached = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join("\n")}\n</urlset>\n`;
  cachedAt = Date.now();
  return cached;
};

export const forgetSitemap = () => {
  cached = null;
};
