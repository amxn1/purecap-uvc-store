import { Router } from "express";
import { z } from "zod";
import { requireRole } from "./auth.js";
import { withAvailability } from "./catalog.js";
import { ApiError, objectId, send, slug } from "./http.js";
import { Cart, Order, Product, Review, User, Variant } from "./models/index.js";

const addressSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(6).max(20),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  pincode: z.string().regex(/^[1-9]\d{5}$/)
}).strict();
const cartSchema = z.object({ items: z.array(z.object({
  variantId: objectId.transform((id) => id.toLowerCase()),
  quantity: z.number().int().min(1).max(10)
}).strict()).max(20) }).strict();
const wishSchema = z.object({ variantId: objectId }).strict();
const reviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  title: z.string().trim().max(100).optional(),
  text: z.string().trim().min(1).max(2000)
}).strict();

function safeAddress({ _id, name, phone, line1, line2, city, state, pincode }) {
  return { id: String(_id), name, phone, line1, line2, city, state, pincode };
}

async function publishedVariants(ids) {
  const variants = await Variant.find({ _id: { $in: ids }, status: "active" }).lean();
  const products = await Product.find({ _id: { $in: variants.map((variant) => variant.productId) },
    status: "published" }).select("title slug").lean();
  const published = new Map(products.map((product) => [String(product._id), product]));
  return variants.flatMap((variant) => {
    const product = published.get(String(variant.productId));
    return product ? [{ ...variant, product }] : [];
  });
}

async function cartView(items) {
  const variants = await withAvailability(await publishedVariants(items.map((item) => item.variantId)));
  const byId = new Map(variants.map((variant) => [String(variant._id), variant]));
  const lines = [];
  const adjustments = [];
  for (const item of items) {
    const id = String(item.variantId);
    const variant = byId.get(id);
    const limit = Math.min(variant?.availableQuantity ?? 0, 10);
    const quantity = Math.min(item.quantity, limit);
    if (quantity !== item.quantity) adjustments.push({ variantId: id, requested: item.quantity, quantity });
    if (!quantity) continue;
    lines.push({ variantId: id, slug: variant.product.slug, title: variant.product.title, color: variant.color,
      colorCode: variant.colorCode, capacityMl: variant.capacityMl, currency: variant.currency,
      pricePaise: variant.pricePaise, quantity, limit });
  }
  return { items: lines, adjustments };
}

function combineItems(existing, incoming) {
  const totals = new Map();
  for (const { variantId, quantity } of [...existing, ...incoming]) {
    const id = String(variantId);
    totals.set(id, (totals.get(id) || 0) + quantity);
  }
  if (totals.size > 20) throw new ApiError(400, "CART_LIMIT", "Use up to 20 different variants in your cart.");
  return Array.from(totals, ([variantId, quantity]) => ({ variantId, quantity }));
}

function saveCart(merge) {
  return async (req, res) => {
    const { items } = cartSchema.parse(req.body);
    const userId = req.user._id;
    if (!merge) {
      const view = await cartView(combineItems([], items));
      await Cart.updateOne({ userId }, { $set: { items: view.items.map(({ variantId, quantity }) => ({ variantId, quantity })) },
        $inc: { __v: 1 } }, { upsert: true, runValidators: true });
      return send(res, view);
    }

    const cart = await Cart.findOne({ userId }).lean();
    const view = await cartView(combineItems(cart?.items || [], items));
    const values = view.items.map(({ variantId, quantity }) => ({ variantId, quantity }));
    if (!cart) {
      await Cart.create({ userId, items: values });
    } else {
      const write = await Cart.updateOne({ _id: cart._id, __v: cart.__v },
        { $set: { items: values }, $inc: { __v: 1 } }, { runValidators: true });
      if (!write.matchedCount) throw new ApiError(409, "CART_CHANGED", "Your cart changed. Refresh and try again.");
    }
    return send(res, view);
  };
}

