import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, objectId, send, slug } from "./http.js";
import { Coupon, HomepageContent, Inventory, Product, Review, Variant } from "./models/index.js";

export const demoVariantId = "000000000000000000000011";
const demo = {
  _id: "000000000000000000000001",
  slug: "purecap-one",
  title: "PureCap One",
  shortDescription: "A 500 mL insulated bottle with a rechargeable UV-C cap.",
  description: "A vacuum-insulated stainless-steel bottle for everyday drinking water. Use the closed-cap UV-C cycle with already potable plain water and wash the bottle regularly.",
  featured: true,
  gallery: [{ url: "/images/purecap-hero.webp", alt: "Olive stainless-steel PureCap bottle" }],
  specs: { Capacity: "500 mL", Material: "Stainless steel", Charging: "USB-C", "Intended use": "Potable plain water" },
  approvedClaims: [],
  ratingSummary: { average: 0, count: 0 },
  seo: { title: "PureCap One", description: "Vacuum-insulated 500 mL bottle with a rechargeable UV-C cap." },
  variants: [{ _id: demoVariantId, sku: "PC-ONE-500-FOREST", capacityMl: 500, color: "Forest",
    colorCode: "#48604a", pricePaise: 299900, currency: "INR", availableQuantity: 12 }],
  isDemo: true
};

const pagination = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
};
const productsQuery = z.object({
  ...pagination,
  q: z.string().trim().max(60).optional(),
  capacityMl: z.coerce.number().int().min(1).max(5_000).optional(),
  capacity: z.coerce.number().int().min(1).max(5_000).optional(),
  color: z.string().trim().min(1).max(40).optional(),
  minPricePaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
  maxPricePaise: z.coerce.number().int().min(0).max(100_000_000).optional(),
  sort: z.enum(["featured", "price-asc", "price-desc", "newest"]).default("featured")
}).strict().refine(({ minPricePaise, maxPricePaise }) =>
  minPricePaise === undefined || maxPricePaise === undefined || minPricePaise <= maxPricePaise,
{ path: ["maxPricePaise"], message: "Maximum price must be at least the minimum price." });

const quoteSchema = z.object({
  items: z.array(z.object({
    variantId: objectId, quantity: z.number().int().min(1).max(10)
  }).strict()).max(20),
  pinCode: z.string().regex(/^[1-9]\d{5}$/).optional(),
  couponCode: z.string().trim().min(1).max(40).optional()
}).strict();

function databaseMode(config) {
  if (mongoose.connection.readyState === 1) return true;
  if (!config.mongoUri && config.allowDemoCatalog) return false;
  throw new ApiError(503, "CATALOG_UNAVAILABLE", "The catalog is temporarily unavailable.");
}

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function variantQuery(input) {
  const query = { status: "active" };
  const capacity = input.capacityMl ?? input.capacity;
  if (capacity !== undefined) query.capacityMl = capacity;
  if (input.color) query.color = new RegExp(`^${escapeRegex(input.color)}$`, "i");
  if (input.minPricePaise !== undefined || input.maxPricePaise !== undefined) {
    query.pricePaise = {};
    if (input.minPricePaise !== undefined) query.pricePaise.$gte = input.minPricePaise;
    if (input.maxPricePaise !== undefined) query.pricePaise.$lte = input.maxPricePaise;
  }
  return query;
}

function demoMatches(input) {
  const variant = demo.variants[0];
  const capacity = input.capacityMl ?? input.capacity;
  return (!input.q || `${demo.title} ${demo.description}`.toLowerCase().includes(input.q.toLowerCase())) &&
    (capacity === undefined || variant.capacityMl === capacity) &&
    (!input.color || variant.color.toLowerCase() === input.color.toLowerCase()) &&
    (input.minPricePaise === undefined || variant.pricePaise >= input.minPricePaise) &&
    (input.maxPricePaise === undefined || variant.pricePaise <= input.maxPricePaise);
}

export async function withAvailability(variants) {
  if (!variants.length) return [];
  const ids = variants.map((variant) => variant._id);
  const lots = await Inventory.aggregate([
    { $match: { variantId: { $in: ids }, status: "available" } },
    { $group: { _id: "$variantId", quantity: { $sum: {
      $max: [0, { $subtract: [{ $subtract: ["$onHand", "$reserved"] }, "$held"] }]
    } } } }
  ]);
  const quantities = new Map(lots.map((lot) => [String(lot._id), lot.quantity]));
  return variants.map((variant) => ({ ...variant, availableQuantity: quantities.get(String(variant._id)) || 0 }));
}

function mediaView(gallery) {
  return (gallery || []).map(({ url, alt }) => ({ url, alt }));
}

function variantView(variant) {
  const { _id, sku, capacityMl, color, colorCode, pricePaise, currency, availableQuantity, gallery } = variant;
  return { id: String(_id), sku, capacityMl, color, colorCode, pricePaise, currency, availableQuantity,
    gallery: mediaView(gallery) };
}

