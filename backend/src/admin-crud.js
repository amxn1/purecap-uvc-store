import { createHash } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, send } from "./http.js";
import {
  Coupon,
  HomepageContent,
  Inventory,
  Order,
  Review,
  SupportTicket,
  User,
  Variant,
} from "./models/index.js";

function assertDbReady() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "MongoDB is not connected.");
  }
}

const inventoryPatch = z.object({
  onHand: z.coerce.number().int().min(0).max(1_000_000).optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000).optional(),
}).strict();

const couponCreate = z.object({
  code: z.string().trim().toUpperCase().min(2).max(40),
  type: z.enum(["percent", "fixed_paise"]),
  value: z.coerce.number().int().min(1).max(10_000_000),
  minOrderPaise: z.coerce.number().int().min(0).default(0),
  active: z.boolean().default(true),
  expiresAt: z.string().datetime().optional(),
}).strict();

const couponPatch = couponCreate.partial().strict();

const reviewPatch = z.object({
  status: z.enum(["pending", "published", "rejected"]),
}).strict();

const homeSchema = z.object({
  hero: z.object({
    title: z.string().trim().max(160).optional(),
    description: z.string().trim().max(400).optional(),
    productSlug: z.string().trim().max(100).optional(),
  }).optional(),
  testimonials: z.array(z.object({
    quote: z.string().trim().min(1).max(400),
    author: z.string().trim().min(1).max(80),
  })).max(12).optional(),
}).strict();

const staffCreate = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(12).max(72),
  role: z.enum(["staff", "super_admin"]).default("staff"),
  permissions: z.array(z.string().trim().max(50)).default(["orders:read", "catalog:read", "inventory:read"]),
}).strict();

const staffPatch = z.object({
  role: z.enum(["staff", "super_admin"]).optional(),
  permissions: z.array(z.string().trim().max(50)).optional(),
  blocked: z.boolean().optional(),
}).strict();

const ticketCreate = z.object({
  orderId: z.string().regex(/^[a-fA-F0-9]{24}$/).optional(),
  email: z.string().trim().toLowerCase().email().max(254),
  subject: z.string().trim().min(1).max(200),
  reason: z.string().trim().max(500).optional(),
}).strict();

const ticketPatch = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
  resolution: z.string().trim().max(1000).optional(),
}).strict();

