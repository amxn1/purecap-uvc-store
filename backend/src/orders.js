import { sellableLots } from "./inventory-filter.js";
import mongoose from "mongoose";
import { z } from "zod";
import { recordAudit } from "./audit.js";
import { ApiError, send } from "./http.js";
import { Inventory, Order, PaymentAttempt, Refund, Shipment } from "./models/index.js";
import { dispatchOrderNotification } from "./notifications.js";

const pagination = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20)
};
/** @type {readonly ["pending", "processing", "shipped", "delivered", "cancelled", "on_hold"]} */
const fulfillmentStates = ["pending", "processing", "shipped", "delivered", "cancelled", "on_hold"];
/** @type {readonly ["unpaid", "pending", "paid", "failed", "partially_refunded", "refunded"]} */
const paymentStates = ["unpaid", "pending", "paid", "failed", "partially_refunded", "refunded"];
const optionalNote = z.string().trim().max(500).optional();
const shipmentInput = z.object({
  carrier: z.string().trim().min(1).max(100),
  trackingId: z.string().trim().min(1).max(160),
  trackingUrl: z.string().trim().max(2048).url().refine((value) => value.startsWith("https://"),
    "Use an HTTPS tracking URL.").optional(),
  note: optionalNote
}).strict();

function assertDbReady() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "MongoDB is not connected.");
  }
}

function orderMissing() {
  return new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
}

function conflict(message) {
  return new ApiError(409, "INVALID_ORDER_STATE", message);
}

/**
 * @param {any} order
 * @returns {Array<{ lineId: any; inventoryId: any; quantity: number }>}
 */
function allocationList(order) {
  return Array.isArray(order?.allocations) ? Array.from(order.allocations) : [];
}

/**
 * @param {Record<string, any>} shipment
 */
function shipmentView(shipment) {
  const { _id, orderId, carrier, trackingId, trackingUrl, status, shippedAt, deliveredAt, events } = shipment;
  return { id: String(_id), orderId: String(orderId), carrier, trackingId, trackingUrl, status, shippedAt, deliveredAt,
    events: (events || []).map(({ status: eventStatus, at }) => ({ status: eventStatus, at })) };
}

/**
 * @param {Record<string, any>} order
 * @param {{ shipments?: Record<string, any>[]; staff?: boolean }} [options]
 */
function orderView(order, options = {}) {
  const { shipments, paymentAttempts, refunds, staff = false } = options;
  const { _id, reference, items, currency, subtotalPaise, shippingPaise, discountPaise, totalPaise, refundedPaise = 0,
    paymentStatus, fulfillmentStatus, createdAt, isDevelopmentFixture, shippingAddress, guestEmail, statusHistory } = order;
  return {
    id: String(_id), reference, items, currency, subtotalPaise, shippingPaise, discountPaise, totalPaise, refundedPaise,
    paymentStatus, fulfillmentStatus, createdAt, isDevelopmentFixture,
    ...(staff ? { shippingAddress, guestEmail } : {}),
    ...(staff && paymentAttempts ? {
      paymentAttempts: paymentAttempts.map((a) => ({
        id: String(a._id),
        provider: a.provider,
        providerOrderId: a.providerOrderId,
        providerPaymentId: a.providerPaymentId,
        amountPaise: a.amountPaise,
        status: a.status,
        capturedAt: a.capturedAt,
      })),
    } : {}),
    ...(staff && refunds ? {
      refunds: refunds.map((r) => ({
        id: String(r._id),
        providerRefundId: r.providerRefundId,
        ...(order.pendingRefundPaise && r.status === "pending" && !r.providerRefundId ? { retryKey: r.idempotencyKey } : {}),
        amountPaise: r.amountPaise,
        status: r.status,
        reason: r.reason,
        createdAt: r.createdAt,
      })),
    } : {}),
    ...(shipments ? { shipments: shipments.map(shipmentView),
      timeline: (statusHistory || []).map(({ status, at }) => ({ status, at })) } : {})
  };
}

/**
 * @param {Record<string, any>} filter
 * @param {{ page?: number; limit?: number }} pageInput
 * @param {boolean} staff
 * @param {any} res
 */