function cardView(product) {
  const { _id, slug: productSlug, title, shortDescription, featured, backdropColor, gallery } = product;
  return { id: String(_id), slug: productSlug, title, shortDescription, featured,
    ...(backdropColor ? { backdropColor } : {}), gallery: mediaView(gallery) };
}

function productView(product) {
  const { description, specs, approvedClaims, seo, ratingSummary, variants, relatedProducts = [], isDemo } = product;
  return { ...cardView(product), description, specs: specs || {}, approvedClaims: approvedClaims || [],
    seo: seo || {}, ratingSummary, variants: variants.map(variantView), relatedProducts: relatedProducts.map(cardView),
    isDemo: Boolean(isDemo) };
}

function sortOrder(sort) {
  const sorts = {
    featured: { featured: -1, createdAt: -1, _id: 1 },
    newest: { createdAt: -1, _id: 1 },
    "price-asc": { sortPrice: 1, _id: 1 },
    "price-desc": { sortPrice: -1, _id: 1 }
  };
  return sorts[sort];
}

async function couponDiscount(code, items, available, usingDatabase) {
  if (!code) return 0;
  const normalized = code.toUpperCase();
  const coupon = usingDatabase
    ? await Coupon.findOne({ code: normalized, active: true }).lean()
    : normalized === "DEMO10" ? { type: "percent", value: 10 } : null;
  const now = new Date();
  const subtotal = items.reduce((total, item) => total + item.lineTotalPaise, 0);
  if (!coupon || !subtotal || coupon.startsAt > now || (coupon.endsAt && coupon.endsAt <= now) ||
      (coupon.usageLimit != null && coupon.redeemedCount >= coupon.usageLimit) || subtotal < (coupon.minSubtotalPaise ?? 0)) {
    throw new ApiError(422, "COUPON_UNAVAILABLE", "This code is unavailable for your cart.");
  }
  const variantScope = new Set((coupon.variantIds ?? []).map(String));
  const productScope = new Set((coupon.productIds ?? []).map(String));
  const eligible = items.filter(({ variantId }) => (!variantScope.size && !productScope.size) ||
    variantScope.has(variantId) || productScope.has(String(available.get(variantId)?.productId)));
  const eligibleTotal = eligible.reduce((total, item) => total + item.lineTotalPaise, 0);
  if (!eligibleTotal) throw new ApiError(422, "COUPON_UNAVAILABLE", "This code is unavailable for your cart.");
  return coupon.type === "percent"
    ? Math.min(eligibleTotal, Math.floor(eligibleTotal * coupon.value / 100))
    : Math.min(eligibleTotal, coupon.value);
}

