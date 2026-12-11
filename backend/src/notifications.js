import { createHmac } from "node:crypto";
import mongoose from "mongoose";
import { deliveryReady, sendMail } from "./mail.js";
import { Cart, NewsletterSubscriber, NotificationJob, Order, User } from "./models/index.js";

function isDeliverableAddress(email) {
  return Boolean(email && !email.endsWith(".invalid"));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatInr(paise) {
  const amount = Number(paise || 0) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: Number(paise || 0) % 100 ? 2 : 0,
  }).format(amount);
}

function orderMessage(config, kind, order, shipment) {
  const ref = order.reference;
  const trackHint = `${config.frontendOrigin}/track`;
  if (kind === "order_confirmation") {
    return {
      subject: `PureCap order confirmed · ${ref}`,
      text: `Thank you for your PureCap order ${ref} (${formatInr(order.totalPaise)}).\nTrack status: ${trackHint}`,
      html: `<div style="font-family:Poppins,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172a22;">
        <h2 style="margin:0 0 12px;">Order ${escapeHtml(ref)} confirmed</h2>
        <p style="margin:0 0 16px;color:#4b6157;">We received your order totalling <strong>${escapeHtml(formatInr(order.totalPaise))}</strong>.</p>
        <p style="margin:0;"><a href="${trackHint}" style="color:#1f3c2f;font-weight:600;">Track your order</a></p>
      </div>`,
    };
  }
  if (kind === "order_shipped") {
    const carrier = shipment?.carrier || "Courier";
    const trackingId = shipment?.trackingId || "Pending";
    const trackingUrl = shipment?.trackingUrl;
    return {
      subject: `Your PureCap order ${ref} has shipped`,
      text: `Order ${ref} shipped via ${carrier} (Tracking ID: ${trackingId}).${trackingUrl ? `\nTrack: ${trackingUrl}` : ""}\nStore tracking: ${trackHint}`,
      html: `<div style="font-family:Poppins,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172a22;">
        <h2 style="margin:0 0 12px;">Order ${escapeHtml(ref)} shipped</h2>
        <p style="margin:0 0 12px;color:#4b6157;">Carrier: <strong>${escapeHtml(carrier)}</strong> · Tracking ID: <strong>${escapeHtml(trackingId)}</strong></p>
        ${trackingUrl ? `<p style="margin:0 0 12px;"><a href="${escapeHtml(trackingUrl)}" style="color:#1f3c2f;font-weight:600;">Track with ${escapeHtml(carrier)}</a></p>` : ""}
        <p style="margin:0;font-size:13px;color:#4b6157;"><a href="${trackHint}" style="color:#1f3c2f;">View order status on PureCap</a></p>
      </div>`,
    };
  }
  return {
    subject: `Your PureCap order ${ref} was delivered`,
    text: `Order ${ref} has been marked delivered. Wash the bottle and cap before first use.\nCare guide: ${config.frontendOrigin}/care`,
    html: `<div style="font-family:Poppins,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172a22;">
      <h2 style="margin:0 0 12px;">Order ${escapeHtml(ref)} delivered</h2>
      <p style="margin:0 0 12px;color:#4b6157;">Your PureCap delivery is complete. Remember to wash the body, cap, and gasket regularly and use already potable plain water.</p>
      <p style="margin:0;"><a href="${config.frontendOrigin}/care" style="color:#1f3c2f;font-weight:600;">Read the care guide</a></p>
    </div>`,
  };
}

async function resolveOrderEmail(order) {
  if (order.guestEmail) return order.guestEmail;
  if (!order.userId) return null;
  const user = await User.findById(order.userId).select("email").lean();
  return user?.email || null;
}

/**
 * Send at most one lifecycle email per (kind, order, shipment) event using NotificationJob deduplication.
 */
