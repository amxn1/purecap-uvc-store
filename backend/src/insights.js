import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, send } from "./http.js";
import { User, Order } from "./models/index.js";

const dayMs = 86400000;
const pages = ["home", "shop", "product", "cart", "checkout", "info"];
const traffic = z.discriminatedUnion("event", [
  z.object({ event: z.literal("view"), page: z.enum(pages), visit: z.boolean() }).strict(),
  z.object({ event: z.literal("browserError"), page: z.enum(pages) }).strict(),
]);

// Bound the number of counters per day. Never store URLs, tokens, IPs or exception messages.
const metricSchema = new mongoose.Schema({
  day: { type: Date, required: true, expires: 400 * 86400 },
  bucket: { type: String, required: true, enum: [...pages, "api"] },
  views: Number, visits: Number, browserErrors: Number, apiErrors: Number,
});
metricSchema.index({ day: 1, bucket: 1 }, { unique: true });
const Metric = mongoose.model("DailyMetric", metricSchema);
function increment(bucket, counters) {
  const day = new Date();
  day.setUTCHours(0, 0, 0, 0);
  return Metric.updateOne({ day, bucket }, { $inc: counters }, { upsert: true }).exec();
}

export function countApiFailures(req, res, next) {
  res.once("finish", () => {
    if (res.statusCode < 500 || mongoose.connection.readyState !== 1 || req.originalUrl.startsWith("/api/traffic")) return;
    void increment("api", { apiErrors: 1 }).catch(() => console.warn("API error counter unavailable"));
  });
  next();
}

export async function recordTraffic(req, res) {
  const input = traffic.parse(req.body);
  if (mongoose.connection.readyState !== 1) throw new ApiError(503, "UNAVAILABLE", "Counters unavailable.");
  await increment(input.page, input.event === "view"
    ? { views: 1, visits: Number(input.visit) } : { browserErrors: 1 });
  res.status(204).end();
}

const feedbackInput = z.object({
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().min(1).max(1000),
}).strict();
const feedbackSchema = new mongoose.Schema({
  rating: { type: Number, required: true, min: 1, max: 5 },
  comment: { type: String, required: true, maxlength: 1000 },
  createdAt: { type: Date, default: Date.now, expires: 180 * 86400 },
});
const Feedback = mongoose.model("StoreFeedback", feedbackSchema);
export async function submitFeedback(req, res) {
  if (mongoose.connection.readyState !== 1) throw new ApiError(503, "UNAVAILABLE", "Database is unavailable.");
  await Feedback.create(feedbackInput.parse(req.body));
  return send(res, { received: true }, { status: 201 });
}
export async function listFeedback(req, res) {
  if (mongoose.connection.readyState !== 1) throw new ApiError(503, "UNAVAILABLE", "Database is unavailable.");
  const items = await Feedback.find().sort({ createdAt: -1 }).limit(50).select("rating comment createdAt").lean();
  return send(res, items);
}

export async function activityReport({ start, end }) {
  if (mongoose.connection.readyState !== 1) throw new ApiError(503, "UNAVAILABLE", "Reporting is unavailable.");
  const period = { $gte: start, $lt: end };
  const [metrics, customers] = await Promise.all([
    Metric.find({ day: period }).lean(),
    User.aggregate([
      { $match: { accountType: "customer", verifiedAt: period } },
      { $lookup: {
        from: Order.collection.name, localField: "_id", foreignField: "userId",
        let: { registered: "$verifiedAt" },
        pipeline: [
          { $match: {
            isDevelopmentFixture: false, paymentStatus: { $in: ["paid", "partially_refunded", "refunded"] },
            paidAt: { $lt: end }, $expr: { $gte: ["$paidAt", "$$registered"] },
          } },
          { $limit: 1 }, { $project: { _id: 1 } },
        ],
        as: "purchases",
      } },
      { $group: {
        _id: { $dateToString: { date: "$verifiedAt", format: "%Y-%m-%d", timezone: "UTC" } },
        registrations: { $sum: 1 }, buyers: { $sum: { $size: "$purchases" } },
      } },
    ]),
  ]);
  const days = new Map();
  for (let t = start.getTime(); t < end.getTime(); t += dayMs) {
    const date = new Date(t).toISOString().slice(0, 10);
    days.set(date, { date, visits: 0, views: 0, registrations: 0, buyers: 0, browserErrors: 0, apiErrors: 0 });
  }
  const pageViews = Object.fromEntries(pages.map(page => [page, 0]));
  for (const m of metrics) {
    const day = days.get(m.day.toISOString().slice(0, 10));
    for (const key of ["views", "visits", "apiErrors", "browserErrors"]) day[key] += m[key] ?? 0;
    if (m.bucket !== "api") pageViews[m.bucket] += m.views ?? 0;
  }
  for (const { _id, registrations, buyers } of customers) {
    Object.assign(days.get(_id), { registrations, buyers });
  }
  return { daily: Array.from(days.values()).reverse(), pageViews };
}