async function pagedOrders(filter, pageInput, staff, res) {
  assertDbReady();
  const page = pageInput.page ?? 1;
  const limit = pageInput.limit ?? 20;
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Order.countDocuments(filter)
  ]);
  return send(res, orders.map((order) => orderView(order, { staff })), { meta: { page, limit, total } });
}

async function orderDetails(filter, staff, res) {
  assertDbReady();
  const order = await Order.findOne(filter).lean();
  if (!order) throw orderMissing();
  const [shipments, paymentAttempts, refunds] = await Promise.all([
    Shipment.find({ orderId: order._id }).sort({ createdAt: -1, _id: 1 }).lean(),
    staff ? PaymentAttempt.find({ orderId: order._id }).sort({ createdAt: -1 }).lean() : Promise.resolve(undefined),
    staff ? Refund.find({ orderId: order._id }).sort({ createdAt: -1 }).lean() : Promise.resolve(undefined),
  ]);
  return send(res, orderView(order, { shipments, paymentAttempts, refunds, staff }));
}

// Only explicit development fixtures may bypass payment and stock requirements.
function fulfillmentFilter(config) {
  const paid = {
    paymentStatus: { $in: ["paid", "partially_refunded"] },
    pendingRefundPaise: { $in: [null, 0] },
    $expr: { $lt: [{ $ifNull: ["$refundedPaise", 0] }, "$totalPaise"] },
  };
  return config.production ? paid : { $or: [paid, { isDevelopmentFixture: true }] };
}

