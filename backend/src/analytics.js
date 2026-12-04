import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, send } from "./http.js";
import { Inventory, Order } from "./models/index.js";

const dayMs = 86_400_000;
const dates = z.object({ from: z.string().date().optional(), to: z.string().date().optional() }).strict();

function range(query) {
  const input = dates.parse(query);
  const today = new Date().toISOString().slice(0, 10);
  const lastDay = new Date(`${input.to ?? today}T00:00:00.000Z`);
  const end = new Date(lastDay.getTime() + dayMs);
  const start = input.from ? new Date(`${input.from}T00:00:00.000Z`) : new Date(end.getTime() - 30 * dayMs);
  if (start >= end || end - start > 366 * dayMs) {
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
    const orders = { createdAt: { $gte: start, $lt: end }, ...(config.production ? { isDevelopmentFixture: false } : {}) };
    const collected = { isDevelopmentFixture: false, paidAt: { $gte: start, $lt: end },
      paymentStatus: { $in: ["paid", "partially_refunded", "refunded"] } };
    const [status, revenue, inventory] = await Promise.all([
      Order.aggregate([{ $match: orders }, { $group: { _id: "$fulfillmentStatus", count: { $sum: 1 } } }]),
      Order.aggregate([{ $match: collected }, { $facet: {
        dates: [{ $group: { _id: { $dateToString: { date: "$paidAt", format: "%Y-%m-%d", timezone: "UTC" } },
          revenuePaise: { $sum: "$totalPaise" } } }, { $sort: { _id: 1 } }],
        top: [{ $unwind: "$items" }, { $group: { _id: "$items.variantId", title: { $first: "$items.title" },
          quantity: { $sum: "$items.quantity" } } }, { $sort: { quantity: -1, _id: 1 } }, { $limit: 10 }]
      } }]),
      Inventory.aggregate([
        { $group: { _id: "$variantId", threshold: { $max: "$lowStockThreshold" }, available: { $sum: {
          $cond: [{ $eq: ["$status", "available"] }, { $subtract: [{ $subtract: ["$onHand", "$reserved"] }, "$held"] }, 0]
        } } } },
        { $match: { $expr: { $lte: ["$available", "$threshold"] } } },
        { $count: "count" }
      ])
    ]);
    const dailyRevenue = revenue[0].dates.map(({ _id, revenuePaise }) => ({ date: _id, revenuePaise }));
    return {
      orders: status.reduce((total, row) => total + row.count, 0),
      statusCounts: Object.fromEntries(status.map(({ _id, count }) => [_id, count])),
      revenuePaise: dailyRevenue.reduce((total, day) => total + day.revenuePaise, 0),
      dailyRevenue,
      topProducts: revenue[0].top.map(({ _id, title, quantity }) => ({ variantId: String(_id), title, quantity })),
      lowStock: inventory[0]?.count ?? 0
    };
  }

  return {
    async view(req, res) { return send(res, await summary(req.query)); },
    async export(req, res) {
      const report = await summary(req.query);
      const csv = ["date_utc,gross_collected_paise", ...report.dailyRevenue.map(({ date, revenuePaise }) => `${date},${revenuePaise}`)].join("\r\n");
      return res.attachment("purecap-revenue.csv").type("text/csv").send(csv);
    }
  };
}
