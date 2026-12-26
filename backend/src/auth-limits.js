import { rateLimit } from "express-rate-limit";
import { createHmac } from "node:crypto";
import mongoose from "mongoose";
import { ApiError, rateLimitHandler } from "./http.js";

// Keep a shared, short-lived count across API instances. No email addresses,
// passwords, codes or browser identifiers belong in the counter collection.
const AuthWindow = mongoose.model("AuthWindow", new mongoose.Schema({
  _id: String,
  count: Number,
  expiresAt: { type: Date, expires: 0, required: true },
}, { versionKey: false }));

export async function limitIdentity(config, scope, email, maximum, res, windowMs = 15 * 60_000) {
  const now = Date.now();
  const end = (Math.floor(now / windowMs) + 1) * windowMs;
  const id = createHmac("sha256", config.challengeSecret)
    .update(JSON.stringify(["auth-limit", scope, email, end])).digest("hex");
  const counter = await AuthWindow.findOneAndUpdate({ _id: id },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(end) } },
    { upsert: true, returnDocument: "after" }).lean();
  if (counter.count > maximum) {
    res.set("Retry-After", String(Math.ceil((end - now) / 1000)));
    throw new ApiError(429, "RATE_LIMITED", "Too many requests. Try again later.");
  }
}

// Disconnected demos have no shared database. Connected instances share counters.
export function sharedLimit(config, scope, maximum, windowMs = 15 * 60_000) {
  const fallback = rateLimit({ windowMs, limit: maximum, standardHeaders: "draft-7",
    legacyHeaders: false, handler: rateLimitHandler });
  return async (req, res, next) => {
    if (mongoose.connection.readyState !== 1) return fallback(req, res, next);
    await limitIdentity(config, scope, req.ip, maximum, res, windowMs);
    next();
  };
}

export async function limitLogin(config, scope, req, res, email) {
  await limitIdentity(config, scope, [req.ip, email], 10, res);
  await limitIdentity(config, scope + "-global", email, 100, res);
}
