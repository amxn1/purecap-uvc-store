import { sellableLots } from "./inventory-filter.js";
import { releaseExpiredReservations } from "./reservations.js";
import { createHash, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { z } from "zod";
import { recordAudit } from "./audit.js";
import { ApiError, objectId, send, slug } from "./http.js";
import {
  AuditEvent,
  Coupon,
  HomepageContent,
  Inventory,
  NewsletterSubscriber,
  Order,
  Product,
  RefreshSession,
  Review,
  Shipment,
  SupportTicket,
  User,
  Variant,
} from "./models/index.js";
import { dispatchAbandonedCartReminders, dispatchProductUpdateCampaign } from "./notifications.js";

function assertDbReady() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "MongoDB is not connected.");
  }
}

async function syncProductRating(productId) {
  const [summary] = await Review.aggregate([
    { $match: { productId, status: "published" } },
    { $group: { _id: null, average: { $avg: "$rating" }, count: { $sum: 1 } } },
  ]);
  const average = summary ? Math.round(summary.average * 100) / 100 : 0;
  const count = summary ? summary.count : 0;
  await Product.updateOne(
    { _id: productId },
    { $set: { "ratingSummary.average": average, "ratingSummary.count": count } }
  );
}

const inventoryCreate = z.object({
  variantId: objectId,
  kind: z.enum(["sellable", "spare"]).default("sellable"),
  lotCode: z.string().trim().min(1).max(100),
  onHand: z.coerce.number().int().min(0).max(1_000_000),
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000).default(5),
  reason: z.string().trim().max(500).optional(),
}).strict();

const inventoryPatch = z.object({
  onHand: z.coerce.number().int().min(0).max(1_000_000).optional(),
  lowStockThreshold: z.coerce.number().int().min(0).max(10_000).optional(),
  kind: z.enum(["sellable", "spare"]).optional(),
  reason: z.string().trim().max(500).optional(),
}).strict();

const inventoryHoldBody = z.object({
  reason: z.string().trim().max(500).optional(),
}).strict();

const couponType = z.enum(["percent", "fixed", "fixed_paise"]).transform((value) => (value === "fixed_paise" ? "fixed" : value));
const couponFields = {
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/, "Use 2-40 letters, numbers, underscores or hyphens."),
  type: couponType,
  value: z.coerce.number().int().min(1).max(10_000_000),
  minSubtotalPaise: z.coerce.number().int().min(0).optional(),
  minOrderPaise: z.coerce.number().int().min(0).optional(),
  usageLimit: z.coerce.number().int().min(1).max(1_000_000).nullable().optional(),
  active: z.boolean().default(true),
  startsAt: z.string().datetime().nullable().optional(),
  endsAt: z.string().datetime().nullable().optional(),
  expiresAt: z.string().datetime().nullable().optional(),
  productIds: z.array(objectId).max(50).optional(),
  variantIds: z.array(objectId).max(50).optional(),
};
const couponCreate = z.object(couponFields).strict().refine(
  (data) => !(data.type === "percent" && data.value > 100),
  { path: ["value"], message: "Percent discounts must be between 1 and 100." }
);
const couponPatch = z.object(couponFields).partial().strict().refine(
  (data) => !(data.type === "percent" && data.value !== undefined && data.value > 100),
  { path: ["value"], message: "Percent discounts must be between 1 and 100." }
);

function couponView(c) {
  return {
    id: String(c._id),
    code: c.code,
    type: c.type,
    value: c.value,
    minSubtotalPaise: c.minSubtotalPaise ?? 0,
    minOrderPaise: c.minSubtotalPaise ?? 0,
    usageLimit: c.usageLimit ?? null,
    redeemedCount: c.redeemedCount ?? 0,
    active: c.active,
    startsAt: c.startsAt ?? null,
    endsAt: c.endsAt ?? null,
    expiresAt: c.endsAt ?? null,
  };
}

const reviewPatch = z.object({
  status: z.enum(["pending", "published", "rejected"]),
}).strict();