export function customerCommerce(config) {
  const router = Router();
  const customer = requireRole(config, "customer");

  router.get("/account/addresses", customer, (req, res) => send(res, req.user.addresses.map(safeAddress)));
  router.post("/account/addresses", customer, async (req, res) => {
    const address = addressSchema.parse(req.body);
    const user = await User.findOneAndUpdate({ _id: req.user._id, "addresses.9": { $exists: false } },
      { $push: { addresses: address } }, { returnDocument: "after", runValidators: true });
    if (!user) throw new ApiError(409, "ADDRESS_LIMIT", "You can save up to 10 addresses.");
    return send(res, safeAddress(user.addresses.at(-1)), { status: 201 });
  });
  router.patch("/account/addresses/:id", customer, async (req, res) => {
    const id = objectId.parse(req.params.id);
    const changes = addressSchema.partial().parse(req.body);
    if (!Object.keys(changes).length) throw new ApiError(400, "INVALID_INPUT", "Enter an address change.");
    const set = Object.fromEntries(Object.entries(changes).map(([key, value]) => [`addresses.$.${key}`, value]));
    const user = await User.findOneAndUpdate({ _id: req.user._id, "addresses._id": id },
      { $set: set }, { returnDocument: "after", runValidators: true });
    if (!user) throw new ApiError(404, "ADDRESS_NOT_FOUND", "Address not found.");
    return send(res, safeAddress(user.addresses.id(id)));
  });
  router.delete("/account/addresses/:id", customer, async (req, res) => {
    const id = objectId.parse(req.params.id);
    await User.updateOne({ _id: req.user._id }, { $pull: { addresses: { _id: id } } });
    return res.sendStatus(204);
  });

  router.get("/account/wishlist", customer, async (req, res) => {
    const variants = await publishedVariants(req.user.wishlist);
    return send(res, variants.map(({ _id, product, color }) =>
      ({ variantId: String(_id), slug: product.slug, title: product.title, color })));
  });
  router.post("/account/wishlist", customer, async (req, res) => {
    const { variantId } = wishSchema.parse(req.body);
    if (!(await publishedVariants([variantId])).length) throw new ApiError(404, "VARIANT_NOT_FOUND", "Variant not found.");
    const result = await User.updateOne({ _id: req.user._id,
      $or: [{ wishlist: variantId }, { "wishlist.49": { $exists: false } }] }, { $addToSet: { wishlist: variantId } });
    if (!result.matchedCount) throw new ApiError(409, "WISHLIST_LIMIT", "You can save up to 50 variants.");
    return send(res, { variantId });
  });
  router.delete("/account/wishlist/:variantId", customer, async (req, res) => {
    const id = objectId.parse(req.params.variantId);
    await User.updateOne({ _id: req.user._id }, { $pull: { wishlist: id } });
    return res.sendStatus(204);
  });

  router.get("/cart", customer, async (req, res) => {
    const cart = await Cart.findOne({ userId: req.user._id }).lean();
    return send(res, await cartView(cart?.items || []));
  });
  router.put("/cart", customer, saveCart(false));
  router.post("/cart/merge", customer, saveCart(true));

  router.post("/products/:slug/reviews", customer, async (req, res) => {
    const input = reviewSchema.parse(req.body);
    const product = await Product.findOne({ slug: slug.parse(req.params.slug), status: "published" }).select("_id").lean();
    if (!product) throw new ApiError(404, "PRODUCT_NOT_FOUND", "Product not found.");
    const order = await Order.findOne({ userId: req.user._id, fulfillmentStatus: "delivered",
      isDevelopmentFixture: false, "items.productId": product._id }).select("items").lean();
    const line = order?.items.find(({ productId }) => productId.equals(product._id));
    if (!line) throw new ApiError(403, "REVIEW_NOT_ELIGIBLE", "You can review this product after your order is delivered.");
    const review = await Review.create({ ...input, userId: req.user._id, productId: product._id,
      orderId: order._id, lineId: line._id });
    return send(res, { id: String(review._id), status: review.status }, { status: 201 });
  });
  return router;
}
