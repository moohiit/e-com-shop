// The sample store that the demo accounts live in: categories, products,
// people, reviews and the orders every demo session starts from. Data only;
// backend/demo/world.js turns it into database documents.
//
// Photos: every image below is a free photo from Unsplash
// (https://images.unsplash.com/photo-<id>). The Unsplash License
// (https://unsplash.com/license, read 2026-12-28) grants "an irrevocable,
// nonexclusive, worldwide copyright license to download, copy, modify,
// distribute, perform, and use images from Unsplash for free, including for
// commercial purposes, without permission from or attributing the photographer
// or Unsplash". Unsplash+ photos have a different licence and are served from
// plus.unsplash.com; none is used here. Brand names and product details are
// made up.

// ".invalid" is reserved (RFC 2606): mail to it can never be delivered.
export const DEMO_EMAIL_DOMAIN = "demo.invalid";

/** Payment ids of the sample orders start with this; no gateway knows them. */
export const DEMO_PAYMENT_PREFIX = "demo_pay_";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** A square crop of an Unsplash photo, small enough for a product card. */
export const photoUrl = (id) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=800&h=800&q=75`;

/* ---------- People ---------- */

// The three accounts a visitor can enter with one click.
export const DEMO_ACCOUNTS = {
  buyer: { name: "Demo Shopper", email: `buyer@${DEMO_EMAIL_DOMAIN}`, role: "user" },
  seller: { name: "Demo Seller", email: `seller@${DEMO_EMAIL_DOMAIN}`, role: "seller" },
  admin: { name: "Demo Admin", email: `admin@${DEMO_EMAIL_DOMAIN}`, role: "admin" },
};

// Made-up customers. Nobody can log in as them; they exist so that products
// have reviews and the dashboards have more than one buyer.
export const DEMO_PERSONAS = {
  asha: { name: "Asha K.", email: `asha@${DEMO_EMAIL_DOMAIN}`, role: "user" },
  rohan: { name: "Rohan M.", email: `rohan@${DEMO_EMAIL_DOMAIN}`, role: "user" },
  meera: { name: "Meera S.", email: `meera@${DEMO_EMAIL_DOMAIN}`, role: "user" },
};

export const DEMO_ADDRESSES = {
  buyer: {
    fullName: "Demo Shopper",
    mobileNumber: "9000000000",
    flatOrBuilding: "Flat 12, Sample Residency",
    locality: "MG Road",
    landmark: "Near the metro station",
    city: "Bengaluru",
    state: "Karnataka",
    pincode: "560001",
    country: "India",
    addressType: "home",
    isDefault: true,
  },
  asha: {
    fullName: "Asha K.",
    mobileNumber: "9000000001",
    flatOrBuilding: "House 4, Sample Lane",
    locality: "Koregaon Park",
    city: "Pune",
    state: "Maharashtra",
    pincode: "411001",
    country: "India",
    addressType: "home",
    isDefault: true,
  },
  rohan: {
    fullName: "Rohan M.",
    mobileNumber: "9000000002",
    flatOrBuilding: "Tower B, Sample Heights",
    locality: "Sector 62",
    city: "Noida",
    state: "Uttar Pradesh",
    pincode: "201301",
    country: "India",
    addressType: "office",
    isDefault: true,
  },
  meera: {
    fullName: "Meera S.",
    mobileNumber: "9000000003",
    flatOrBuilding: "No. 7, Sample Street",
    locality: "Adyar",
    city: "Chennai",
    state: "Tamil Nadu",
    pincode: "600020",
    country: "India",
    addressType: "home",
    isDefault: true,
  },
};

/* ---------- Categories ---------- */
// `parent` is the key of another entry. Parents come before their children.

export const DEMO_CATEGORIES = [
  { key: "electronics", name: "Electronics", slug: "electronics", photo: "1498049794561-7780e7231661" },
  { key: "audio", name: "Audio", slug: "audio", parent: "electronics", photo: "1484704849700-f032a568e944" },
  { key: "computers", name: "Computers & Accessories", slug: "computers-accessories", parent: "electronics", photo: "1541140532154-b024d705b90a" },
  { key: "wearables", name: "Wearables", slug: "wearables", parent: "electronics", photo: "1579586337278-3befd40fd17a" },

  { key: "fashion", name: "Fashion", slug: "fashion", photo: "1445205170230-053b83016050" },
  { key: "clothing", name: "Clothing", slug: "clothing", parent: "fashion", photo: "1441986300917-64674bd600d8" },
  { key: "footwear", name: "Footwear", slug: "footwear", parent: "fashion", photo: "1525966222134-fcfa99b8ae77" },
  { key: "bags", name: "Bags & Accessories", slug: "bags-accessories", parent: "fashion", photo: "1553062407-98eeb64c6a62" },

  { key: "home", name: "Home & Kitchen", slug: "home-kitchen", photo: "1484101403633-562f891dc89a" },
  { key: "decor", name: "Decor & Lighting", slug: "decor-lighting", parent: "home", photo: "1586023492125-27b2c045efd7" },
  { key: "kitchen", name: "Kitchen & Dining", slug: "kitchen-dining", parent: "home", photo: "1495474472287-4d71bcdd2085" },

  { key: "beauty", name: "Beauty & Personal Care", slug: "beauty-personal-care", photo: "1596462502278-27bfdc403348" },
  { key: "sports", name: "Sports & Fitness", slug: "sports-fitness", photo: "1461896836934-ffe607ba8211" },
  { key: "books", name: "Books & Stationery", slug: "books-stationery", photo: "1507842217343-583bb7270b66" },
];

/* ---------- Products ---------- */
// Prices are in rupees. `discount` and `tax` are percentages; the price a
// buyer pays is worked out by the Product model, as for any other product.

export const DEMO_PRODUCTS = [
  // Electronics > Audio
  {
    key: "aurora-headphones",
    name: "Aurora Wireless Over-Ear Headphones",
    brand: "Auralis",
    category: "audio",
    price: 4999, discount: 20, tax: 18, stock: 34,
    photo: "1505740420928-5e560c06d30e",
    description:
      "Bluetooth 5.3 over-ear headphones with 40 mm drivers, active noise cancellation and up to 30 hours of playback on one charge. They fold flat and come with a carry pouch and a 3.5 mm cable for wired listening.",
  },
  {
    key: "drift-earbuds",
    name: "Drift True Wireless Earbuds",
    brand: "Auralis",
    category: "audio",
    price: 2499, discount: 15, tax: 18, stock: 58,
    photo: "1590658268037-6bf12165a8df",
    description:
      "Lightweight in-ear buds with touch controls, two microphones for calls and IPX4 sweat resistance. The pocket case adds three full charges, for about 24 hours of listening in total.",
  },

  // Electronics > Computers & Accessories
  {
    key: "slate-ultrabook",
    name: "Slate 14 Ultrabook Laptop",
    brand: "Voltix",
    category: "computers",
    price: 62990, discount: 10, tax: 18, stock: 9,
    photo: "1496181133206-80ce9b88a853",
    description:
      "A 14-inch aluminium laptop that weighs 1.3 kg. 16 GB memory, a 512 GB SSD, a backlit keyboard and a battery that lasts a working day. Two USB-C ports, one USB-A port and HDMI.",
  },
  {
    key: "slim-keyboard",
    name: "Slim Wireless Keyboard",
    brand: "Voltix",
    category: "computers",
    price: 2299, discount: 10, tax: 18, stock: 41,
    photo: "1587829741301-dc798b83add3",
    description:
      "A full-size low-profile keyboard with quiet scissor keys. It pairs with up to three devices over Bluetooth and charges over USB-C, with about three months between charges.",
  },
  {
    key: "ergo-mouse",
    name: "Ergo Wireless Mouse",
    brand: "Voltix",
    category: "computers",
    price: 1299, discount: 25, tax: 18, stock: 73,
    photo: "1615663245857-ac93bb7c39e7",
    description:
      "A contoured mouse with silent clicks, a 4000 DPI sensor that tracks on glass and two programmable side buttons. Works over Bluetooth or the included USB receiver.",
  },

  // Electronics > Wearables
  {
    key: "pulse-smartwatch",
    name: "Pulse Smart Watch",
    brand: "Voltix",
    category: "wearables",
    price: 6999, discount: 30, tax: 18, stock: 22,
    photo: "1546868871-7041f2a55e12",
    description:
      "A 1.8-inch AMOLED watch with heart-rate and sleep tracking, built-in GPS and 5 ATM water resistance. Takes calls from the wrist and runs for about seven days per charge.",
  },
  {
    key: "fit-band",
    name: "Fit Band Activity Tracker",
    brand: "Voltix",
    category: "wearables",
    price: 1999, discount: 10, tax: 18, stock: 4,
    photo: "1523275335684-37898b6baf30",
    description:
      "A slim band that counts steps, tracks workouts and sleep, and shows notifications. The soft silicone strap is comfortable overnight and the battery lasts two weeks.",
  },

  // Fashion > Clothing
  {
    key: "cotton-tee",
    name: "Classic Cotton Crew T-Shirt",
    brand: "Loomwell",
    category: "clothing",
    price: 599, discount: 0, tax: 5, stock: 120,
    photo: "1521572163474-6864f9cf17ab",
    description:
      "A regular-fit crew neck in 180 GSM combed cotton. Pre-shrunk, with a ribbed collar that keeps its shape wash after wash.",
  },
  {
    key: "stretch-jeans",
    name: "Slim Fit Stretch Jeans",
    brand: "Loomwell",
    category: "clothing",
    price: 1899, discount: 20, tax: 12, stock: 46,
    photo: "1542272604-787c3835535d",
    description:
      "Mid-rise slim jeans in a cotton blend with a little stretch, so they move with you. Five pockets, a zip fly and a wash that fades well.",
  },
  {
    key: "biker-jacket",
    name: "Biker Faux Leather Jacket",
    brand: "Loomwell",
    category: "clothing",
    price: 4499, discount: 35, tax: 12, stock: 12,
    photo: "1551028719-00167b16eac5",
    description:
      "A classic asymmetric-zip biker jacket in soft faux leather with a quilted lining, zipped cuffs and three outer pockets.",
  },
  {
    key: "fleece-hoodie",
    name: "Everyday Fleece Hoodie",
    brand: "Loomwell",
    category: "clothing",
    price: 1499, discount: 10, tax: 12, stock: 38,
    photo: "1556821840-3a63f95609a7",
    description:
      "A brushed-fleece pullover hoodie with a lined hood, a kangaroo pocket and ribbed cuffs. Warm without being heavy.",
  },

  // Fashion > Footwear
  {
    key: "court-sneakers",
    name: "Court Canvas Sneakers",
    brand: "Stridewell",
    category: "footwear",
    price: 1799, discount: 15, tax: 12, stock: 31,
    photo: "1525966222134-fcfa99b8ae77",
    description:
      "Low-top canvas sneakers on a vulcanised rubber sole, with a padded collar and a cushioned insole that can be taken out.",
  },
  {
    key: "heritage-boots",
    name: "Heritage Leather Boots",
    brand: "Stridewell",
    category: "footwear",
    price: 5499, discount: 25, tax: 18, stock: 5,
    photo: "1608256246200-53e635b5b65f",
    description:
      "Lace-up ankle boots in full-grain leather with a stitched welt and a grippy rubber sole. They soften and darken with wear.",
  },
  {
    key: "trail-sneakers",
    name: "Trail Runner Sneakers",
    brand: "Stridewell",
    category: "footwear",
    price: 3299, discount: 20, tax: 18, stock: 19,
    photo: "1560769629-975ec94e6a86",
    description:
      "Chunky-soled runners with a breathable mesh upper, a cushioned midsole and deep lugs for grip on loose ground.",
  },

  // Fashion > Bags & Accessories
  {
    key: "commuter-backpack",
    name: "Commuter Backpack 22 L",
    brand: "Carrywell",
    category: "bags",
    price: 2199, discount: 15, tax: 18, stock: 44,
    photo: "1553062407-98eeb64c6a62",
    description:
      "A water-resistant daypack with a padded sleeve for a 15-inch laptop, a hidden back pocket and a strap that slides over a suitcase handle.",
  },
  {
    key: "scarlet-handbag",
    name: "Scarlet Top-Handle Handbag",
    brand: "Carrywell",
    category: "bags",
    price: 3999, discount: 10, tax: 18, stock: 6,
    photo: "1584917865442-de89df76afd3",
    description:
      "A structured handbag with a top handle, a detachable shoulder strap and a metal clasp. Two compartments and a zipped inner pocket.",
  },
  {
    key: "round-sunglasses",
    name: "Round Metal Sunglasses",
    brand: "Carrywell",
    category: "bags",
    price: 1499, discount: 30, tax: 18, stock: 52,
    photo: "1511499767150-a48a237f0083",
    description:
      "Round wire-frame sunglasses with UV400 lenses and adjustable nose pads. A hard case and a cleaning cloth are included.",
  },
  {
    key: "bifold-wallet",
    name: "Bifold Leather Wallet",
    brand: "Carrywell",
    category: "bags",
    price: 999, discount: 0, tax: 18, stock: 65,
    photo: "1627123424574-724758594e93",
    description:
      "A slim bifold in vegetable-tanned leather with six card slots, two note sections and RFID-blocking lining.",
  },
  {
    key: "minimal-watch",
    name: "Minimal Analog Watch",
    brand: "Carrywell",
    category: "bags",
    price: 3499, discount: 20, tax: 18, stock: 15,
    photo: "1524592094714-0f0654e20314",
    description:
      "A 40 mm quartz watch with a clean white dial, a rose-gold case and a suede strap that swaps without tools. Water resistant to 3 ATM.",
  },

  // Home & Kitchen > Decor & Lighting
  {
    key: "desk-lamp",
    name: "Arc Metal Desk Lamp",
    brand: "Hearthly",
    category: "decor",
    price: 1899, discount: 10, tax: 18, stock: 29,
    photo: "1507473885765-e6ed057f782c",
    description:
      "A matte-grey metal lamp with an adjustable head and a weighted base. Takes a standard E27 bulb; a warm LED bulb is included.",
  },
  {
    key: "accent-chair",
    name: "Tufted Accent Chair",
    brand: "Hearthly",
    category: "decor",
    price: 8999, discount: 15, tax: 18, stock: 7,
    photo: "1567538096630-e0c55bd6374c",
    description:
      "A button-tufted armchair in off-white fabric on solid wood legs. Arrives assembled except for the legs, which screw in by hand.",
  },
  {
    key: "succulent-pot",
    name: "Succulent in Ceramic Pot",
    brand: "Hearthly",
    category: "decor",
    price: 449, discount: 0, tax: 5, stock: 80,
    photo: "1485955900006-10f4d324d411",
    description:
      "A hardy succulent in a glazed 10 cm pot with a drainage hole. Wants bright light and a little water every two weeks.",
  },
  {
    key: "amber-candle",
    name: "Amber Glow Scented Candle",
    brand: "Hearthly",
    category: "decor",
    price: 699, discount: 10, tax: 18, stock: 55,
    photo: "1602874801007-bd458bb1b8b6",
    description:
      "A soy-wax candle in a smoked glass jar, scented with amber, vanilla and sandalwood. Burns for about 40 hours.",
  },

  // Home & Kitchen > Kitchen & Dining
  {
    key: "stoneware-mug",
    name: "Stoneware Coffee Mug",
    brand: "Hearthly",
    category: "kitchen",
    price: 349, discount: 0, tax: 12, stock: 140,
    photo: "1514228742587-6b1558fcca3d",
    description:
      "A 350 ml mug in matte white stoneware with a comfortable handle. Safe in the microwave and the dishwasher.",
  },
  {
    key: "steel-bottle",
    name: "Insulated Steel Water Bottle 750 ml",
    brand: "Hearthly",
    category: "kitchen",
    price: 899, discount: 20, tax: 18, stock: 95,
    photo: "1602143407151-7111542de6e8",
    description:
      "A double-walled stainless steel bottle that keeps drinks cold for 24 hours or hot for 12. Leak-proof cap and a powder-coated finish.",
  },

  // Beauty & Personal Care
  {
    key: "makeup-kit",
    name: "Everyday Makeup Essentials Kit",
    brand: "Glowfolk",
    category: "beauty",
    price: 1799, discount: 15, tax: 18, stock: 33,
    photo: "1596462502278-27bfdc403348",
    description:
      "Seven pieces for a daily routine: two brushes, blush, a pressed powder compact, mascara, a lip tint and a scrunchie, in a zipped pouch.",
  },
  {
    key: "body-lotion",
    name: "Daily Hydrating Body Lotion",
    brand: "Glowfolk",
    category: "beauty",
    price: 549, discount: 0, tax: 18, stock: 76,
    photo: "1620916566398-39f1143ab7be",
    description:
      "A light, fragrance-free lotion with niacinamide and glycerin that sinks in quickly. 200 ml tube.",
  },

  // Sports & Fitness
  {
    key: "yoga-mat",
    name: "Non-Slip Yoga Mat 6 mm",
    brand: "Flexa",
    category: "sports",
    price: 1199, discount: 25, tax: 12, stock: 48,
    photo: "1601925260368-ae2f83cf8b7f",
    description:
      "A 183 cm TPE mat with a textured surface on both sides and 6 mm of cushioning. Comes with a carry strap.",
  },
  {
    key: "hex-dumbbells",
    name: "Rubber Hex Dumbbells (Pair, 5 kg)",
    brand: "Flexa",
    category: "sports",
    price: 1999, discount: 10, tax: 18, stock: 21,
    photo: "1583454110551-21f2fa2afe61",
    description:
      "Two 5 kg dumbbells with rubber-coated hex heads that do not roll, and knurled chrome handles for a firm grip.",
  },
  {
    key: "match-football",
    name: "Match Football Size 5",
    brand: "Flexa",
    category: "sports",
    price: 999, discount: 15, tax: 12, stock: 37,
    photo: "1579952363873-27f3bade9f55",
    description:
      "A thermally bonded size 5 ball with a textured cover for control in wet weather. Supplied deflated; a pump needle is included.",
  },

  // Books & Stationery
  {
    key: "sketch-notebook",
    name: "Spiral Sketch Notebook A4",
    brand: "Papertrail",
    category: "books",
    price: 249, discount: 0, tax: 12, stock: 150,
    photo: "1531346878377-a5be20888e57",
    description:
      "120 pages of plain 120 GSM paper on a twin-wire spiral that lies flat. Perforated sheets tear out cleanly.",
  },
  {
    key: "gel-pen",
    name: "Matte Gel Pen (Pack of 3)",
    brand: "Papertrail",
    category: "books",
    price: 149, discount: 0, tax: 12, stock: 200,
    photo: "1583485088034-697b5bc54ccd",
    description:
      "Three retractable 0.5 mm gel pens with quick-drying black ink and a soft matte barrel.",
  },
];

/* ---------- Reviews ---------- */
// [product key, persona key, rating, comment]

export const DEMO_REVIEWS = [
  ["aurora-headphones", "asha", 5, "The noise cancelling is better than I expected at this price. Battery easily lasts my whole work week."],
  ["aurora-headphones", "rohan", 4, "Comfortable for long calls. The carry pouch is a bit thin, otherwise great."],
  ["aurora-headphones", "meera", 5, "Clear sound and they fold small enough for my handbag."],
  ["drift-earbuds", "rohan", 4, "Good fit for running and the case is tiny. Touch controls take a day to get used to."],
  ["slate-ultrabook", "meera", 5, "Light, quiet and the battery really does last a full day of meetings."],
  ["slim-keyboard", "asha", 4, "Quiet keys and switching between laptop and tablet is instant."],
  ["pulse-smartwatch", "asha", 4, "Bright screen and accurate GPS. I charge it once a week."],
  ["pulse-smartwatch", "rohan", 3, "Does the basics well, but the strap felt stiff for the first few days."],
  ["cotton-tee", "meera", 5, "Soft, true to size and no shrinking after several washes. Bought two more."],
  ["cotton-tee", "rohan", 4, "Good everyday t-shirt. The fabric is thicker than most at this price."],
  ["stretch-jeans", "rohan", 4, "Comfortable from day one. Length was right for me at 5'10\"."],
  ["court-sneakers", "asha", 5, "Go with everything, and the insole is properly cushioned."],
  ["commuter-backpack", "rohan", 5, "Fits my 15-inch laptop, lunch and a jacket. The hidden pocket is handy on the metro."],
  ["commuter-backpack", "meera", 4, "Well made and survived a heavy shower without anything getting wet."],
  ["minimal-watch", "meera", 5, "Looks far more expensive than it is. The strap swaps in seconds."],
  ["accent-chair", "asha", 4, "Sturdy and comfortable. Screwing in the legs took five minutes."],
  ["amber-candle", "meera", 5, "A warm scent that is not overpowering. It burns evenly to the end."],
  ["steel-bottle", "asha", 5, "Ice was still there the next morning. No leaks in my bag."],
  ["steel-bottle", "rohan", 4, "Keeps tea hot through the afternoon. The cap is easy to clean."],
  ["yoga-mat", "meera", 4, "Good grip even in a hot class and thick enough for my knees."],
  ["sketch-notebook", "asha", 5, "The paper takes ink and pencil without bleeding through."],
];

/* ---------- Orders every session starts from ---------- */
// Times are measured back from the moment of the reset, so "delivered two days
// ago" stays true (and inside the 7-day return window) whenever a visitor
// arrives. `payment` is "cod" or "online". `state` applies to every item.

export const DEMO_ORDERS = [
  // The demo shopper: one order in each state.
  {
    buyer: "buyer",
    placedAgo: 2 * HOUR,
    payment: "cod",
    state: "Processing",
    items: [["aurora-headphones", 1], ["cotton-tee", 2]],
  },
  {
    buyer: "buyer",
    placedAgo: 2 * DAY,
    payment: "online",
    state: "Shipped",
    items: [["commuter-backpack", 1]],
  },
  {
    buyer: "buyer",
    placedAgo: 5 * DAY,
    deliveredAgo: 2 * DAY,
    payment: "online",
    state: "Delivered",
    items: [["steel-bottle", 1], ["sketch-notebook", 2]],
  },
  {
    buyer: "buyer",
    placedAgo: 4 * DAY,
    cancelledAgo: 3 * DAY,
    payment: "cod",
    state: "Cancelled",
    cancellationReason: "Ordered the wrong size",
    items: [["court-sneakers", 1]],
  },
  {
    buyer: "buyer",
    placedAgo: 6 * DAY,
    deliveredAgo: 3 * DAY,
    payment: "online",
    state: "Delivered",
    items: [["pulse-smartwatch", 1], ["amber-candle", 1]],
    // A return the seller has not answered yet.
    returnRequest: {
      product: "pulse-smartwatch",
      requestedAgo: 1 * DAY,
      reason: "The strap is too large for my wrist.",
      status: "Pending",
    },
  },

  // Other customers, so the seller and admin dashboards have a week of sales.
  {
    buyer: "asha",
    placedAgo: 1 * DAY,
    payment: "online",
    state: "Processing",
    items: [["slim-keyboard", 1], ["ergo-mouse", 1]],
  },
  {
    buyer: "rohan",
    placedAgo: 3 * DAY,
    payment: "online",
    state: "Shipped",
    items: [["stretch-jeans", 1], ["fleece-hoodie", 1]],
  },
  {
    buyer: "meera",
    placedAgo: 4 * DAY,
    deliveredAgo: 1 * DAY,
    payment: "online",
    state: "Delivered",
    items: [["minimal-watch", 1]],
  },
  {
    buyer: "asha",
    placedAgo: 6 * DAY,
    deliveredAgo: 4 * DAY,
    payment: "online",
    state: "Delivered",
    items: [["yoga-mat", 1], ["heritage-boots", 1]],
    // A return that was approved and refunded.
    returnRequest: {
      product: "heritage-boots",
      requestedAgo: 3 * DAY,
      resolvedAgo: 2 * DAY,
      reason: "Half a size too small.",
      status: "Refunded",
      sellerNote: "Refund issued. Sorry they did not fit.",
    },
  },
  {
    buyer: "rohan",
    placedAgo: 5 * HOUR,
    payment: "cod",
    state: "Processing",
    items: [["match-football", 1], ["gel-pen", 2]],
  },
];

// What the demo shopper has saved for later.
export const DEMO_WISHLIST = ["slate-ultrabook", "accent-chair", "round-sunglasses", "makeup-kit"];

// Requests to become a seller, for the admin's review page.
export const DEMO_SELLER_APPLICATIONS = [
  {
    persona: "meera",
    businessName: "Sample Handloom Studio",
    businessType: "individual",
    businessAddress: "No. 7, Sample Street, Adyar, Chennai",
    phone: "9000000003",
    description: "Handwoven cotton scarves and table linen made in small batches.",
    status: "Pending",
  },
  {
    persona: "rohan",
    businessName: "Sample Gadget Resale",
    businessType: "individual",
    businessAddress: "Tower B, Sample Heights, Sector 62, Noida",
    phone: "9000000002",
    description: "Second-hand phones and accessories.",
    status: "Rejected",
    adminNote: "Please add a GST number and re-apply.",
  },
];