const homeSchema = z.object({
  hero: z.object({
    title: z.string().trim().max(160).optional(),
    description: z.string().trim().max(400).optional(),
    productSlug: z.string().trim().max(100).optional(),
  }).optional(),
  features: z.array(z.object({
    title: z.string().trim().min(1).max(120),
    description: z.string().trim().min(1).max(300),
  })).max(8).optional(),
  testimonials: z.array(z.object({
    quote: z.string().trim().min(1).max(400),
    author: z.string().trim().min(1).max(80),
  })).max(12).optional(),
}).strict();

const staffCreate = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).max(72).refine(value => Buffer.byteLength(value, "utf8") <= 72, "Use at most 72 password bytes."),
  role: z.enum(["staff", "super_admin", "vendor"]).default("staff"),
  permissions: z.array(z.string().trim().max(50)).default(["orders:read", "catalog:read", "inventory:read"]),
}).strict();

const staffPatch = z.object({
  role: z.enum(["staff", "super_admin"]).optional(),
  permissions: z.array(z.string().trim().max(50)).optional(),
  blocked: z.boolean().optional(),
}).strict();

const ticketCreate = z.object({
  orderId: objectId.optional(),
  email: z.string().trim().toLowerCase().email().max(254),
  subject: z.string().trim().min(1).max(200),
  reason: z.string().trim().max(500).optional(),
}).strict();

const ticketPatch = z.object({
  status: z.enum(["open", "in_progress", "resolved", "closed"]).optional(),
  resolution: z.string().trim().max(1000).optional(),
}).strict();

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);
const maxImageBytes = 10 * 1024 * 1024;
const mediaSignSchema = z.object({
  folder: z.literal("purecap").default("purecap"),
  files: z.array(z.object({
    filename: z.string().trim().min(1).max(200),
    contentType: z.string().trim().max(100),
    sizeBytes: z.coerce.number().int().min(1).max(100_000_000),
  }).strict()).min(1).max(20),
}).strict();

function signCloudinaryFolder(config, folder, timestamp, publicId) {
  const toSign = `folder=${folder}&overwrite=false&public_id=${publicId}&timestamp=${timestamp}${config.cloudinaryApiSecret}`;
  return createHash("sha1").update(toSign).digest("hex");
}

