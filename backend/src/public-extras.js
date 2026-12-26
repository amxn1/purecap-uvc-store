import { createHmac, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, objectId, send } from "./http.js";
import { limitIdentity } from "./auth-limits.js";
import { deliveryReady, sendMail } from "./mail.js";
import { NewsletterSubscriber, Order, Shipment, User } from "./models/index.js";

const emailField = z.string().trim().toLowerCase().email().max(254);
const subscribeSchema = z.object({
  email: emailField,
  consent: z.literal(true),
}).strict();
const unsubscribeSchema = z.object({
  email: emailField.optional(),
  token: z.string().trim().min(1).max(512).optional(),
}).strict().refine((value) => Boolean(value.email || value.token), {
  message: "Provide an email address or unsubscribe token.",
});
const trackRequestSchema = z.object({
  reference: z.string().trim().min(1).max(80),
  email: emailField,
}).strict();

function assertDbReady() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "Database is not connected.");
  }
}

function signToken(secret, body) {
  const payload = Buffer.from(JSON.stringify(body)).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyToken(secret, token, errorCode, errorMessage) {
  if (!secret || !token || !token.includes(".")) {
    throw new ApiError(401, errorCode, errorMessage);
  }
  const parts = token.split(".");
  if (parts.length !== 2) {
    throw new ApiError(401, errorCode, errorMessage);
  }
  const [payload, sig] = parts;
  const expected = createHmac("sha256", secret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new ApiError(401, errorCode, errorMessage);
  }
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    throw new ApiError(401, errorCode, errorMessage);
  }
}

function signTrackToken(config, orderId, email) {
  if (!config.challengeSecret) {
    throw new ApiError(503, "TRACKING_UNAVAILABLE", "Tracking tokens are not configured.");
  }
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  return signToken(config.challengeSecret, { id: String(orderId), email, exp });
}

function verifyTrackToken(config, token) {
  const data = verifyToken(config.challengeSecret, token, "INVALID_TOKEN", "Tracking link is invalid or expired.");
  if (!objectId.safeParse(data?.id).success || !Number.isSafeInteger(data?.exp) || Date.now() >= data.exp) {
    throw new ApiError(401, "INVALID_TOKEN", "Tracking link is invalid or expired.");
  }
  return data;
}

function verifyUnsubscribeToken(config, token) {
  const data = verifyToken(config.challengeSecret, token, "INVALID_TOKEN", "Unsubscribe link is invalid or expired.");
  const parsedEmail = emailField.safeParse(data?.email);
  if (data?.purpose !== "newsletter-unsubscribe" || !parsedEmail.success || !Number.isSafeInteger(data.exp) || Date.now() >= data.exp) {
    throw new ApiError(401, "INVALID_TOKEN", "Unsubscribe link is invalid or expired.");
  }
  return parsedEmail.data;
}

export function publicExtrasHandlers(config) {
  return {
    async subscribe(req, res) {
      const { email } = subscribeSchema.parse(req.body);
      assertDbReady();
      await NewsletterSubscriber.findOneAndUpdate(
        { email },
        { $set: { status: "subscribed", subscribedAt: new Date(), unsubscribedAt: null } },
        { upsert: true, returnDocument: "after" }
      );
      return send(res, { subscribed: true, email }, { status: 201 });
    },

    async unsubscribe(req, res) {
      const input = unsubscribeSchema.parse(req.body);
      if (!input.token && (!req.user || input.email !== req.user.email)) {
        throw new ApiError(401, "AUTH_REQUIRED", "Sign in or use the unsubscribe link in your email.");
      }
      const email = input.token ? verifyUnsubscribeToken(config, input.token) : req.user.email;
      assertDbReady();
      await Promise.all([
        NewsletterSubscriber.findOneAndUpdate(
          { email },
          { $set: { status: "unsubscribed", unsubscribedAt: new Date() } }
        ),
        User.updateOne(
          { email, accountType: "customer" },
          { $set: { marketingOptIn: false, marketingOptInAt: null } }
        ),
      ]);
      return send(res, { subscribed: false, email });
    },

    async requestTracking(req, res) {
      const { reference, email } = trackRequestSchema.parse(req.body);
      assertDbReady();
      await limitIdentity(config, "tracking-request", reference.toUpperCase(), 10, res);
      const order = await Order.findOne({ reference }).lean();
      if (order && !(config.production && order.isDevelopmentFixture)) {
        let matches = order.guestEmail === email;
        if (!matches && order.userId) {
          const user = await User.findById(order.userId).select("email").lean();
          matches = user?.email === email;
        }
        if (matches && deliveryReady(config)) {
          const token = signTrackToken(config, order._id, email);
          const url = `${config.frontendOrigin}/track#token=${encodeURIComponent(token)}`;
          await sendMail(config, {
            to: email,
            subject: `Track your PureCap order ${order.reference}`,
            text: `View live shipment status for order ${order.reference}: ${url}`,
          });
        }
      }
      return send(res, { accepted: true }, { status: 202 });
    },

    async trackByToken(req, res) {
      assertDbReady();
      const { token } = z.object({ token: z.string().max(1024) }).strict().parse(req.body);
      const { id } = verifyTrackToken(config, token);
      await limitIdentity(config, "tracking-read", id, 60, res);
      res.set("Cache-Control", "no-store");
      const order = await Order.findById(id).lean();
      if (!order || (config.production && order.isDevelopmentFixture)) {
        throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
      }
      const shipments = await Shipment.find({ orderId: order._id }).sort({ createdAt: -1 }).lean();
      return send(res, {
        id: String(order._id),
        reference: order.reference,
        items: order.items,
        currency: order.currency,
        subtotalPaise: order.subtotalPaise,
        shippingPaise: order.shippingPaise,
        discountPaise: order.discountPaise,
        totalPaise: order.totalPaise,
        paymentStatus: order.paymentStatus,
        fulfillmentStatus: order.fulfillmentStatus,
        createdAt: order.createdAt,
        shipments: shipments.map(({ _id, carrier, trackingId, trackingUrl, status, shippedAt, deliveredAt }) => ({
          id: String(_id), carrier, trackingId, trackingUrl, status, shippedAt, deliveredAt,
        })),
        timeline: (order.statusHistory || []).map(({ status, at }) => ({ status, at })),
      });
    },
  };
}
