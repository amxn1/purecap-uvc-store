import { createHash, createHmac, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { recordAudit } from "./audit.js";
import { requireRole } from "./auth.js";
import { paymentsEnabled } from "./config.js";
import { ApiError, objectId, send } from "./http.js";
import {
  Cart,
  Coupon,
  Inventory,
  Order,
  PaymentAttempt,
  Product,
  ProviderEvent,
  Refund,
  Reservation,
  Variant,
} from "./models/index.js";
import { dispatchOrderNotification } from "./notifications.js";
import { createRazorpayClient, verifyCheckoutSignature, verifyWebhookSignature } from "./razorpay.js";

const addressSchema = z.object({
  name: z.string().trim().min(1).max(100),
  phone: z.string().trim().min(6).max(20),
  line1: z.string().trim().min(1).max(200),
  line2: z.string().trim().max(200).optional(),
  city: z.string().trim().min(1).max(100),
  state: z.string().trim().min(1).max(100),
  pincode: z.string().regex(/^[1-9]\d{5}$/),
}).strict();

const sessionSchema = z.object({
  items: z.array(z.object({
    variantId: objectId,
    quantity: z.number().int().min(1).max(10),
  }).strict()).min(1).max(20),
  shippingAddress: addressSchema,
  guestEmail: z.string().trim().toLowerCase().email().max(254).optional(),
  couponCode: z.string().trim().min(1).max(40).optional(),
  idempotencyKey: z.string().trim().min(8).max(160),
}).strict();

const verifySchema = z.object({
  orderId: objectId,
  razorpayOrderId: z.string().trim().min(1).max(160),
  razorpayPaymentId: z.string().trim().min(1).max(160),
  razorpaySignature: z.string().trim().min(1).max(256),
}).strict();

const refundSchema = z.object({
  amountPaise: z.coerce.number().int().min(1).max(100_000_000).optional(),
  reason: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(4).max(160).optional(),
}).strict();

function assertPaymentsReady(config) {
  if (!paymentsEnabled(config)) {
    throw new ApiError(503, "PAYMENTS_DISABLED", "Online payments are not enabled.");
  }
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "MongoDB is not connected.");
  }
}

export function optionalCustomer(config) {
  const strictAuth = requireRole(config, "customer");
  return async (req, res, next) => {
    const auth = req.get("Authorization") || "";
    if (!/^Bearer \S+$/i.test(auth)) {
      req.user = null;
      return next();
    }
    return strictAuth(req, res, next);
  };
}

function generateOrderReference() {
  const datePart = new Date().toISOString().slice(2, 10).replaceAll("-", "");
  const randPart = randomBytes(3).toString("hex").toUpperCase();
  return `PC-${datePart}-${randPart}`;
}