export async function dispatchOrderNotification(config, { kind, order, shipment = null }) {
  if (mongoose.connection.readyState !== 1 || !order?._id) return { status: "skipped", reason: "db_unavailable" };
  const recipientEmail = await resolveOrderEmail(order);
  if (!isDeliverableAddress(recipientEmail)) return { status: "skipped", reason: "no_deliverable_email" };

  const dedupeKey = shipment?._id ? `${kind}:${order._id}:${shipment._id}` : `${kind}:${order._id}`;
  let job;
  try {
    job = await NotificationJob.create({
      dedupeKey,
      kind,
      orderId: order._id,
      userId: order.userId || undefined,
      recipientEmail,
      status: "pending",
    });
  } catch (error) {
    if (error?.code === 11000) return { status: "deduped" };
    throw error;
  }

  if (!deliveryReady(config)) {
    job.status = "skipped";
    job.lastError = "Email delivery is not configured.";
    await job.save();
    return { status: "skipped", jobId: String(job._id) };
  }

  try {
    const content = orderMessage(config, kind, order, shipment);
    job.attempts += 1;
    await sendMail(config, { to: recipientEmail, ...content });
    job.status = "sent";
    job.sentAt = new Date();
    await job.save();
    return { status: "sent", jobId: String(job._id) };
  } catch (error) {
    job.status = "failed";
    job.lastError = String(error?.message || "Delivery failed").slice(0, 500);
    await job.save();
    return { status: "failed", jobId: String(job._id) };
  }
}

/**
 * Send abandoned-cart reminders only to active customers with an active marketing opt-in and no newer order.
 */
export async function dispatchAbandonedCartReminders(config, { olderThanHours = 24, limit = 50 } = {}) {
  if (mongoose.connection.readyState !== 1) return { processed: 0, sent: 0, skipped: 0 };
  const cutoff = new Date(Date.now() - olderThanHours * 3_600_000);
  const carts = await Cart.find({ "items.0": { $exists: true }, updatedAt: { $lte: cutoff } })
    .sort({ updatedAt: 1 })
    .limit(limit)
    .lean();

  let sent = 0;
  let skipped = 0;

  for (const cart of carts) {
    const [user, purchased] = await Promise.all([
      User.findOne({ _id: cart.userId, accountType: "customer", blockedAt: null, verifiedAt: { $ne: null } })
        .select("email name")
        .lean(),
      Order.exists({ userId: cart.userId, createdAt: { $gte: cart.updatedAt }, isDevelopmentFixture: false }),
    ]);

    if (!user || purchased || !isDeliverableAddress(user.email)) {
      skipped += 1;
      continue;
    }

    const subscriber = await NewsletterSubscriber.findOne({ email: user.email, status: "subscribed" }).lean();
    if (!subscriber) {
      skipped += 1;
      continue;
    }

    const dedupeKey = `abandoned_cart:${cart._id}:${new Date(cart.updatedAt).toISOString()}`;
    let job;
    try {
      job = await NotificationJob.create({
        dedupeKey,
        kind: "abandoned_cart",
        userId: user._id,
        recipientEmail: user.email,
        status: "pending",
      });
    } catch (error) {
      if (error?.code === 11000) continue;
      throw error;
    }

    if (!deliveryReady(config)) {
      job.status = "skipped";
      job.lastError = "Email delivery is not configured.";
      await job.save();
      skipped += 1;
      continue;
    }

    try {
      job.attempts += 1;
      await sendMail(config, {
        to: user.email,
        subject: "Items waiting in your PureCap cart",
        text: `Hi ${user.name}, you left items in your PureCap cart. Return to your cart: ${config.frontendOrigin}/cart`,
        html: `<div style="font-family:Poppins,system-ui,sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#172a22;">
          <h2 style="margin:0 0 12px;">Your PureCap cart is waiting</h2>
          <p style="margin:0 0 16px;color:#4b6157;">Hi ${escapeHtml(user.name)}, pick up where you left off whenever you're ready.</p>
          <p style="margin:0;"><a href="${config.frontendOrigin}/cart" style="color:#1f3c2f;font-weight:600;">Review your cart</a></p>
        </div>`,
      });
      job.status = "sent";
      job.sentAt = new Date();
      await job.save();
      sent += 1;
    } catch (error) {
      job.status = "failed";
      job.lastError = String(error?.message || "Delivery failed").slice(0, 500);
      await job.save();
      skipped += 1;
    }
  }

  return { processed: carts.length, sent, skipped };
}

