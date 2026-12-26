import { createHash, createHmac, randomBytes } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { cancelUnpaid, releaseExpiredReservations, reserveStock } from "./reservations.js";
import { reconcileRefund, requestRefund, settleRefund } from "./refunds.js";
import { requireRole } from "./auth.js";
import { gatewayConfigured, isolatedTestCheckout, paymentsEnabled, webhookConfigured } from "./config.js";
import { applyTestEvent, openTestCheckout, verifyTestCheckout } from "./sandbox-checkout.js";
import { ApiError, objectId, send } from "./http.js";
import {
  Cart,
  Coupon,
  Order,
  PaymentAttempt,
  Product,
  ProviderEvent,
  Reservation,
  Variant,
} from "./models/index.js";
import { dispatchOrderNotification } from "./notifications.js";
import { createRazorpayClient, verifyCheckoutSignature, verifyWebhookSignature } from "./razorpay.js";

export { releaseExpiredReservations };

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
  expectedTotalPaise: z.number().int().nonnegative().optional(),
  couponCode: z.string().trim().min(1).max(40).optional(),
  idempotencyKey: z.string().trim().min(8).max(160),
}).strict();

const testSessionSchema = sessionSchema.omit({ shippingAddress: true, guestEmail: true }).extend({
  pinCode: addressSchema.shape.pincode,
  expectedTotalPaise: z.number().int().positive(),
});

const verifySchema = z.object({
  orderId: objectId,
  razorpayOrderId: z.string().regex(/^order_[a-zA-Z0-9_-]{1,154}$/),
  razorpayPaymentId: z.string().regex(/^pay_[a-zA-Z0-9_-]{1,156}$/),
  razorpaySignature: z.string().trim().min(1).max(256),
}).strict();

const refundSchema = z.object({
  amountPaise: z.coerce.number().int().min(1).max(100_000_000).optional(),
  reason: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(4).max(160).optional(),
}).strict();

