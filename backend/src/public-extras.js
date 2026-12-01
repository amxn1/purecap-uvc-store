import { createHmac, timingSafeEqual } from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, send } from "./http.js";
import { deliveryReady, sendMail } from "./mail.js";
import { NewsletterSubscriber, Order, Shipment, User } from "./models/index.js";

const emailSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).strict();
const trackRequestSchema = z.object({
  reference: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email().max(254),
}).strict();

function assertDbReady() {
  if (mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "SERVICE_UNAVAILABLE", "Database is not connected.");
  }
}

function signTrackToken(config, orderId, email) {
  if (!config.challengeSecret) {
    throw new ApiError(503, "TRACKING_UNAVAILABLE", "Tracking tokens are not configured.");
  }
  const exp = Date.now() + 7 * 24 * 60 * 60 * 1000;
  const payload = Buffer.from(JSON.stringify({ id: String(orderId), email, exp })).toString("base64url");
  const sig = createHmac("sha256", config.challengeSecret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

function verifyTrackToken(config, token) {
  if (!config.challengeSecret || !token || !token.includes(".")) {
    throw new ApiError(401, "INVALID_TOKEN", "Tracking link is invalid or expired.");
  }
  const [payload, sig] = token.split(".");
  const expected = createHmac("sha256", config.challengeSecret).update(payload).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new ApiError(401, "INVALID_TOKEN", "Tracking link is invalid or expired.");
  }
  const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  if (!data.id || !data.exp || Date.now() > data.exp) {
    throw new ApiError(401, "INVALID_TOKEN", "Tracking link is invalid or expired.");
  }
  return data;
}

export function publicExtrasHandlers(config) {
  return {
    async subscribe(req, res) {
      const { email } = emailSchema.parse(req.body);
      assertDbReady();
      await NewsletterSubscriber.findOneAndUpdate(
        { email },
        { $set: { status: "subscribed", subscribedAt: new Date(), unsubscribedAt: null } },
        { upsert: true, new: true }
      );
      return send(res, { subscribed: true, email }, { status: 201 });
    },

    async unsubscribe(req, res) {
      const { email } = emailSchema.parse(req.body);
      assertDbReady();
      await NewsletterSubscriber.findOneAndUpdate(
        { email },
        { $set: { status: "unsubscribed", unsubscribedAt: new Date() } }
      );
      return send(res, { subscribed: false, email });
    },

    async requestTracking(req, res) {
      const { reference, email } = trackRequestSchema.parse(req.body);
      assertDbReady();
      const order = await Order.findOne({ reference }).lean();
      if (order) {
        let matches = order.guestEmail === email;
        if (!matches && order.userId) {
          const user = await User.findById(order.userId).select("email").lean();
          matches = user?.email === email;
        }
        if (matches && deliveryReady(config)) {
          const token = signTrackToken(config, order._id, email);
          const url = `${config.frontendOrigin}/track/${encodeURIComponent(token)}`;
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
      const { id } = verifyTrackToken(config, req.params.token);
      const order = await Order.findById(id).lean();
      if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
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