export function adminCrudHandlers(config) {
  return {
    // Inventory
    async listInventory(_req, res) {
      assertDbReady();
      const lots = await Inventory.find({}).sort({ updatedAt: -1 }).limit(100).lean();
      const variants = await Variant.find({ _id: { $in: lots.map((l) => l.variantId) } }).lean();
      const byVar = new Map(variants.map((v) => [String(v._id), v]));
      return send(res, lots.map((l) => ({
        id: String(l._id),
        variantId: String(l.variantId),
        sku: byVar.get(String(l.variantId))?.sku ?? "UNKNOWN",
        color: byVar.get(String(l.variantId))?.color ?? "",
        capacityMl: byVar.get(String(l.variantId))?.capacityMl ?? 0,
        lotCode: l.lotCode,
        onHand: l.onHand,
        reserved: l.reserved,
        held: l.held,
        lowStockThreshold: l.lowStockThreshold,
        status: l.status,
      })));
    },
    async patchInventory(req, res) {
      assertDbReady();
      const input = inventoryPatch.parse(req.body);
      const lot = await Inventory.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true }).lean();
      if (!lot) throw new ApiError(404, "INVENTORY_NOT_FOUND", "Inventory lot not found.");
      return send(res, { id: String(lot._id), ...lot });
    },
    async holdInventory(req, res) {
      assertDbReady();
      const lot = await Inventory.findByIdAndUpdate(req.params.id, { $set: { status: "held" } }, { new: true }).lean();
      if (!lot) throw new ApiError(404, "INVENTORY_NOT_FOUND", "Inventory lot not found.");
      return send(res, { id: String(lot._id), status: lot.status });
    },
    async releaseInventory(req, res) {
      assertDbReady();
      const lot = await Inventory.findByIdAndUpdate(req.params.id, { $set: { status: "available" } }, { new: true }).lean();
      if (!lot) throw new ApiError(404, "INVENTORY_NOT_FOUND", "Inventory lot not found.");
      return send(res, { id: String(lot._id), status: lot.status });
    },

    // Coupons
    async listCoupons(_req, res) {
      assertDbReady();
      const coupons = await Coupon.find({}).sort({ createdAt: -1 }).limit(100).lean();
      return send(res, coupons.map((c) => ({ id: String(c._id), code: c.code, type: c.type, value: c.value, minOrderPaise: c.minOrderPaise, active: c.active, expiresAt: c.expiresAt })));
    },
    async createCoupon(req, res) {
      assertDbReady();
      const input = couponCreate.parse(req.body);
      const created = await Coupon.create({ ...input, expiresAt: input.expiresAt ? new Date(input.expiresAt) : undefined });
      return send(res, { id: String(created._id), code: created.code, type: created.type, value: created.value, active: created.active }, { status: 201 });
    },
    async patchCoupon(req, res) {
      assertDbReady();
      const input = couponPatch.parse(req.body);
      const updated = await Coupon.findByIdAndUpdate(req.params.id, { $set: input }, { new: true, runValidators: true }).lean();
      if (!updated) throw new ApiError(404, "COUPON_NOT_FOUND", "Coupon not found.");
      return send(res, { id: String(updated._id), code: updated.code, active: updated.active, value: updated.value });
    },

    // Reviews
    async listReviews(_req, res) {
      assertDbReady();
      const reviews = await Review.find({}).sort({ createdAt: -1 }).limit(100).lean();
      return send(res, reviews.map((r) => ({ id: String(r._id), rating: r.rating, title: r.title, text: r.text, status: r.status, createdAt: r.createdAt })));
    },
    async patchReview(req, res) {
      assertDbReady();
      const { status } = reviewPatch.parse(req.body);
      const updated = await Review.findByIdAndUpdate(req.params.id, { $set: { status } }, { new: true }).lean();
      if (!updated) throw new ApiError(404, "REVIEW_NOT_FOUND", "Review not found.");
      return send(res, { id: String(updated._id), status: updated.status });
    },
    async deleteReview(req, res) {
      assertDbReady();
      const deleted = await Review.findByIdAndDelete(req.params.id).lean();
      if (!deleted) throw new ApiError(404, "REVIEW_NOT_FOUND", "Review not found.");
      return send(res, { deleted: true, id: req.params.id });
    },

    // Customers
    async listCustomers(_req, res) {
      assertDbReady();
      const users = await User.find({ accountType: "customer" }).sort({ createdAt: -1 }).limit(100).select("name email blockedAt createdAt").lean();
      return send(res, users.map((u) => ({ id: String(u._id), name: u.name, email: u.email, blocked: Boolean(u.blockedAt), createdAt: u.createdAt })));
    },
    async customerOrders(req, res) {
      assertDbReady();
      const orders = await Order.find({ userId: req.params.id }).sort({ createdAt: -1 }).limit(50).lean();
      return send(res, orders.map((o) => ({ id: String(o._id), reference: o.reference, totalPaise: o.totalPaise, paymentStatus: o.paymentStatus, fulfillmentStatus: o.fulfillmentStatus, createdAt: o.createdAt })));
    },
    async patchCustomerStatus(req, res) {
      assertDbReady();
      const { blocked } = z.object({ blocked: z.boolean() }).strict().parse(req.body);
      const user = await User.findOneAndUpdate({ _id: req.params.id, accountType: "customer" }, { $set: { blockedAt: blocked ? new Date() : null } }, { new: true }).lean();
      if (!user) throw new ApiError(404, "USER_NOT_FOUND", "Customer not found.");
      return send(res, { id: String(user._id), blocked: Boolean(user.blockedAt) });
    },

    // Homepage CMS
    async getHomeContent(_req, res) {
      assertDbReady();
      const doc = await HomepageContent.findOne({ key: "home" }).lean();
      return send(res, { draft: doc?.draft ?? {}, published: doc?.published ?? {} });
    },
    async putHomeContent(req, res) {
      assertDbReady();
      const draft = homeSchema.parse(req.body);
      const doc = await HomepageContent.findOneAndUpdate({ key: "home" }, { $set: { draft } }, { upsert: true, new: true }).lean();
      return send(res, { draft: doc.draft, published: doc.published });
    },
    async publishHomeContent(_req, res) {
      assertDbReady();
      const doc = await HomepageContent.findOne({ key: "home" });
      if (!doc) throw new ApiError(404, "CONTENT_NOT_FOUND", "No homepage draft found.");
      doc.published = doc.draft;
      await doc.save();
      return send(res, { published: doc.published });
    },

    // Staff management (super_admin)
    async listStaff(_req, res) {
      assertDbReady();
      const staff = await User.find({ accountType: "staff" }).sort({ createdAt: -1 }).select("name email role permissions blockedAt").lean();
      return send(res, staff.map((s) => ({ id: String(s._id), name: s.name, email: s.email, role: s.role, permissions: s.permissions || [], blocked: Boolean(s.blockedAt) })));
    },
    async createStaff(req, res) {
      assertDbReady();
      const input = staffCreate.parse(req.body);
      const created = await User.create({
        name: input.name,
        email: input.email,
        accountType: "staff",
        role: input.role,
        permissions: input.permissions,
        passwordHash: await bcrypt.hash(input.password, 12),
        verifiedAt: new Date(),
      });
      return send(res, { id: String(created._id), name: created.name, email: created.email, role: created.role }, { status: 201 });
    },
    async patchStaff(req, res) {
      assertDbReady();
      const input = staffPatch.parse(req.body);
      const update = {
        ...(input.role ? { role: input.role } : {}),
        ...(input.permissions ? { permissions: input.permissions } : {}),
        ...(input.blocked !== undefined ? { blockedAt: input.blocked ? new Date() : null } : {}),
      };
      const updated = await User.findOneAndUpdate({ _id: req.params.id, accountType: "staff" }, { $set: update }, { new: true }).lean();
      if (!updated) throw new ApiError(404, "USER_NOT_FOUND", "Staff member not found.");
      return send(res, { id: String(updated._id), role: updated.role, blocked: Boolean(updated.blockedAt) });
    },

    // Support & Invoices & Media Sign
    async listSupport(_req, res) {
      assertDbReady();
      const tickets = await SupportTicket.find({}).sort({ createdAt: -1 }).limit(100).lean();
      return send(res, tickets.map((t) => ({ id: String(t._id), email: t.email, subject: t.subject, reason: t.reason, status: t.status, resolution: t.resolution, createdAt: t.createdAt })));
    },
    async createSupport(req, res) {
      assertDbReady();
      const input = ticketCreate.parse(req.body);
      const created = await SupportTicket.create(input);
      return send(res, { id: String(created._id), status: created.status }, { status: 201 });
    },
    async patchSupport(req, res) {
      assertDbReady();
      const input = ticketPatch.parse(req.body);
      const updated = await SupportTicket.findByIdAndUpdate(req.params.id, { $set: input }, { new: true }).lean();
      if (!updated) throw new ApiError(404, "TICKET_NOT_FOUND", "Support ticket not found.");
      return send(res, { id: String(updated._id), status: updated.status, resolution: updated.resolution });
    },
    async orderInvoice(req, res) {
      assertDbReady();
      const order = await Order.findById(req.params.id).lean();
      if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
      return send(res, {
        invoiceNumber: `INV-${order.reference}`,
        orderReference: order.reference,
        issuedAt: order.createdAt,
        currency: order.currency,
        items: order.items,
        subtotalPaise: order.subtotalPaise,
        discountPaise: order.discountPaise,
        shippingPaise: order.shippingPaise,
        totalPaise: order.totalPaise,
        shippingAddress: order.shippingAddress,
      });
    },
    async signMedia(req, res) {
      if (!config.cloudinaryCloudName || !config.cloudinaryApiKey || !config.cloudinaryApiSecret) {
        throw new ApiError(503, "MEDIA_UNAVAILABLE", "Cloudinary credentials are not configured.");
      }
      const { folder = "purecap" } = z.object({ folder: z.string().trim().min(1).max(60).optional() }).strict().parse(req.body || {});
      const timestamp = Math.floor(Date.now() / 1000);
      const toSign = `folder=${folder}&timestamp=${timestamp}${config.cloudinaryApiSecret}`;
      const signature = createHash("sha1").update(toSign).digest("hex");
      return send(res, { cloudName: config.cloudinaryCloudName, apiKey: config.cloudinaryApiKey, timestamp, folder, signature });
    },
  };
}
