import { createHmac } from "node:crypto";
import mongoose from "mongoose";
import { ApiError } from "./http.js";

// Keep a shared, short-lived count across API instances. No email addresses,
// passwords, codes or browser identifiers belong in the counter collection.
const AuthWindow = mongoose.model("AuthWindow", new mongoose.Schema({
  _id: String,
  count: Number,
  expiresAt: { type: Date, expires: 0, required: true },
}, { versionKey: false }));

const windowMs = 15 * 60_000;
export async function limitIdentity(config, scope, email, maximum, res) {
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
