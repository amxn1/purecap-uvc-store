import mongoose from "mongoose";
import { z } from "zod";
import { ApiError, objectId, send } from "./http.js";
import { Inventory, Variant } from "./models/index.js";

const pagination = z.object({ after: objectId.optional() }).strict();
const stockReport = z.object({ quantity: z.number().int().min(0).max(100_000) }).strict();
const pageSize = 30;

export async function vendorInventory(req, res) {
  if (mongoose.connection.readyState !== 1) throw new ApiError(503, "UNAVAILABLE", "Database is unavailable.");
  const { after } = pagination.parse(req.query);
  const filter = { vendorId: req.user._id };
  if (after) filter._id = { $gt: after };
  const lots = await Inventory.find(filter).sort({ _id: 1 }).limit(pageSize + 1)
    .select("variantId lotCode kind status onHand vendorReport").lean();
  const page = lots.slice(0, pageSize);
  const variants = await Variant.find({ _id: { $in: page.map(lot => lot.variantId) } }).select("sku").lean();
  const skus = new Map(variants.map(variant => [String(variant._id), variant.sku]));
  return send(res, {
    lots: page.map(lot => ({
      id: String(lot._id), sku: skus.get(String(lot.variantId)) ?? "Unknown SKU",
      lotCode: lot.lotCode, kind: lot.kind, status: lot.status, onHand: lot.onHand,
      report: lot.vendorReport?.at ? lot.vendorReport : null,
    })),
    next: lots.length > pageSize ? String(page.at(-1)._id) : null,
  });
}

export async function reportVendorStock(req, res) {
  if (mongoose.connection.readyState !== 1) throw new ApiError(503, "UNAVAILABLE", "Database is unavailable.");
  const { quantity } = stockReport.parse(req.body);
  const report = { quantity, at: new Date() };
  const lot = await Inventory.findOneAndUpdate(
    { _id: req.params.id, vendorId: req.user._id },
    { $set: { vendorReport: report } },
    { timestamps: false },
  );
  if (!lot) throw new ApiError(404, "LOT_NOT_FOUND", "Assigned lot not found.");
  return send(res, report);
}