function signGuestTrackingToken(config, orderId, email) {
  if (!config.challengeSecret || !email) return undefined;
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ id: String(orderId), email, exp })).toString("base64url");
  const sig = createHmac("sha256", config.challengeSecret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

async function releaseReservationLots(reservation, status, session = null) {
  for (const line of reservation.lines || []) {
    await Inventory.updateOne(
      { _id: line.inventoryId, reserved: { $gte: line.quantity } },
      {
        $inc: { reserved: -line.quantity },
        $push: {
          movements: {
            orderId: reservation.orderId,
            kind: "release",
            quantity: line.quantity,
            reason: status === "expired" ? "Reservation expired" : "Unpaid checkout released",
          },
        },
      },
      session ? { session } : undefined,
    );
  }
}

async function restoreCouponRedemption(orderId, couponCode) {
  if (!couponCode) return;
  await Coupon.updateOne(
    { code: couponCode, "redemptions.orderId": orderId, redeemedCount: { $gt: 0 } },
    {
      $inc: { redeemedCount: -1 },
      $pull: { redemptions: { orderId } },
    },
  );
}

/**
 * Atomically expire overdue unpaid reservations and restore their reserved inventory.
 */
export async function releaseExpiredReservations() {
  if (mongoose.connection.readyState !== 1) return 0;
  const now = new Date();
  let released = 0;
  for (;;) {
    const expired = await Reservation.findOneAndUpdate(
      { status: "active", expiresAt: { $lte: now } },
      { $set: { status: "expired", releasedAt: now } },
      { new: true },
    );
    if (!expired) break;
    await releaseReservationLots(expired, "expired");
    const expiredOrder = await Order.findOneAndUpdate(
      { _id: expired.orderId, paymentStatus: { $in: ["unpaid", "pending"] } },
      {
        $set: { paymentStatus: "failed", fulfillmentStatus: "cancelled" },
        $push: { statusHistory: { status: "cancelled", at: now, note: "Payment window expired; stock released" } },
      },
      { new: true },
    ).lean();
    await restoreCouponRedemption(expired.orderId, expiredOrder?.couponCode);
    await PaymentAttempt.updateMany(
      { orderId: expired.orderId, status: "created" },
      { $set: { status: "failed", failureCode: "RESERVATION_EXPIRED", failureReason: "Payment session expired." } },
    );
    released += 1;
  }
  return released;
}

async function reconcilePaidOrder(config, { order, attempt, providerPaymentId }) {
  const now = new Date();
  let resultOrder = null;

  await mongoose.connection.transaction(async (session) => {
    const freshOrder = await Order.findById(order._id).session(session);
    if (!freshOrder) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");

    if (freshOrder.paymentStatus === "paid") {
      resultOrder = freshOrder;
      return;
    }

    const reservation = await Reservation.findOne({ orderId: freshOrder._id }).session(session);
    let stockSecured = false;

    if (reservation && reservation.status === "active") {
      reservation.status = "committed";
      reservation.committedAt = now;
      await reservation.save({ session });
      stockSecured = true;
    } else if (reservation && ["expired", "released"].includes(reservation.status)) {
      // Attempt to re-reserve stock if a late payment succeeded after expiration
      let canReallocate = true;
      const reallocated = [];
      for (const line of freshOrder.items) {
        const lot = await Inventory.findOneAndUpdate(
          {
            variantId: line.variantId,
            kind: { $ne: "spare" },
            status: "available",
            $expr: { $gte: [{ $subtract: [{ $subtract: ["$onHand", "$reserved"] }, "$held"] }, line.quantity] },
          },
          {
            $inc: { reserved: line.quantity },
            $push: {
              movements: {
                orderId: freshOrder._id,
                kind: "reserve",
                quantity: -line.quantity,
                reason: "Late payment re-reservation",
              },
            },
          },
          { new: true, session },
        );
        if (!lot) {
          canReallocate = false;
          break;
        }
        reallocated.push({ lineId: line._id, inventoryId: lot._id, quantity: line.quantity });
      }
      if (canReallocate) {
        freshOrder.allocations = reallocated;
        reservation.status = "committed";
        reservation.committedAt = now;
        reservation.lines = reallocated.map((a, idx) => ({
          ...a,
          variantId: freshOrder.items[idx].variantId,
        }));
        await reservation.save({ session });
        stockSecured = true;
      }
    }

    freshOrder.paymentStatus = "paid";
    freshOrder.paidAt = now;
    if (stockSecured) {
      if (freshOrder.fulfillmentStatus === "cancelled") {
        freshOrder.fulfillmentStatus = "pending";
      }
      freshOrder.statusHistory.push({ status: "paid", at: now, note: `Razorpay payment ${providerPaymentId}` });
    } else {
      freshOrder.fulfillmentStatus = "on_hold";
      freshOrder.statusHistory.push({
        status: "on_hold",
        at: now,
        note: `Paid (${providerPaymentId}) after reservation expired; review stock or refund.`,
      });
    }
    await freshOrder.save({ session });

    if (attempt) {
      await PaymentAttempt.updateOne(
        { _id: attempt._id },
        { $set: { status: "captured", providerPaymentId, capturedAt: now } },
        { session },
      );
    }

    if (freshOrder.userId) {
      await Cart.updateOne({ userId: freshOrder.userId }, { $set: { items: [] } }, { session });
    }

    resultOrder = freshOrder;
  });

  await dispatchOrderNotification(config, { kind: "order_confirmation", order: resultOrder }).catch(() => {});
  return resultOrder;
}

export function paymentHandlers(config) {
  return {
    async createSession(req, res) {
      assertPaymentsReady(config);
      const input = sessionSchema.parse(req.body);
      const customerEmail = req.user?.email || input.guestEmail;
      if (!customerEmail) {
        throw new ApiError(400, "INVALID_INPUT", "Provide an email address for order confirmation.");
      }

      const serviceable = config.pinPrefixes.some((prefix) => input.shippingAddress.pincode.startsWith(prefix));
      if (!serviceable) {
        throw new ApiError(422, "PIN_NOT_SERVICEABLE", "Delivery is unavailable for this PIN code.");
      }

      // Idempotent replay check before mutating inventory
      const existingOrder = await Order.findOne({ idempotencyKey: input.idempotencyKey }).lean();
      if (existingOrder) {
        const sameOwner = existingOrder.userId
          ? Boolean(req.user && existingOrder.userId.equals(req.user._id))
          : !req.user && String(existingOrder.guestEmail || "").toLowerCase() === customerEmail.toLowerCase();
        if (!sameOwner) {
          throw new ApiError(409, "IDEMPOTENCY_CONFLICT", "Idempotency key belongs to another checkout.");
        }
        const existingAttempt = await PaymentAttempt.findOne({ orderId: existingOrder._id }).sort({ createdAt: -1 }).lean();
        const existingRes = await Reservation.findOne({ orderId: existingOrder._id }).lean();
        if (existingAttempt?.providerOrderId && existingRes?.status === "active") {
          return send(res, {
            orderId: String(existingOrder._id),
            reference: existingOrder.reference,
            keyId: config.razorpayKeyId,
            razorpayOrderId: existingAttempt.providerOrderId,
            amountPaise: existingOrder.totalPaise,
            currency: existingOrder.currency,
            expiresAt: existingRes.expiresAt,
            prefill: {
              name: input.shippingAddress.name,
              email: customerEmail,
              contact: input.shippingAddress.phone,
            },
          });
        }
      }

      await releaseExpiredReservations();

      // Merge duplicate variantIds in payload
      const quantities = new Map();
      for (const { variantId, quantity } of input.items) {
        const key = variantId.toLowerCase();
        const nextQty = (quantities.get(key) || 0) + quantity;
        if (nextQty > 10) throw new ApiError(400, "INVALID_QUANTITY", "Order up to 10 units per variant.");
        quantities.set(key, nextQty);
      }

      const expiresAt = new Date(Date.now() + config.reservationTtlMinutes * 60_000);
      let createdOrder;
      let createdReservation;

      await mongoose.connection.transaction(async (session) => {
        const variantIds = [...quantities.keys()];
        const variants = await Variant.find({ _id: { $in: variantIds }, status: "active" }).session(session).lean();
        const products = await Product.find({
          _id: { $in: variants.map((v) => v.productId) },
          status: "published",
        }).session(session).lean();
        const productById = new Map(products.map((p) => [String(p._id), p]));
        const variantById = new Map(
          variants
            .filter((v) => productById.has(String(v.productId)))
            .map((v) => [String(v._id), v]),
        );

        const orderItems = [];
        for (const [variantId, quantity] of quantities) {
          const variant = variantById.get(variantId);
          if (!variant) {
            throw new ApiError(409, "INSUFFICIENT_STOCK", "One or more requested variants are unavailable.");
          }
          const product = productById.get(String(variant.productId));
          orderItems.push({
            _id: new mongoose.Types.ObjectId(),
            productId: product._id,
            variantId: variant._id,
            sku: variant.sku,
            title: product.title,
            capacityMl: variant.capacityMl,
            color: variant.color,
            quantity,
            unitPricePaise: variant.pricePaise,
            totalPaise: variant.pricePaise * quantity,
          });
        }

        const subtotalPaise = orderItems.reduce((sum, item) => sum + item.totalPaise, 0);
        let discountPaise = 0;
        let couponCode;

        if (input.couponCode) {
          const code = input.couponCode.toUpperCase();
          const now = new Date();
          const coupon = await Coupon.findOne({ code, active: true }).session(session);
          if (
            !coupon ||
            coupon.startsAt > now ||
            (coupon.endsAt && coupon.endsAt <= now) ||
            (coupon.usageLimit != null && coupon.redeemedCount >= coupon.usageLimit) ||
            subtotalPaise < (coupon.minSubtotalPaise ?? 0)
          ) {
            throw new ApiError(422, "COUPON_UNAVAILABLE", "This code is unavailable for your cart.");
          }
          const variantScope = new Set((coupon.variantIds ?? []).map(String));
          const productScope = new Set((coupon.productIds ?? []).map(String));
          const eligibleTotal = orderItems
            .filter((item) => (!variantScope.size && !productScope.size) ||
              variantScope.has(String(item.variantId)) ||
              productScope.has(String(item.productId)))
            .reduce((sum, item) => sum + item.totalPaise, 0);
          if (!eligibleTotal) {
            throw new ApiError(422, "COUPON_UNAVAILABLE", "This code is unavailable for your cart.");
          }
          discountPaise = coupon.type === "percent"
            ? Math.min(eligibleTotal, Math.floor((eligibleTotal * coupon.value) / 100))
            : Math.min(eligibleTotal, coupon.value);
          couponCode = code;
        }

        const shippingPaise = config.shippingFeePaise;
        const totalPaise = Math.max(0, subtotalPaise - discountPaise + shippingPaise);
        if (totalPaise < 100) {
          throw new ApiError(422, "INVALID_TOTAL", "Order total must be at least ₹1 for online payment.");
        }

        const orderId = new mongoose.Types.ObjectId();
        const allocations = [];
        const reservationLines = [];

        for (const item of orderItems) {
          let remaining = item.quantity;
          const candidateLots = await Inventory.find({
            variantId: item.variantId,
            kind: { $ne: "spare" },
            status: "available",
          }).sort({ createdAt: 1, _id: 1 }).session(session);

          for (const candidate of candidateLots) {
            if (remaining <= 0) break;
            const free = candidate.onHand - candidate.reserved - candidate.held;
            if (free <= 0) continue;
            const take = Math.min(remaining, free);
            const reservedLot = await Inventory.findOneAndUpdate(
              {
                _id: candidate._id,
                status: "available",
                $expr: { $gte: [{ $subtract: [{ $subtract: ["$onHand", "$reserved"] }, "$held"] }, take] },
              },
              {
                $inc: { reserved: take },
                $push: {
                  movements: {
                    orderId,
                    kind: "reserve",
                    quantity: -take,
                    reason: "Checkout reservation",
                  },
                },
              },
              { new: true, session },
            );
            if (reservedLot) {
              allocations.push({ lineId: item._id, inventoryId: reservedLot._id, quantity: take });
              reservationLines.push({ lineId: item._id, variantId: item.variantId, inventoryId: reservedLot._id, quantity: take });
              remaining -= take;
            }
          }

          if (remaining > 0) {
            throw new ApiError(409, "INSUFFICIENT_STOCK", "One or more requested variants are out of stock.");
          }
        }

        if (couponCode) {
          const updatedCoupon = await Coupon.findOneAndUpdate(
            {
              code: couponCode,
              active: true,
              $or: [{ usageLimit: null }, { $expr: { $lt: ["$redeemedCount", "$usageLimit"] } }],
            },
            {
              $inc: { redeemedCount: 1 },
              $push: { redemptions: { orderId, ...(req.user ? { userId: req.user._id } : {}) } },
            },
            { new: true, session },
          );
          if (!updatedCoupon) {
            throw new ApiError(422, "COUPON_UNAVAILABLE", "This coupon reached its usage limit.");
          }
        }

        const [orderDoc] = await Order.create([{
          _id: orderId,
          reference: generateOrderReference(),
          ...(req.user ? { userId: req.user._id } : {}),
          guestEmail: customerEmail,
          shippingAddress: { ...input.shippingAddress, country: "IN" },
          items: orderItems,
          allocations,
          ...(couponCode ? { couponCode } : {}),
          currency: "INR",
          subtotalPaise,
          discountPaise,
          shippingPaise,
          totalPaise,
          paymentStatus: "pending",
          fulfillmentStatus: "pending",
          statusHistory: [{ status: "pending", at: new Date(), note: "Checkout session initiated" }],
          idempotencyKey: input.idempotencyKey,
          isDevelopmentFixture: false,
        }], { session });

        const [reservationDoc] = await Reservation.create([{
          orderId,
          status: "active",
          expiresAt,
          lines: reservationLines,
        }], { session });

        createdOrder = orderDoc;
        createdReservation = reservationDoc;
      });

      const rzp = createRazorpayClient(config);
      let rzpOrder;
      try {
        rzpOrder = await rzp.createOrder({
          amountPaise: createdOrder.totalPaise,
          currency: createdOrder.currency,
          receipt: createdOrder.reference,
          notes: {
            orderId: String(createdOrder._id),
            reference: createdOrder.reference,
          },
        });
      } catch (error) {
        // Release the reservation immediately if provider order creation fails
        await Reservation.updateOne(
          { _id: createdReservation._id, status: "active" },
          { $set: { status: "released", releasedAt: new Date() } },
        );
        await releaseReservationLots(createdReservation, "released");
        await restoreCouponRedemption(createdOrder._id, createdOrder.couponCode);
        await Order.updateOne(
          { _id: createdOrder._id },
          {
            $set: { paymentStatus: "failed", fulfillmentStatus: "cancelled" },
            $push: { statusHistory: { status: "cancelled", at: new Date(), note: "Payment gateway order creation failed" } },
          },
        );
        throw error;
      }

      await PaymentAttempt.create({
        orderId: createdOrder._id,
        provider: "razorpay",
        providerOrderId: rzpOrder.id,
        amountPaise: createdOrder.totalPaise,
        currency: createdOrder.currency,
        status: "created",
        idempotencyKey: input.idempotencyKey,
      });

      return send(res, {
        orderId: String(createdOrder._id),
        reference: createdOrder.reference,
        keyId: config.razorpayKeyId,
        razorpayOrderId: rzpOrder.id,
        amountPaise: createdOrder.totalPaise,
        currency: createdOrder.currency,
        expiresAt,
        prefill: {
          name: input.shippingAddress.name,
          email: customerEmail,
          contact: input.shippingAddress.phone,
        },
      }, { status: 201 });
    },

    async verifyPayment(req, res) {
      assertPaymentsReady(config);
      const input = verifySchema.parse(req.body);

      if (!verifyCheckoutSignature(config, input)) {
        throw new ApiError(400, "INVALID_PAYMENT_SIGNATURE", "Payment signature verification failed.");
      }

      const [order, attempt] = await Promise.all([
        Order.findById(input.orderId),
        PaymentAttempt.findOne({ orderId: input.orderId, providerOrderId: input.razorpayOrderId }),
      ]);
      if (!order || !attempt) {
        throw new ApiError(404, "ORDER_NOT_FOUND", "Payment attempt not found.");
      }

      if (order.paymentStatus === "paid") {
        if (!attempt.providerPaymentId || attempt.providerPaymentId !== input.razorpayPaymentId) {
          throw new ApiError(422, "PAYMENT_MISMATCH", "Payment details do not match this order.");
        }
        const trackingToken = !order.userId ? signGuestTrackingToken(config, order._id, order.guestEmail) : undefined;
        return send(res, {
          orderId: String(order._id),
          reference: order.reference,
          paymentStatus: order.paymentStatus,
          fulfillmentStatus: order.fulfillmentStatus,
          ...(trackingToken ? { trackingToken } : {}),
        });
      }

      const rzp = createRazorpayClient(config);
      const payment = await rzp.fetchPayment(input.razorpayPaymentId);
      if (
        !payment ||
        payment.order_id !== attempt.providerOrderId ||
        Number(payment.amount) !== order.totalPaise ||
        String(payment.currency).toUpperCase() !== order.currency ||
        !["captured", "authorized"].includes(payment.status)
      ) {
        throw new ApiError(422, "PAYMENT_MISMATCH", "Payment details do not match this order.");
      }

      const reconciled = await reconcilePaidOrder(config, {
        order,
        attempt,
        providerPaymentId: input.razorpayPaymentId,
      });

      const trackingToken = !reconciled.userId
        ? signGuestTrackingToken(config, reconciled._id, reconciled.guestEmail)
        : undefined;

      return send(res, {
        orderId: String(reconciled._id),
        reference: reconciled.reference,
        paymentStatus: reconciled.paymentStatus,
        fulfillmentStatus: reconciled.fulfillmentStatus,
        ...(trackingToken ? { trackingToken } : {}),
      });
    },

    async webhook(req, res) {
      if (req.params.provider !== "razorpay") {
        throw new ApiError(404, "PROVIDER_NOT_FOUND", "Unsupported payment provider.");
      }
      assertPaymentsReady(config);

      const signature = req.get("x-razorpay-signature");
      const rawBody = req.rawBody || Buffer.from(JSON.stringify(req.body || {}));
      if (!verifyWebhookSignature(config, rawBody, signature)) {
        throw new ApiError(401, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature is invalid.");
      }

      const eventType = String(req.body?.event || "");
      const paymentEntity = req.body?.payload?.payment?.entity;
      const refundEntity = req.body?.payload?.refund?.entity;
      const eventId = req.get("x-razorpay-event-id") || createHash("sha256").update(rawBody).digest("hex");

      try {
        await ProviderEvent.create({
          provider: "razorpay",
          eventId,
          eventType: eventType || "unknown",
          providerOrderId: paymentEntity?.order_id,
          providerPaymentId: paymentEntity?.id || refundEntity?.payment_id,
          payload: req.body,
          status: "processed",
        });
      } catch (error) {
        if (error?.code === 11000) {
          return send(res, { ok: true, duplicate: true });
        }
        throw error;
      }

      if (eventType === "payment.captured" || eventType === "order.paid") {
        const providerOrderId = typeof paymentEntity?.order_id === "string" ? paymentEntity.order_id : "";
        const providerPaymentId = typeof paymentEntity?.id === "string" ? paymentEntity.id : "";
        if (providerOrderId && providerPaymentId) {
          const attempt = await PaymentAttempt.findOne({ providerOrderId });
          const order = attempt ? await Order.findById(attempt.orderId) : null;
          if (
            order &&
            attempt &&
            Number(paymentEntity.amount) === order.totalPaise &&
            String(paymentEntity.currency).toUpperCase() === order.currency
          ) {
            await reconcilePaidOrder(config, { order, attempt, providerPaymentId });
          }
        }
      } else if (eventType === "payment.failed") {
        const providerOrderId = typeof paymentEntity?.order_id === "string" ? paymentEntity.order_id : "";
        if (providerOrderId) {
          const attempt = await PaymentAttempt.findOne({ providerOrderId });
          if (attempt) {
            await PaymentAttempt.updateOne(
              { _id: attempt._id, status: "created" },
              {
                $set: {
                  status: "failed",
                  providerPaymentId: typeof paymentEntity.id === "string" ? paymentEntity.id : undefined,
                  failureCode: typeof paymentEntity.error_code === "string" ? paymentEntity.error_code : undefined,
                  failureReason: typeof paymentEntity.error_description === "string" ? paymentEntity.error_description : undefined,
                },
              },
            );
            const reservation = await Reservation.findOneAndUpdate(
              { orderId: attempt.orderId, status: "active" },
              { $set: { status: "released", releasedAt: new Date() } },
              { new: true },
            );
            if (reservation) {
              await releaseReservationLots(reservation, "released");
              const failedOrder = await Order.findOneAndUpdate(
                { _id: attempt.orderId, paymentStatus: "pending" },
                {
                  $set: { paymentStatus: "failed", fulfillmentStatus: "cancelled" },
                  $push: { statusHistory: { status: "cancelled", at: new Date(), note: "Payment failed; stock released" } },
                },
                { new: true },
              ).lean();
              await restoreCouponRedemption(attempt.orderId, failedOrder?.couponCode);
            }
          }
        }
      } else if (eventType === "refund.processed" && typeof refundEntity?.id === "string") {
        await Refund.updateOne(
          { providerRefundId: refundEntity.id },
          { $set: { status: "processed", processedAt: new Date() } },
        );
      }

      return send(res, { ok: true, duplicate: false });
    },

    async refundOrder(req, res) {
      assertPaymentsReady(config);
      const input = refundSchema.parse(req.body || {});
      const idempotencyKey = input.idempotencyKey || `refund:${req.params.id}:${req.user._id}:${Date.now()}`;

      const existingRefund = await Refund.findOne({ idempotencyKey }).lean();
      if (existingRefund) {
        return send(res, {
          id: String(existingRefund._id),
          providerRefundId: existingRefund.providerRefundId,
          amountPaise: existingRefund.amountPaise,
          status: existingRefund.status,
          idempotentReplay: true,
        });
      }

      const order = await Order.findById(req.params.id);
      if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
      if (!["paid", "partially_refunded"].includes(order.paymentStatus)) {
        throw new ApiError(409, "INVALID_ORDER_STATE", "Only paid orders can be refunded.");
      }

      const remaining = order.totalPaise - (order.refundedPaise || 0);
      const amountPaise = input.amountPaise ?? remaining;
      if (amountPaise <= 0 || amountPaise > remaining) {
        throw new ApiError(422, "INVALID_REFUND_AMOUNT", `Refund amount cannot exceed remaining captured amount (${remaining} paise).`);
      }

      const attempt = await PaymentAttempt.findOne({
        orderId: order._id,
        status: { $in: ["captured", "refunded"] },
      }).sort({ createdAt: -1 });
      if (!attempt?.providerPaymentId) {
        throw new ApiError(409, "PAYMENT_NOT_FOUND", "No captured Razorpay payment found for this order.");
      }

      // Atomically reserve refund capacity before contacting Razorpay to prevent concurrent double refunds.
      const reservedOrder = await Order.findOneAndUpdate(
        {
          _id: order._id,
          paymentStatus: { $in: ["paid", "partially_refunded"] },
          $expr: { $lte: [{ $add: [{ $ifNull: ["$refundedPaise", 0] }, amountPaise] }, "$totalPaise"] },
        },
        { $inc: { refundedPaise: amountPaise } },
        { new: true },
      );
      if (!reservedOrder) {
        throw new ApiError(409, "REFUND_CONFLICT", "Refund exceeds remaining captured amount or another refund is in progress.");
      }

      const rzp = createRazorpayClient(config);
      let refundDoc;
      let providerRefund;
      try {
        refundDoc = await Refund.create({
          orderId: order._id,
          paymentAttemptId: attempt._id,
          provider: "razorpay",
          amountPaise,
          currency: order.currency,
          reason: input.reason || "Staff refund",
          idempotencyKey,
          status: "pending",
          actorId: req.user._id,
        });
        providerRefund = await rzp.createRefund({
          paymentId: attempt.providerPaymentId,
          amountPaise,
          notes: { orderId: String(order._id), reference: order.reference, reason: refundDoc.reason },
        });
      } catch (error) {
        await Order.updateOne(
          { _id: order._id, refundedPaise: { $gte: amountPaise } },
          { $inc: { refundedPaise: -amountPaise } },
        );
        if (refundDoc) {
          refundDoc.status = "failed";
          refundDoc.failureReason = String(error?.message || "Refund failed").slice(0, 500);
          await refundDoc.save();
        }
        throw error;
      }

      refundDoc.providerRefundId = providerRefund.id;
      refundDoc.status = providerRefund.status === "failed" ? "failed" : "processed";
      refundDoc.processedAt = new Date();
      await refundDoc.save();

      if (refundDoc.status === "failed") {
        await Order.updateOne(
          { _id: order._id, refundedPaise: { $gte: amountPaise } },
          { $inc: { refundedPaise: -amountPaise } },
        );
      } else {
        const nextStatus = reservedOrder.refundedPaise >= reservedOrder.totalPaise ? "refunded" : "partially_refunded";
        await Order.updateOne(
          { _id: order._id },
          {
            $push: {
              statusHistory: {
                status: nextStatus,
                at: new Date(),
                actorId: req.user._id,
                note: `Refunded ₹${(amountPaise / 100).toFixed(2)} (${providerRefund.id})`,
              },
            },
          },
        );
        await Order.updateOne(
          { _id: order._id, $expr: { $gte: ["$refundedPaise", "$totalPaise"] } },
          { $set: { paymentStatus: "refunded" } },
        );
        await Order.updateOne(
          { _id: order._id, paymentStatus: "paid", $expr: { $gt: ["$refundedPaise", 0] } },
          { $set: { paymentStatus: "partially_refunded" } },
        );
      }

      const freshOrder = await Order.findById(order._id).lean();
      if (freshOrder?.paymentStatus === "refunded") {
        await PaymentAttempt.updateOne({ _id: attempt._id }, { $set: { status: "refunded" } });
      }

      await recordAudit(req, {
        action: "order.refund",
        targetType: "Order",
        targetId: order._id,
        metadata: { refundId: String(refundDoc._id), providerRefundId: providerRefund.id, amountPaise, reason: refundDoc.reason },
      });

      return send(res, {
        id: String(refundDoc._id),
        providerRefundId: refundDoc.providerRefundId,
        amountPaise: refundDoc.amountPaise,
        status: refundDoc.status,
        paymentStatus: freshOrder?.paymentStatus ?? order.paymentStatus,
        refundedPaise: freshOrder?.refundedPaise ?? reservedOrder.refundedPaise,
      }, { status: 201 });
    },
  };
}