export function catalogHandlers(config) {
  return {
    async products(req, res) {
      const input = productsQuery.parse(req.query);
      const { page, limit, q, sort } = input;
      if (!databaseMode(config)) {
        const total = demoMatches(input) ? 1 : 0;
        return send(res, total && page === 1 ? [productView(demo)] : [], { meta: { page, limit, total } });
      }

      const match = { status: "published" };
      if (q) {
        const pattern = new RegExp(escapeRegex(q), "i");
        match.$or = [{ title: pattern }, { shortDescription: pattern }];
      }
      const [result] = await Product.aggregate([
        { $match: match },
        { $lookup: { from: Variant.collection.name, localField: "_id", foreignField: "productId",
          pipeline: [{ $match: variantQuery(input) }], as: "variants" } },
        { $match: { "variants.0": { $exists: true } } },
        { $set: { sortPrice: { $min: "$variants.pricePaise" } } },
        { $facet: {
          rows: [{ $sort: sortOrder(sort) }, { $skip: (page - 1) * limit }, { $limit: limit }],
          count: [{ $count: "total" }]
        } }
      ]);
      const variants = await withAvailability(result.rows.flatMap((product) => product.variants));
      const available = new Map(variants.map((variant) => [String(variant._id), variant]));
      const products = result.rows.map((product) => productView({
        ...product, variants: product.variants.map((variant) => available.get(String(variant._id)))
      }));
      return send(res, products, { meta: { page, limit, total: result.count[0]?.total || 0 } });
    },

    async product(req, res) {
      const requestedSlug = slug.parse(req.params.slug);
      if (!databaseMode(config)) {
        if (requestedSlug !== demo.slug) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
        return send(res, productView(demo));
      }
      const product = await Product.findOne({ slug: requestedSlug, status: "published" }).lean();
      if (!product) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
      const [variants, relatedProducts] = await Promise.all([
        Variant.find({ productId: product._id, status: "active" }).sort({ pricePaise: 1, _id: 1 }).lean(),
        Product.find({ _id: { $in: product.relatedProductIds || [] }, status: "published" }).limit(8).lean()
      ]);
      return send(res, productView({ ...product, variants: await withAvailability(variants), relatedProducts }));
    },

    async reviews(req, res) {
      const requestedSlug = slug.parse(req.params.slug);
      const { page, limit } = z.object(pagination).strict().parse(req.query);
      if (!databaseMode(config)) {
        if (requestedSlug !== demo.slug) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
        return send(res, [], { meta: { page, limit, total: 0 } });
      }
      const product = await Product.findOne({ slug: requestedSlug, status: "published" }).select("_id").lean();
      if (!product) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
      const filter = { productId: product._id, status: "published" };
      const [reviews, total] = await Promise.all([
        Review.find(filter).select("rating title text createdAt").sort({ createdAt: -1, _id: 1 })
          .skip((page - 1) * limit).limit(limit).lean(),
        Review.countDocuments(filter)
      ]);
      const data = reviews.map(({ _id, rating, title, text, createdAt }) =>
        ({ id: String(_id), rating, title, text, createdAt }));
      return send(res, data, { meta: { page, limit, total } });
    },

    async home(_req, res) {
      if (databaseMode(config)) {
        const content = await HomepageContent.findOne({ key: "home" }).select("published").lean();
        return send(res, content?.published || {});
      }
      return send(res, { hero: { title: demo.title, description: demo.shortDescription, productSlug: demo.slug },
        features: [], testimonials: [], isDemo: true });
    },

    async quote(req, res) {
      const input = quoteSchema.parse(req.body);
      const quantities = new Map();
      for (const { variantId, quantity } of input.items) {
        const id = variantId.toLowerCase();
        const updated = (quantities.get(id) || 0) + quantity;
        if (updated > 10) throw new ApiError(400, "INVALID_QUANTITY", "Order up to 10 units per variant.");
        quantities.set(id, updated);
      }
      let variants = demo.variants;
      const usingDatabase = databaseMode(config);
      if (usingDatabase) {
        const found = await Variant.find({ _id: { $in: [...quantities.keys()] }, status: "active" }).lean();
        const products = await Product.find({ _id: { $in: found.map((variant) => variant.productId) },
          status: "published" }).select("_id").lean();
        const published = new Set(products.map((product) => String(product._id)));
        variants = await withAvailability(found.filter((variant) => published.has(String(variant.productId))));
      }
      const available = new Map(variants.map((variant) => [String(variant._id), variant]));
      const items = [...quantities].map(([variantId, quantity]) => {
        const variant = available.get(variantId);
        if (!variant || quantity > variant.availableQuantity) {
          throw new ApiError(409, "INSUFFICIENT_STOCK", "One or more requested variants are unavailable.");
        }
        return { variantId, quantity, unitPricePaise: variant.pricePaise, lineTotalPaise: variant.pricePaise * quantity };
      });
      const subtotalPaise = items.reduce((total, item) => total + item.lineTotalPaise, 0);
      const discountPaise = await couponDiscount(input.couponCode, items, available, usingDatabase);
      const serviceable = Boolean(input.pinCode && config.pinPrefixes.some((prefix) => input.pinCode.startsWith(prefix)));
      const shippingPaise = serviceable && items.length ? config.shippingFeePaise : 0;
      return send(res, { items, subtotalPaise, discountPaise, shippingPaise, totalPaise: subtotalPaise - discountPaise + shippingPaise,
        currency: "INR", serviceable, shippingPending: !input.pinCode, paymentsEnabled: false });
    },

    async adminList(_req, res) {
      if (!databaseMode(config)) {
        return send(res, [productView(demo)], { meta: { page: 1, limit: 50, total: 1 } });
      }
      const rows = await Product.find({}).sort({ featured: -1, createdAt: -1 }).limit(100).lean();
      const variants = await withAvailability(await Variant.find({ productId: { $in: rows.map((r) => r._id) } }).lean());
      const byProduct = new Map();
      for (const v of variants) {
        const key = String(v.productId);
        byProduct.set(key, [...(byProduct.get(key) || []), v]);
      }
      const items = rows.map((p) => productView({ ...p, variants: byProduct.get(String(p._id)) || [] }));
      return send(res, items, { meta: { page: 1, limit: 100, total: items.length } });
    },

    async adminCreate(req, res) {
      if (mongoose.connection.readyState !== 1) {
        throw new ApiError(503, "CATALOG_UNAVAILABLE", "Connect MongoDB to save products.");
      }
      const schema = z.object({
        title: z.string().trim().min(1).max(160),
        slug: slug.optional(),
        shortDescription: z.string().trim().min(1).max(320).default("Vacuum-insulated stainless steel bottle with closed-cap UV-C cycle."),
        description: z.string().trim().min(1).max(12000).optional(),
        featured: z.boolean().default(true),
        color: z.string().trim().min(1).max(40).default("Forest"),
        colorCode: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#2d4c37"),
        backdropColor: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/).default("#9BB89F"),
        capacityMl: z.coerce.number().int().min(100).max(5000).default(500),
        pricePaise: z.coerce.number().int().min(100).max(100_000_000),
        availableQuantity: z.coerce.number().int().min(0).max(100_000).default(12),
        imageUrl: z.string().trim().min(1).max(500).default("/images/purecap-hero.webp"),
      }).strict();
      const input = schema.parse(req.body);
      const productSlug = input.slug || input.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || `bottle-${Date.now()}`;
      const product = await Product.create({
        slug: productSlug,
        title: input.title,
        shortDescription: input.shortDescription,
        description: input.description || input.shortDescription,
        status: "published",
        featured: input.featured,
        backdropColor: input.backdropColor,
        gallery: [{ url: input.imageUrl, alt: `${input.title} in ${input.color}` }],
        specs: { Capacity: `${input.capacityMl} mL nominal`, Body: "Vacuum-insulated stainless steel", Charging: "USB-C", Cycle: "Manual, closed-cap UV-C" },
      });
      const sku = `${productSlug.toUpperCase()}-${input.capacityMl}-${Date.now().toString(36).toUpperCase()}`;
      const variant = await Variant.create({
        productId: product._id,
        sku,
        capacityMl: input.capacityMl,
        color: input.color,
        colorCode: input.colorCode,
        pricePaise: input.pricePaise,
        currency: "INR",
        status: "active",
      });
      await Inventory.create({ variantId: variant._id, lotCode: "DEFAULT-LOT", onHand: input.availableQuantity, reserved: 0, held: 0, status: "available" });
      return send(res, productView({ ...product.toObject(), variants: [{ ...variant.toObject(), availableQuantity: input.availableQuantity }] }), { status: 201 });
    },

    async adminUpdate(req, res) {
      if (mongoose.connection.readyState !== 1) {
        throw new ApiError(503, "CATALOG_UNAVAILABLE", "Connect MongoDB to update products.");
      }
      const patchSchema = z.object({
        title: z.string().trim().min(1).max(160).optional(),
        featured: z.boolean().optional(),
        availableQuantity: z.coerce.number().int().min(0).max(100_000).optional(),
        pricePaise: z.coerce.number().int().min(100).max(100_000_000).optional(),
        imageUrl: z.string().trim().min(1).max(500).optional(),
      }).strict();
      const input = patchSchema.parse(req.body);
      const product = await Product.findById(req.params.id);
      if (!product) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
      if (input.title !== undefined) product.title = input.title;
      if (input.featured !== undefined) product.featured = input.featured;
      if (input.imageUrl !== undefined) {
        const rest = Array.isArray(product.gallery) ? product.gallery.slice(1) : [];
        product.gallery = [{ url: input.imageUrl, alt: `${product.title} product image` }, ...rest];
      }
      await product.save();
      const variants = await Variant.find({ productId: product._id });
      if (variants[0]) {
        if (input.pricePaise !== undefined) {
          variants[0].pricePaise = input.pricePaise;
          await variants[0].save();
        }
        if (input.availableQuantity !== undefined) {
          const lot = await Inventory.findOne({ variantId: variants[0]._id });
          if (lot) {
            const nextOnHand = input.availableQuantity + (lot.reserved || 0) + (lot.held || 0);
            const delta = nextOnHand - lot.onHand;
            lot.onHand = nextOnHand;
            if (delta !== 0) {
              lot.movements.push({ actorId: req.user._id, kind: "adjustment", quantity: delta, reason: "Catalog stock update" });
            }
            await lot.save();
          } else {
            await Inventory.create({
              variantId: variants[0]._id,
              lotCode: "DEFAULT-LOT",
              onHand: input.availableQuantity,
              reserved: 0,
              held: 0,
              status: "available",
              movements: [{ actorId: req.user._id, kind: "receipt", quantity: input.availableQuantity, reason: "Initial stock" }],
            });
          }
        }
      }
      const hydrated = await withAvailability(variants.map((v) => v.toObject()));
      return send(res, productView({ ...product.toObject(), variants: hydrated }));
    },

    async adminDelete(req, res) {
      if (mongoose.connection.readyState !== 1) {
        throw new ApiError(503, "CATALOG_UNAVAILABLE", "Connect MongoDB to delete products.");
      }
      const product = await Product.findByIdAndDelete(req.params.id);
      if (!product) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
      const variants = await Variant.find({ productId: product._id }).select("_id").lean();
      await Promise.all([
        Inventory.deleteMany({ variantId: { $in: variants.map((v) => v._id) } }),
        Variant.deleteMany({ productId: product._id }),
      ]);
      return send(res, { deleted: true, id: req.params.id });
    }
  };
}