export function adminCrudHandlers(config) {
  return {
    // Inventory
    async listInventory(req, res) {
      assertDbReady();
      await releaseExpiredReservations();
      const kindQuery = req.query?.kind;
      const filter = kindQuery === "sellable" || kindQuery === "spare"
        ? (kindQuery === "sellable" ? sellableLots : { kind: "spare" })
        : {};
      const lots = await Inventory.find(filter).sort({ updatedAt: -1 }).limit(100).lean();
      const variants = await Variant.find({ _id: { $in: lots.map((l) => l.variantId) } }).lean();
      const byVar = new Map(variants.map((v) => [String(v._id), v]));
      return send(res, lots.map((l) => ({
        id: String(l._id),
        variantId: String(l.variantId),
        kind: l.kind || "sellable",
        sku: byVar.get(String(l.variantId))?.sku ?? "UNKNOWN",
        color: byVar.get(String(l.variantId))?.color ?? "",
        capacityMl: byVar.get(String(l.variantId))?.capacityMl ?? 0,
        lotCode: l.lotCode,
        onHand: l.onHand,
        reserved: l.reserved,
        held: l.held,
        lowStockThreshold: l.lowStockThreshold,
        status: l.status,
        holdReason: l.holdReason,
        vendorId: l.vendorId ? String(l.vendorId) : null,
        vendorReport: l.vendorReport?.at ? l.vendorReport : null,
      })));
    },
    async assignInventoryVendor(req, res) {
      assertDbReady();
      const { vendorId } = z.object({ vendorId: objectId.nullable() }).strict().parse(req.body);
      if (vendorId && !await User.exists({ _id: vendorId, accountType: "staff", role: "vendor", blockedAt: null })) {
        throw new ApiError(404, "VENDOR_NOT_FOUND", "Active vendor account not found.");
      }
      const lot = await Inventory.findById(req.params.id).select("vendorId").lean();
      if (!lot) throw new ApiError(404, "LOT_NOT_FOUND", "Inventory lot not found.");
      if ((lot.vendorId ? String(lot.vendorId) : null) === vendorId) return send(res, { vendorId });
      const result = await Inventory.updateOne(
        { _id: lot._id, vendorId: lot.vendorId ?? null },
        { $set: { vendorId }, $unset: { vendorReport: "" } },
      );
      if (!result.matchedCount) throw new ApiError(409, "ASSIGNMENT_CHANGED", "The assignment changed. Refresh and try again.");
      await recordAudit(req, { action: "inventory.assign_vendor", targetType: "Inventory", targetId: lot._id, metadata: { vendorId } });
      return send(res, { vendorId });
    },
    async createInventory(req, res) {
      assertDbReady();
      const input = inventoryCreate.parse(req.body);
      const variant = await Variant.findById(input.variantId).lean();
      if (!variant) throw new ApiError(404, "VARIANT_NOT_FOUND", "Variant not found.");
      const lot = await Inventory.create({
        variantId: input.variantId,
        kind: input.kind,
        lotCode: input.lotCode,
        onHand: input.onHand,
        reserved: 0,
        held: 0,
        status: "available",
        lowStockThreshold: input.lowStockThreshold,
        movements: [{
          actorId: req.user._id,
          kind: "receipt",
          quantity: input.onHand,
          reason: input.reason || `Initial ${input.kind} lot receipt`,
        }],
      });
      await recordAudit(req, { action: "inventory.create", targetType: "Inventory", targetId: lot._id, metadata: { variantId: String(lot.variantId), kind: lot.kind, lotCode: lot.lotCode, onHand: lot.onHand } });
      return send(res, {
        id: String(lot._id),
        variantId: String(lot.variantId),
        kind: lot.kind,
        sku: variant.sku,
        lotCode: lot.lotCode,
        onHand: lot.onHand,
        reserved: lot.reserved,
        held: lot.held,
        lowStockThreshold: lot.lowStockThreshold,
        status: lot.status,
      }, { status: 201 });
    },
    async patchInventory(req, res) {
      assertDbReady();
      const input = inventoryPatch.parse(req.body);
      const lot = await mongoose.connection.transaction(async session => {
        const lot = await Inventory.findById(req.params.id).session(session);
        if (!lot) throw new ApiError(404, "INVENTORY_NOT_FOUND", "Inventory lot not found.");
        if (input.onHand !== undefined && input.onHand !== lot.onHand) {
          const delta = input.onHand - lot.onHand;
          lot.onHand = input.onHand;
          lot.movements.push({
            actorId: req.user._id,
            kind: "adjustment",
            quantity: delta,
            reason: input.reason || "Admin stock adjustment",
          });
        }
        if (input.lowStockThreshold !== undefined) lot.lowStockThreshold = input.lowStockThreshold;
        if (input.kind === "spare" && lot.reserved > 0) {
          throw new ApiError(409, "RESERVED_LOT", "Reserved stock must remain sellable.");
        }
        if (input.kind !== undefined) lot.kind = input.kind;
        return lot.save({ session });
      });
      await recordAudit(req, { action: "inventory.adjust", targetType: "Inventory", targetId: lot._id, metadata: { onHand: lot.onHand, kind: lot.kind, reason: input.reason } });
      return send(res, {
        id: String(lot._id),
        variantId: String(lot.variantId),
        kind: lot.kind || "sellable",
        lotCode: lot.lotCode,
        onHand: lot.onHand,
        reserved: lot.reserved,
        held: lot.held,
        lowStockThreshold: lot.lowStockThreshold,
        status: lot.status,
      });
    },
    async holdInventory(req, res) {
      assertDbReady();
      const { reason } = inventoryHoldBody.parse(req.body || {});
      const lot = await mongoose.connection.transaction(async session => {
        const lot = await Inventory.findById(req.params.id).session(session);
        if (!lot) throw new ApiError(404, "INVENTORY_NOT_FOUND", "Inventory lot not found.");
        lot.status = "held";
        if (reason !== undefined) lot.holdReason = reason;
        lot.movements.push({
          actorId: req.user._id,
          kind: "hold",
          quantity: lot.onHand,
          reason: reason || "Quality hold",
        });
        return lot.save({ session });
      });
      const [affectedOrders, affectedShipments] = await Promise.all([
        Order.find({ "allocations.inventoryId": lot._id }).select("reference fulfillmentStatus paymentStatus").limit(50).lean(),
        Shipment.find({ "lines.inventoryId": lot._id, status: { $in: ["shipped", "delivered"] } }).select("orderId carrier trackingId status").limit(50).lean(),
      ]);
      await recordAudit(req, {
        action: "inventory.hold",
        targetType: "Inventory",
        targetId: lot._id,
        metadata: { lotCode: lot.lotCode, reason: lot.holdReason, affectedOrders: affectedOrders.length, affectedShipments: affectedShipments.length },
      });
      return send(res, {
        id: String(lot._id),
        status: lot.status,
        holdReason: lot.holdReason,
        affectedOrders: affectedOrders.map((o) => ({ id: String(o._id), reference: o.reference, fulfillmentStatus: o.fulfillmentStatus })),
        affectedShipments: affectedShipments.map((s) => ({ id: String(s._id), orderId: String(s.orderId), carrier: s.carrier, trackingId: s.trackingId, status: s.status })),
      });
    },
    async releaseInventory(req, res) {
      assertDbReady();
      const { reason } = inventoryHoldBody.parse(req.body || {});
      const lot = await mongoose.connection.transaction(async session => {
        const lot = await Inventory.findById(req.params.id).session(session);
        if (!lot) throw new ApiError(404, "INVENTORY_NOT_FOUND", "Inventory lot not found.");
        lot.status = "available";
        lot.holdReason = undefined;
        lot.movements.push({
          actorId: req.user._id,
          kind: "unhold",
          quantity: lot.onHand,
          reason: reason || "Quality release",
        });
        return lot.save({ session });
      });
      await recordAudit(req, { action: "inventory.release", targetType: "Inventory", targetId: lot._id, metadata: { lotCode: lot.lotCode, reason } });
      return send(res, { id: String(lot._id), status: lot.status });
    },

    // Coupons
    async listCoupons(_req, res) {
      assertDbReady();
      const coupons = await Coupon.find({}).sort({ createdAt: -1 }).limit(100).lean();
      return send(res, coupons.map(couponView));
    },
    async createCoupon(req, res) {
      assertDbReady();
      const input = couponCreate.parse(req.body);
      const endDate = input.endsAt ?? input.expiresAt;
      const created = await Coupon.create({
        code: input.code,
        type: input.type,
        value: input.value,
        minSubtotalPaise: input.minSubtotalPaise ?? input.minOrderPaise ?? 0,
        usageLimit: input.usageLimit ?? null,
        active: input.active,
        startsAt: input.startsAt ? new Date(input.startsAt) : new Date(),
        endsAt: endDate ? new Date(endDate) : null,
        productIds: input.productIds || [],
        variantIds: input.variantIds || [],
      });
      await recordAudit(req, { action: "coupon.create", targetType: "Coupon", targetId: created._id, metadata: { code: created.code, type: created.type, value: created.value } });
      return send(res, couponView(created), { status: 201 });
    },
    async patchCoupon(req, res) {
      assertDbReady();
      const input = couponPatch.parse(req.body);
      const coupon = await Coupon.findById(req.params.id);
      if (!coupon) throw new ApiError(404, "COUPON_NOT_FOUND", "Coupon not found.");
      if (input.code !== undefined) coupon.code = input.code;
      if (input.type !== undefined) coupon.type = input.type;
      if (input.value !== undefined) coupon.value = input.value;
      if (input.minSubtotalPaise !== undefined || input.minOrderPaise !== undefined) {
        coupon.minSubtotalPaise = input.minSubtotalPaise ?? input.minOrderPaise;
      }
      if (input.usageLimit !== undefined) coupon.usageLimit = input.usageLimit;
      if (input.active !== undefined) coupon.active = input.active;
      if (input.startsAt !== undefined) coupon.startsAt = input.startsAt ? new Date(input.startsAt) : new Date();
      if (input.endsAt !== undefined || input.expiresAt !== undefined) {
        const endDate = input.endsAt ?? input.expiresAt;
        coupon.endsAt = endDate ? new Date(endDate) : null;
      }
      if (input.productIds !== undefined) coupon.productIds = input.productIds;
      if (input.variantIds !== undefined) coupon.variantIds = input.variantIds;
      await coupon.save();
      await recordAudit(req, { action: "coupon.update", targetType: "Coupon", targetId: coupon._id, metadata: { code: coupon.code, fields: Object.keys(input) } });
      return send(res, couponView(coupon));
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
      const updated = await Review.findByIdAndUpdate(
        req.params.id,
        { $set: { status, moderatedBy: req.user._id, moderatedAt: new Date() } },
        { returnDocument: "after" }
      ).lean();
      if (!updated) throw new ApiError(404, "REVIEW_NOT_FOUND", "Review not found.");
      await syncProductRating(updated.productId);
      await recordAudit(req, { action: "review.moderate", targetType: "Review", targetId: updated._id, metadata: { status } });
      return send(res, { id: String(updated._id), status: updated.status });
    },
    async deleteReview(req, res) {
      assertDbReady();
      const deleted = await Review.findByIdAndDelete(req.params.id).lean();
      if (!deleted) throw new ApiError(404, "REVIEW_NOT_FOUND", "Review not found.");
      await syncProductRating(deleted.productId);
      await recordAudit(req, { action: "review.delete", targetType: "Review", targetId: req.params.id, metadata: { productId: String(deleted.productId) } });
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
      const now = new Date();
      const user = await User.findOneAndUpdate(
        { _id: req.params.id, accountType: "customer" },
        { $set: { blockedAt: blocked ? now : null } },
        { returnDocument: "after" }
      ).lean();
      if (!user) throw new ApiError(404, "USER_NOT_FOUND", "Customer not found.");
      if (blocked) {
        await RefreshSession.updateMany({ userId: user._id, revokedAt: null }, { $set: { revokedAt: now } });
      }
      await recordAudit(req, { action: "customer.status", targetType: "User", targetId: user._id, metadata: { blocked } });
      return send(res, { id: String(user._id), blocked: Boolean(user.blockedAt) });
    },

    // Homepage CMS
    async getHomeContent(_req, res) {
      assertDbReady();
      const doc = await HomepageContent.findOne({ key: "home" }).lean();
      return send(res, { draft: doc?.draft ?? {}, published: doc?.published ?? {}, version: doc?.version ?? 0, publishedAt: doc?.publishedAt ?? null });
    },
    async putHomeContent(req, res) {
      assertDbReady();
      const draft = homeSchema.parse(req.body);
      const doc = await HomepageContent.findOneAndUpdate(
        { key: "home" },
        { $set: { draft, updatedBy: req.user._id } },
        { upsert: true, returnDocument: "after" }
      ).lean();
      await recordAudit(req, { action: "content.home.draft", targetType: "HomepageContent", targetId: doc._id, metadata: { hasHero: Boolean(draft.hero), testimonialsCount: draft.testimonials?.length ?? 0 } });
      return send(res, { draft: doc.draft, published: doc.published });
    },
    async publishHomeContent(req, res) {
      assertDbReady();
      const doc = await HomepageContent.findOne({ key: "home" });
      if (!doc) throw new ApiError(404, "CONTENT_NOT_FOUND", "No homepage draft found.");
      doc.published = doc.draft;
      doc.publishedAt = new Date();
      doc.publishedBy = req.user._id;
      doc.version = (doc.version || 0) + 1;
      await doc.save();
      await recordAudit(req, { action: "content.home.publish", targetType: "HomepageContent", targetId: doc._id, metadata: { version: doc.version } });
      return send(res, { published: doc.published, version: doc.version, publishedAt: doc.publishedAt });
    },

    // Staff management & audit (super_admin)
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
        permissions: input.role === "vendor" ? [] : input.permissions,
        passwordHash: await bcrypt.hash(input.password, 12),
        verifiedAt: new Date(),
      });
      await recordAudit(req, { action: "staff.create", targetType: "User", targetId: created._id, metadata: { role: created.role, permissions: created.permissions } });
      return send(res, { id: String(created._id), name: created.name, email: created.email, role: created.role, permissions: created.permissions || [] }, { status: 201 });
    },
    async patchStaff(req, res) {
      assertDbReady();
      const input = staffPatch.parse(req.body);
      if (req.params.id.toLowerCase() === String(req.user._id)) {
        if (input.blocked === true) {
          throw new ApiError(409, "SELF_ACTION_FORBIDDEN", "You cannot block your own super admin account.");
        }
        if (input.role && input.role !== "super_admin") {
          throw new ApiError(409, "SELF_ACTION_FORBIDDEN", "You cannot demote your own super admin account.");
        }
      }
      const update = {
        ...(input.role ? { role: input.role } : {}),
        ...(input.permissions ? { permissions: input.permissions } : {}),
        ...(input.blocked !== undefined ? { blockedAt: input.blocked ? new Date() : null } : {}),
      };
      const filter = { _id: req.params.id, accountType: "staff" };
      if (input.role !== undefined || input.permissions !== undefined) filter.role = { $ne: "vendor" };
      const updated = await mongoose.connection.transaction(async session => {
        const staff = await User.findOneAndUpdate(filter, { $set: update }, { returnDocument: "after", session }).lean();
        if (!staff) throw new ApiError(404, "USER_NOT_FOUND", "Staff member not found.");
        if (input.blocked || input.role !== undefined || input.permissions !== undefined) {
          await RefreshSession.updateMany({ userId: staff._id, revokedAt: null },
            { $set: { revokedAt: new Date() } }, { session });
        }
        return staff;
      });
      await recordAudit(req, { action: "staff.update", targetType: "User", targetId: updated._id, metadata: { fields: Object.keys(input), role: updated.role, blocked: Boolean(updated.blockedAt) } });
      return send(res, { id: String(updated._id), role: updated.role, permissions: updated.permissions || [], blocked: Boolean(updated.blockedAt) });
    },
    async listAudit(_req, res) {
      assertDbReady();
      const events = await AuditEvent.find({}).sort({ createdAt: -1 }).limit(100).lean();
      const actorIds = [...new Set(events.map((e) => String(e.actorId)))];
      const actors = await User.find({ _id: { $in: actorIds } }).select("name email").lean();
      const actorMap = new Map(actors.map((a) => [String(a._id), a]));
      return send(res, events.map((e) => {
        const actor = actorMap.get(String(e.actorId));
        return {
          id: String(e._id),
          action: e.action,
          targetType: e.targetType,
          targetId: e.targetId,
          metadata: e.metadata,
          actor: actor ? { id: String(actor._id), name: actor.name, email: actor.email } : { id: String(e.actorId) },
          createdAt: e.createdAt,
        };
      }));
    },

    // Support & Invoices & Media Sign & Notifications
    async listSupport(_req, res) {
      assertDbReady();
      const tickets = await SupportTicket.find({}).sort({ createdAt: -1 }).limit(100).lean();
      return send(res, tickets.map((t) => ({
        id: String(t._id),
        orderId: t.orderId ? String(t.orderId) : undefined,
        email: t.email,
        subject: t.subject,
        reason: t.reason,
        status: t.status,
        resolution: t.resolution,
        createdAt: t.createdAt,
      })));
    },
    async createSupport(req, res) {
      assertDbReady();
      const input = ticketCreate.parse(req.body);
      const created = await SupportTicket.create(input);
      await recordAudit(req, { action: "support.create", targetType: "SupportTicket", targetId: created._id, metadata: { email: created.email, subject: created.subject } });
      return send(res, { id: String(created._id), status: created.status }, { status: 201 });
    },
    async patchSupport(req, res) {
      assertDbReady();
      const input = ticketPatch.parse(req.body);
      const updated = await SupportTicket.findByIdAndUpdate(req.params.id, { $set: input }, { returnDocument: "after" }).lean();
      if (!updated) throw new ApiError(404, "TICKET_NOT_FOUND", "Support ticket not found.");
      await recordAudit(req, { action: "support.update", targetType: "SupportTicket", targetId: updated._id, metadata: input });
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
      const { folder, files } = mediaSignSchema.parse(req.body || {});
      const timestamp = Math.floor(Date.now() / 1000);
      const results = files.map((file) => {
        if (!allowedImageTypes.has(file.contentType)) {
          return { filename: file.filename, ok: false, error: "Unsupported image type. Use JPEG, PNG, WebP or AVIF." };
        }
        if (file.sizeBytes > maxImageBytes) {
          return { filename: file.filename, ok: false, error: "File exceeds the 10 MB limit." };
        }
        const publicId = randomUUID();
        return {
          publicId,
          filename: file.filename,
          ok: true,
          cloudName: config.cloudinaryCloudName,
          apiKey: config.cloudinaryApiKey,
          timestamp,
          folder,
          signature: signCloudinaryFolder(config, folder, timestamp, publicId),
        };
      });
      return send(res, { cloudName: config.cloudinaryCloudName, apiKey: config.cloudinaryApiKey, timestamp, folder, files: results });
    },
    async triggerAbandonedCarts(req, res) {
      assertDbReady();
      const { olderThanHours } = z.object({ olderThanHours: z.coerce.number().min(1).max(720).default(24) }).strict().parse(req.body || {});
      const summary = await dispatchAbandonedCartReminders(config, { olderThanHours });
      await recordAudit(req, { action: "notifications.abandoned_carts", targetType: "NotificationJob", targetId: "batch", metadata: summary });
      return send(res, summary);
    },
    async listSubscribers(_req, res) {
      assertDbReady();
      const [totalSubscribed, totalUnsubscribed, rows] = await Promise.all([
        NewsletterSubscriber.countDocuments({ status: "subscribed" }),
        NewsletterSubscriber.countDocuments({ status: "unsubscribed" }),
        NewsletterSubscriber.find({}).sort({ updatedAt: -1 }).limit(100).lean(),
      ]);
      return send(res, {
        totalSubscribed,
        totalUnsubscribed,
        subscribers: rows.map((row) => ({
          id: String(row._id),
          email: row.email,
          name: row.name,
          source: row.source || "footer",
          status: row.status,
          subscribedAt: row.subscribedAt,
        })),
      });
    },
    async sendProductUpdate(req, res) {
      assertDbReady();
      const input = z.object({
        subject: z.string().trim().min(3).max(140),
        headline: z.string().trim().min(3).max(160),
        message: z.string().trim().min(10).max(2000),
        productSlug: slug.optional(),
        campaignId: z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9_-]+$/).optional(),
      }).strict().parse(req.body || {});
      const campaignId = input.campaignId || `update-${Date.now().toString(36)}`;
      const summary = await dispatchProductUpdateCampaign(config, { ...input, campaignId });
      await recordAudit(req, {
        action: "notifications.product_update",
        targetType: "NotificationJob",
        targetId: campaignId,
        metadata: { subject: input.subject, productSlug: input.productSlug, ...summary },
      });
      return send(res, { campaignId, ...summary });
    },
  };
}