export function orderHandlers(config) {
  return {
    customerOrders(req, res) {
      return pagedOrders({ userId: req.user._id, isDevelopmentFixture: false },
        z.object(pagination).strict().parse(req.query), false, res);
    },
    customerOrder(req, res) {
      return orderDetails({ _id: req.params.id, userId: req.user._id, isDevelopmentFixture: false }, false, res);
    },
    adminOrders(req, res) {
      const { page, limit, reference, fulfillmentStatus, paymentStatus } = z.object({
        ...pagination,
        reference: z.string().trim().min(1).max(80).optional(),
        fulfillmentStatus: z.enum(fulfillmentStates).optional(),
        paymentStatus: z.enum(paymentStates).optional()
      }).strict().parse(req.query);
      const filter = {};
      if (reference) filter.reference = reference;
      if (fulfillmentStatus) filter.fulfillmentStatus = fulfillmentStatus;
      if (paymentStatus) filter.paymentStatus = paymentStatus;
      if (config.production) filter.isDevelopmentFixture = false;
      return pagedOrders(filter, { page, limit }, true, res);
    },
    adminOrder(req, res) {
      const filter = { _id: req.params.id };
      if (config.production) filter.isDevelopmentFixture = false;
      return orderDetails(filter, true, res);
    },
    async processing(req, res) {
      assertDbReady();
      const { status, note } = z.object({ status: z.literal("processing"), note: optionalNote }).strict().parse(req.body);
      const filter = { _id: req.params.id, ...(config.production ? { isDevelopmentFixture: false } : {}) };
      const existing = await Order.findOne(filter).select("_id").lean();
      if (!existing) throw orderMissing();
      const order = await Order.findOneAndUpdate({ ...filter, ...fulfillmentFilter(config), fulfillmentStatus: "pending" },
        { $set: { fulfillmentStatus: status }, $push: { statusHistory: { status, note, actorId: req.user._id } } },
        { returnDocument: "after", runValidators: true });
      if (!order) throw conflict("Processing requires a pending order with captured payment and no outstanding refund.");
      await recordAudit(req, { action: "order.processing", targetType: "Order", targetId: order._id, metadata: { reference: order.reference, note } });
      return send(res, orderView(order, { staff: true }));
    },
    async ship(req, res) {
      assertDbReady();
      const { note, ...tracking } = shipmentInput.parse(req.body);
      const { order, shipment } = await mongoose.connection.transaction(async (session) => {
        const filter = { _id: req.params.id, ...(config.production ? { isDevelopmentFixture: false } : {}) };
        const order = await Order.findOne(filter).session(session);
        if (!order) throw orderMissing();
        if (order.fulfillmentStatus !== "processing") throw conflict("The order must be processing.");
        const allocations = allocationList(order);
        if (!order.isDevelopmentFixture) {
          if (!await Order.exists({ ...filter, ...fulfillmentFilter(config) }).session(session)) {
            throw conflict("Shipment requires captured payment and no outstanding refund.");
          }
          const remaining = new Map(order.items.map((line) => [String(line._id), line.quantity]));
          for (const allocation of allocations) {
            const id = String(allocation.lineId);
            if (!remaining.has(id)) throw conflict("Invalid order allocation.");
            remaining.set(id, remaining.get(id) - allocation.quantity);
          }
          if ([...remaining.values()].some((qty) => qty !== 0)) throw conflict("Order allocation is incomplete.");
        }
        const inventoryIds = allocations.map((allocation) => String(allocation.inventoryId));
        if (inventoryIds.length > 0) {
          const availableLots = await Inventory.countDocuments({ _id: { $in: inventoryIds }, status: "available" }).session(session);
          if (availableLots !== new Set(inventoryIds).size) throw conflict("An allocated batch is held or missing.");
        }
        const at = new Date();
        const actorId = req.user._id;
        for (const alloc of allocations) {
          const line = order.items.id(alloc.lineId);
          const result = await Inventory.updateOne(
            { _id: alloc.inventoryId, variantId: line?.variantId, ...sellableLots, status: "available", reserved: { $gte: alloc.quantity }, onHand: { $gte: alloc.quantity } },
            {
              $inc: { onHand: -alloc.quantity, reserved: -alloc.quantity },
              $push: { movements: { actorId, orderId: order._id, kind: "ship", quantity: -alloc.quantity, reason: "Order shipped" } },
            },
            { session },
          );
          if (!result.modifiedCount) throw conflict("Allocated stock is unavailable.");
        }
        const event = { status: "shipped", at, note, actorId };
        order.fulfillmentStatus = "shipped";
        order.statusHistory.push(event);
        await order.save({ session });
        const [created] = await Shipment.create([{ ...tracking, orderId: order._id, status: "shipped", shippedAt: at,
          events: [event], lines: allocations.map(({ lineId, inventoryId, quantity }) =>
            ({ lineId, inventoryId, quantity })) }], { session });
        return { order, shipment: created };
      });
      await recordAudit(req, { action: "order.ship", targetType: "Order", targetId: order._id, metadata: { shipmentId: String(shipment._id), carrier: shipment.carrier, trackingId: shipment.trackingId } });
      await dispatchOrderNotification(config, { kind: "order_shipped", order, shipment }).catch(() => {});
      return send(res, shipmentView(shipment), { status: 201 });
    },
    async deliver(req, res) {
      assertDbReady();
      const { note } = z.object({ status: z.literal("delivered"), note: optionalNote }).strict().parse(req.body);
      const { order, shipment } = await mongoose.connection.transaction(async (session) => {
        const tracking = await Shipment.findById(req.params.id).session(session);
        if (!tracking) throw new ApiError(404, "SHIPMENT_NOT_FOUND", "Shipment not found.");
        const order = await Order.findOne({ _id: tracking.orderId, ...(config.production ? { isDevelopmentFixture: false } : {}) }).session(session);
        if (!order) throw orderMissing();
        if (tracking.status !== "shipped" || order.fulfillmentStatus !== "shipped") {
          throw conflict("Only shipped orders can be delivered.");
        }
        const at = new Date();
        const event = { status: "delivered", at, note, actorId: req.user._id };
        tracking.status = "delivered";
        tracking.deliveredAt = at;
        tracking.events.push(event);
        order.fulfillmentStatus = "delivered";
        order.statusHistory.push(event);
        await tracking.save({ session });
        await order.save({ session });
        return { order, shipment: tracking };
      });
      await recordAudit(req, { action: "order.deliver", targetType: "Order", targetId: order._id, metadata: { shipmentId: String(shipment._id), note } });
      await dispatchOrderNotification(config, { kind: "order_delivered", order, shipment }).catch(() => {});
      return send(res, shipmentView(shipment));
    }
  };
}
