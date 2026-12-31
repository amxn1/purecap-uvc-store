import { sellableLots } from "./inventory-filter.js";
import { releaseExpiredReservations } from "./reservations.js";
import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, send } from "./http.js";
import { Inventory, Order, Refund, Review, SupportTicket } from "./models/index.js";
import { activityReport } from "./insights.js";
import { authConfigured, gatewayConfigured, paymentsEnabled, webhookConfigured } from "./config.js";
import { deliveryReady } from "./mail.js";

function serviceChecks(config) {
  const mode = config.razorpayKeyId.startsWith("rzp_test_") ? "Test" :
    config.razorpayKeyId.startsWith("rzp_live_") ? "Live" : "Unknown";
  return {
    checkout: paymentsEnabled(config),
    gateway: gatewayConfigured(config) ? mode : "Missing keys",
    webhook: webhookConfigured(config),
    authentication: authConfigured(config),
    email: config.consoleAuthDelivery ? "Local console" : deliveryReady(config) ? "Configured" : "Missing settings",
    delivery: config.pinPrefixes.length > 0,
    https: config.frontendOrigins.every(origin => origin.startsWith("https://")),
  };
}

const dayMs = 86_400_000;
const dates = z.object({ from: z.string().date().optional(), to: z.string().date().optional() }).strict();

/**
 * Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR) and quote RFC-4180 CSV cells.
 */