function assertPaymentsReady(config, operation = "gateway") {
  const enabled = operation === "checkout" ? paymentsEnabled(config)
    : operation === "webhook" ? webhookConfigured(config) : gatewayConfigured(config);
  if (!enabled) {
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

function paymentMismatch() {
  return new ApiError(422, "PAYMENT_MISMATCH", "Payment details do not match this order.");
}

async function reconcileCapture(payment, session, expectedOrderId) {
  const attempt = await PaymentAttempt.findOne({ providerOrderId: payment.order_id }).session(session);
  const order = attempt && await Order.findById(attempt.orderId).session(session);
  if (!order) throw new ApiError(503, "ORDER_UNAVAILABLE", "Payment record is not available yet.");
  if ((expectedOrderId && !order._id.equals(expectedOrderId)) ||
      payment.amount !== order.totalPaise || payment.currency !== order.currency ||
      payment.status !== "captured" || payment.captured === false) throw paymentMismatch();

  // Once captured, later events must never undo a refund or clear a new cart.
  if (["paid", "partially_refunded", "refunded"].includes(order.paymentStatus)) {
    if (attempt.providerPaymentId !== payment.id) throw paymentMismatch();
    return { order, changed: false };
  }

  const reservation = await Reservation.findOne({ orderId: order._id }).session(session);
  const now = new Date();
  if (reservation && ["expired", "released"].includes(reservation.status)) {
    // A late capture already includes the discount. Record it once, even if
    // another shopper used the last slot after the reservation expired.
    if (order.couponCode) {
      await Coupon.updateOne({ code: order.couponCode, "redemptions.orderId": { $ne: order._id } },
        { $inc: { redeemedCount: 1 }, $push: { redemptions: { orderId: order._id, userId: order.userId } } },
        { session });
    }
    const lines = await reserveStock(order._id, order.items, session);
    order.allocations = lines || [];
    if (lines) {
      reservation.lines = lines;
      reservation.status = "active";
      reservation.releasedAt = null;
    }
  }
  const secured = reservation?.status === "active";
  if (secured) {
    reservation.status = "committed";
    reservation.committedAt = now;
    await reservation.save({ session });
  }
  order.paymentStatus = "paid";
  order.paidAt = now;
  order.fulfillmentStatus = secured ? "pending" : "on_hold";
  order.statusHistory.push({
    status: secured ? "paid" : "on_hold", at: now,
    note: secured ? "Payment captured " + payment.id : "Late payment received. Review stock or refund.",
  });
  await order.save({ session });
  attempt.status = "captured";
  attempt.providerPaymentId = payment.id;
  attempt.capturedAt = now;
  attempt.failureCode = undefined;
  attempt.failureReason = undefined;
  await attempt.save({ session });
  if (order.userId) await Cart.updateOne({ userId: order.userId }, { $set: { items: [] } }, { session });
  return { order, changed: true };
}

async function sendConfirmation(config, result) {
  if (result?.changed) {
    await dispatchOrderNotification(config, { kind: "order_confirmation", order: result.order }).catch(() => {});
  }
}

async function applyEvent(eventType, payment, refund, session) {
  if (["refund.processed", "refund.failed"].includes(eventType)) {
    if (typeof refund?.id !== "string" || !refund.id ||
        (refund.status && refund.status !== eventType.split(".")[1])) throw paymentMismatch();
    await settleRefund({ ...refund, status: eventType.split(".")[1] }, session);
    return;
  }
  if (!["payment.captured", "order.paid", "payment.failed"].includes(eventType)) return;
  if (typeof payment?.order_id !== "string" || !payment.order_id ||
      typeof payment.id !== "string" || !payment.id) throw paymentMismatch();
  if (eventType !== "payment.failed") return reconcileCapture(payment, session);
  const attempt = await PaymentAttempt.findOne({ providerOrderId: payment.order_id }).session(session);
  if (!attempt) throw new ApiError(503, "ORDER_UNAVAILABLE", "Payment record is not available yet.");
  if (["captured", "refunded"].includes(attempt.status)) return;
  if (attempt.providerPaymentId && attempt.providerPaymentId !== payment.id) return;
  // A failure applies to a single attempt. Checkout can still be retried.
  await cancelUnpaid(attempt.orderId, "RESERVATION_EXPIRED", "Payment window expired", session, new Date());
}

export function paymentHandlers(config) {
  return {
    async createSession(req, res) {
      assertPaymentsReady(config, "checkout");
      if (isolatedTestCheckout(config)) return openTestCheckout(config, testSessionSchema.parse(req.body), res);
      const input = sessionSchema.parse(req.body);
      const customerEmail = req.user?.email || input.guestEmail;
      if (!customerEmail) {
        throw new ApiError(400, "INVALID_INPUT", "Provide an email address for order confirmation.");
      }

      const serviceable = config.pinPrefixes.some((prefix) => input.shippingAddress.pincode.startsWith(prefix));
      if (!serviceable) {
        throw new ApiError(422, "PIN_NOT_SERVICEABLE", "Delivery is unavailable for this PIN code.");
      }

      // Merge duplicate variantIds in payload
      const quantities = new Map();
      for (const { variantId, quantity } of input.items) {
        const key = variantId.toLowerCase();
        const nextQty = (quantities.get(key) || 0) + quantity;
        if (nextQty > 10) throw new ApiError(400, "INVALID_QUANTITY", "Order up to 10 units per variant.");
        quantities.set(key, nextQty);
      }

      await releaseExpiredReservations();
      // Never return an expired or completed checkout as an active session.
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
        if (existingAttempt?.providerOrderId && existingRes?.status === "active" &&
            existingRes.expiresAt > new Date() && existingOrder.paymentStatus === "pending") {
          const changedAddress = Object.entries(input.shippingAddress).some(([key, value]) =>
            existingOrder.shippingAddress[key] !== value) ||
            (existingOrder.shippingAddress.line2 || "") !== (input.shippingAddress.line2 || "");
          if (changedAddress || quantities.size !== existingOrder.items.length ||
              existingOrder.items.some((line) => quantities.get(String(line.variantId)) !== line.quantity) ||
              input.couponCode?.toUpperCase() !== existingOrder.couponCode ||
              (input.expectedTotalPaise != null && input.expectedTotalPaise !== existingOrder.totalPaise)) {
            throw new ApiError(409, "CHECKOUT_CHANGED", "Checkout details changed. Review your cart and start again.");
          }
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
        throw new ApiError(409, "CHECKOUT_CLOSED", "This checkout is closed. Check your order before starting again.");
      }

      const expiresAt = new Date(Date.now() + config.reservationTtlMinutes * 60_000);
      let createdOrder;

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
        if (input.expectedTotalPaise != null && input.expectedTotalPaise !== totalPaise) {
          throw new ApiError(409, "QUOTE_CHANGED", "Your total changed. Please check the quote again before paying.");
        }
        if (totalPaise < 100) {
          throw new ApiError(422, "INVALID_TOTAL", "Order total must be at least ₹1 for online payment.");
        }

        const orderId = new mongoose.Types.ObjectId();
        const reservationLines = await reserveStock(orderId, orderItems, session);
        if (!reservationLines) {
          throw new ApiError(409, "INSUFFICIENT_STOCK", "One or more requested variants are out of stock.");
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
            { returnDocument: "after", session },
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
          allocations: reservationLines,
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

        await Reservation.create([{
          orderId,
          status: "active",
          expiresAt,
          lines: reservationLines,
        }], { session });

        createdOrder = orderDoc;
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
        if (typeof rzpOrder?.id !== "string" || !/^order_[a-zA-Z0-9_-]{1,154}$/.test(rzpOrder.id) ||
            rzpOrder.amount !== createdOrder.totalPaise || rzpOrder.currency !== createdOrder.currency ||
            rzpOrder.receipt !== createdOrder.reference || rzpOrder.status !== "created") {
          throw new ApiError(502, "INVALID_PROVIDER_ORDER", "Could not confirm the payment order.");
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
      } catch (error) {
        await mongoose.connection.transaction((session) =>
          cancelUnpaid(createdOrder._id, "ORDER_CREATION_FAILED", "Payment gateway order creation failed", session));
        throw error;
      }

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
      if (isolatedTestCheckout(config)) return verifyTestCheckout(config, input, res);

      const [order, attempt] = await Promise.all([
        Order.findById(input.orderId),
        PaymentAttempt.findOne({ orderId: input.orderId, providerOrderId: input.razorpayOrderId }),
      ]);
      if (!order || !attempt) {
        throw new ApiError(404, "ORDER_NOT_FOUND", "Payment attempt not found.");
      }

      if (!verifyCheckoutSignature(config, { ...input, razorpayOrderId: attempt.providerOrderId })) {
        throw new ApiError(400, "INVALID_PAYMENT_SIGNATURE", "Payment signature verification failed.");
      }
      let current = order;
      if (["paid", "partially_refunded", "refunded"].includes(order.paymentStatus)) {
        if (attempt.providerPaymentId !== input.razorpayPaymentId) throw paymentMismatch();
      } else {
        const payment = await createRazorpayClient(config).fetchPayment(input.razorpayPaymentId);
        if (!payment || payment.id !== input.razorpayPaymentId || payment.order_id !== attempt.providerOrderId ||
            payment.amount !== order.totalPaise || payment.currency !== order.currency ||
            !["captured", "authorized"].includes(payment.status)) throw paymentMismatch();
        if (payment.status === "authorized") {
          await PaymentAttempt.updateOne({ _id: attempt._id, status: "created" },
            { $set: { status: "authorized", providerPaymentId: payment.id } });
          current = await Order.findById(order._id);
        } else {
          const result = await mongoose.connection.transaction((session) =>
            reconcileCapture(payment, session, order._id));
          current = result.order;
          await sendConfirmation(config, result);
        }
      }
      const trackingToken = !current.userId ? signGuestTrackingToken(config, current._id, current.guestEmail) : undefined;
      return send(res, {
        orderId: String(current._id), reference: current.reference,
        paymentStatus: current.paymentStatus, fulfillmentStatus: current.fulfillmentStatus,
        ...(trackingToken ? { trackingToken } : {}),
      }, { status: current.paymentStatus === "pending" ? 202 : 200 });
    },

    async webhook(req, res) {
      if (req.params.provider !== "razorpay") {
        throw new ApiError(404, "PROVIDER_NOT_FOUND", "Unsupported payment provider.");
      }
      assertPaymentsReady(config, "webhook");

      const signature = req.get("x-razorpay-signature");
      const rawBody = req.rawBody;
      if (!verifyWebhookSignature(config, rawBody, signature)) {
        throw new ApiError(401, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature is invalid.");
      }

      const eventType = String(req.body?.event || "");
      const paymentEntity = req.body?.payload?.payment?.entity;
      const refundEntity = req.body?.payload?.refund?.entity;
      const eventId = req.get("x-razorpay-event-id") || createHash("sha256").update(rawBody).digest("hex");

      // The unique event receipt and all effects commit together. On error
      // MongoDB rolls both back, so a provider retry can still do the work.
      const receipt = { provider: "razorpay", eventId };
      let result;
      try {
        result = await mongoose.connection.transaction(async (session) => {
          await ProviderEvent.create([{
            ...receipt,
            eventType: eventType || "unknown",
            providerOrderId: paymentEntity?.order_id,
            providerPaymentId: paymentEntity?.id || refundEntity?.payment_id,
            payloadHash: createHash("sha256").update(rawBody).digest("hex"),
            status: "processed",
          }], { session });
          if (isolatedTestCheckout(config)) return applyTestEvent(eventType, paymentEntity, session);
          return applyEvent(eventType, paymentEntity, refundEntity, session);
        });
      } catch (error) {
        if (error?.code === 11000) {
          const previous = await ProviderEvent.findOne(receipt).select("payloadHash").lean();
          if (previous?.payloadHash && previous.payloadHash !== createHash("sha256").update(rawBody).digest("hex")) {
            throw new ApiError(409, "EVENT_CONFLICT", "Event contents changed.");
          }
          if (previous) return send(res, { ok: true, duplicate: true });
        }
        throw error;
      }
      await sendConfirmation(config, result);
      return send(res, { ok: true, duplicate: false });
    },

    async reconcileRefund(req, res) {
      assertPaymentsReady(config);
      return reconcileRefund(config, req, res);
    },

    async refundOrder(req, res) {
      assertPaymentsReady(config);
      return requestRefund(config, req, res, refundSchema.parse(req.body || {}));
    },
  };
}