function signUnsubscribeUrl(config, email) {
  if (!config.challengeSecret) return `${config.frontendOrigin}/unsubscribe`;
  const payload = Buffer.from(
    JSON.stringify({
      email,
      purpose: "newsletter-unsubscribe",
      exp: Date.now() + 90 * 24 * 60 * 60 * 1000,
    }),
  ).toString("base64url");
  const sig = createHmac("sha256", config.challengeSecret).update(payload).digest("base64url");
  return `${config.frontendOrigin}/unsubscribe?token=${encodeURIComponent(`${payload}.${sig}`)}`;
}

/**
 * Send product launch or restock emails strictly to opted-in subscribers with a signed 1-click unsubscribe link.
 */
export async function dispatchProductUpdateCampaign(
  config,
  { campaignId, subject, headline, message, productSlug, limit = 500 },
) {
  if (mongoose.connection.readyState !== 1) return { processed: 0, sent: 0, skipped: 0 };
  const subscribers = await NewsletterSubscriber.find({ status: "subscribed" })
    .sort({ subscribedAt: -1 })
    .limit(limit)
    .lean();

  const ctaUrl = productSlug ? `${config.frontendOrigin}/products/${encodeURIComponent(productSlug)}` : `${config.frontendOrigin}/shop`;
  const messageParagraphs = String(message || "")
    .split(/\r?\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p style="margin:0 0 12px;color:#4b6157;line-height:1.6;">${escapeHtml(line)}</p>`)
    .join("");

  let sent = 0;
  let skipped = 0;

  for (const subscriber of subscribers) {
    if (!isDeliverableAddress(subscriber.email)) {
      skipped += 1;
      continue;
    }

    const dedupeKey = `product_update:${campaignId}:${subscriber.email}`.slice(0, 160);
    let job;
    try {
      job = await NotificationJob.create({
        dedupeKey,
        kind: "product_update",
        recipientEmail: subscriber.email,
        status: "pending",
      });
    } catch (error) {
      if (error?.code === 11000) continue;
      throw error;
    }

    if (!deliveryReady(config)) {
      job.status = "skipped";
      job.lastError = "Email delivery is not configured.";
      await job.save();
      skipped += 1;
      continue;
    }

    const unsubscribeUrl = signUnsubscribeUrl(config, subscriber.email);
    const greeting = subscriber.name ? `Hi ${subscriber.name},` : "Hello from PureCap,";
    try {
      job.attempts += 1;
      await sendMail(config, {
        to: subscriber.email,
        subject,
        text: `${headline}\n\n${greeting}\n\n${message}\n\nExplore: ${ctaUrl}\nUnsubscribe: ${unsubscribeUrl}`,
        html: `<div style="font-family:Poppins,system-ui,sans-serif;max-width:540px;margin:0 auto;padding:24px;color:#172a22;">
          <h2 style="margin:0 0 12px;">${escapeHtml(headline)}</h2>
          <p style="margin:0 0 12px;color:#172a22;">${escapeHtml(greeting)}</p>
          ${messageParagraphs}
          <p style="margin:20px 0;"><a href="${ctaUrl}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#1f3c2f;color:#ffffff;text-decoration:none;font-weight:600;">Explore PureCap</a></p>
          <p style="margin:20px 0 0;font-size:12px;color:#6c7d75;">You received this because you opted in to PureCap product updates. <a href="${unsubscribeUrl}" style="color:#1f3c2f;">Unsubscribe anytime</a>.</p>
        </div>`,
      });
      job.status = "sent";
      job.sentAt = new Date();
      await job.save();
      sent += 1;
    } catch (error) {
      job.status = "failed";
      job.lastError = String(error?.message || "Delivery failed").slice(0, 500);
      await job.save();
      skipped += 1;
    }
  }

  return { processed: subscribers.length, sent, skipped };
}