export function escapeCsvCell(value) {
  const raw = String(value ?? "");
  const safe = /^(?:[\t\r\n]|[\s\u0000-\u001f]*[=+\-@＝＋－＠])/.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

function range(query) {
  const input = dates.parse(query);
  const today = new Date().toISOString().slice(0, 10);
  const lastDay = new Date(`${input.to ?? today}T00:00:00.000Z`);
  const end = new Date(lastDay.getTime() + dayMs);
  const start = input.from ? new Date(`${input.from}T00:00:00.000Z`) : new Date(end.getTime() - 30 * dayMs);
  if (!Number.isFinite(end - start) || start >= end || end - start > 366 * dayMs) {
    throw new ApiError(400, "INVALID_RANGE", "Choose an ordered date range of up to 366 days.");
  }
  return { start, end };
}

export function analyticsHandlers(config) {
  async function summary(query) {
    if (mongoose.connection.readyState !== 1) {
      throw new ApiError(503, "SERVICE_UNAVAILABLE", "MongoDB is not connected.");
    }
    const { start, end } = range(query);
    await releaseExpiredReservations();
    const orders = { createdAt: { $gte: start, $lt: end }, ...(config.production ? { isDevelopmentFixture: false } : {}) };
    const collected = {
      isDevelopmentFixture: false,
      paidAt: { $gte: start, $lt: end },
      paymentStatus: { $in: ["paid", "partially_refunded", "refunded"] },
    };
    const [status, paymentBreakdown, revenue, inventory] = await Promise.all([
      Order.aggregate([{ $match: orders }, { $group: { _id: "$fulfillmentStatus", count: { $sum: 1 } } }]),
      Order.aggregate([
        { $match: orders },
        { $group: { _id: "$paymentStatus", count: { $sum: 1 }, totalPaise: { $sum: "$totalPaise" } } },
      ]),
      Order.aggregate([
        { $match: collected },
        {
          $facet: {
            dates: [
              {
                $group: {
                  _id: { $dateToString: { date: "$paidAt", format: "%Y-%m-%d", timezone: "UTC" } },
                  revenuePaise: { $sum: "$totalPaise" },
                  refundedPaise: {
                    $sum: {
                      $cond: [
                        { $gt: ["$refundedPaise", 0] },
                        "$refundedPaise",
                        { $cond: [{ $eq: ["$paymentStatus", "refunded"] }, "$totalPaise", 0] },
                      ],
                    },
                  },
                  orders: { $sum: 1 },
                },
              },
              { $sort: { _id: 1 } },
            ],
            top: [
              { $unwind: "$items" },
              {
                $group: {
                  _id: "$items.variantId",
                  title: { $first: "$items.title" },
                  quantity: { $sum: "$items.quantity" },
                  revenuePaise: { $sum: "$items.totalPaise" },
                },
              },
              { $sort: { quantity: -1, _id: 1 } },
              { $limit: 10 },
            ],
          },
        },
      ]),
      Inventory.aggregate([
        { $match: sellableLots },
        {
          $group: {
            _id: "$variantId",
            threshold: { $max: "$lowStockThreshold" },
            available: {
              $sum: {
                $cond: [
                  { $eq: ["$status", "available"] },
                  { $subtract: [{ $subtract: ["$onHand", "$reserved"] }, "$held"] },
                  0,
                ],
              },
            },
          },
        },
        { $match: { $expr: { $lte: ["$available", "$threshold"] } } },
        { $count: "count" },
      ]),
    ]);
    const dailyRevenue = revenue[0].dates.map(({ _id, revenuePaise, refundedPaise, orders: paidOrders }) => ({
      date: _id,
      revenuePaise,
      refundedPaise,
      netRevenuePaise: revenuePaise - refundedPaise,
      orders: paidOrders,
    }));
    const totalOrders = status.reduce((total, row) => total + row.count, 0);
    const revenuePaise = dailyRevenue.reduce((total, day) => total + day.revenuePaise, 0);
    const refundedPaise = dailyRevenue.reduce((total, day) => total + day.refundedPaise, 0);
    const paidOrderCount = dailyRevenue.reduce((total, day) => total + day.orders, 0);
    const paymentStatusCounts = Object.fromEntries(paymentBreakdown.map(({ _id, count }) => [_id, count]));
    return {
      orders: totalOrders,
      paidOrders: paidOrderCount,
      statusCounts: Object.fromEntries(status.map(({ _id, count }) => [_id, count])),
      paymentStatusCounts,
      revenuePaise,
      refundedPaise,
      netRevenuePaise: revenuePaise - refundedPaise,
      dailyRevenue,
      topProducts: revenue[0].top.map(({ _id, title, quantity, revenuePaise: productRevenuePaise }) => ({
        variantId: String(_id),
        title,
        quantity,
        revenuePaise: productRevenuePaise,
      })),
      lowStock: inventory[0]?.count ?? 0,
    };
  }

  return {
    async view(req, res) {
      const data = await summary(req.query);
      const can = permission => req.user.role === "super_admin" || req.user.permissions.includes(permission);
      const [refunds, reviews, support] = await Promise.all([
        can("orders:read") ? Refund.countDocuments({ status: "pending" }) : undefined,
        can("reviews:moderate") ? Review.countDocuments({ status: "pending" }) : undefined,
        can("support:read") ? SupportTicket.countDocuments({ status: { $in: ["open", "in_progress"] } }) : undefined,
      ]);
      data.actionNeeded = {
        refunds, reviews, support,
        lowStock: can("inventory:read") ? data.lowStock : undefined,
      };
      if (req.user.role === "super_admin") data.services = serviceChecks(config);
      return send(res, data);
    },
    async report(req, res) {
      const period = range(req.query);
      const [sales, activity] = await Promise.all([summary(req.query), activityReport(period)]);
      return send(res, { ...sales, activity });
    },
    async acquisition(req, res) {
      const { daily } = await activityReport(range(req.query));
      const rows = daily.map(day => [day.date, day.visits, day.views, day.registrations, day.buyers,
        day.registrations ? (100 * day.buyers / day.registrations).toFixed(2) : "",
        day.browserErrors, day.apiErrors].map(escapeCsvCell).join(","));
      return res.attachment("purecap-acquisition.csv").type("text/csv").send([
        "date_utc,visit_starts,page_views,verified_registrations,new_buyers_by_range_end,conversion_percent,browser_errors,api_5xx",
        ...rows,
      ].join("\r\n"));
    },
    async export(req, res) {
      const report = await summary(req.query);
      const header = ["date_utc", "paid_orders", "gross_collected_paise", "refunded_paise", "net_revenue_paise"].join(",");
      const rows = report.dailyRevenue.map(({ date, orders, revenuePaise, refundedPaise, netRevenuePaise }) =>
        [date, orders, revenuePaise, refundedPaise, netRevenuePaise].map(escapeCsvCell).join(",")
      );
      const csv = [header, ...rows].join("\r\n");
      return res.attachment("purecap-revenue.csv").type("text/csv").send(csv);
    }
  };
}
