import { sellableLots } from "./inventory-filter.js";
import mongoose from "mongoose";
import { ApiError } from "./http.js";
import { Coupon, Inventory, Order, PaymentAttempt, Reservation } from "./models/index.js";

// Plan every line before writing. A late capture can then go on hold without
// leaving some of its items reserved when another item is unavailable.
export async function reserveStock(orderId, items, session) {
  const lines = [];
  for (const item of items) {
    let remaining = item.quantity;
    const lots = await Inventory.find({ variantId: item.variantId, ...sellableLots, status: "available" })
      .sort({ createdAt: 1, _id: 1 }).session(session).lean();
    for (const lot of lots) {
      const quantity = Math.min(remaining, lot.onHand - lot.reserved - lot.held);
      if (quantity <= 0) continue;
      lines.push({ lineId: item._id, variantId: item.variantId, inventoryId: lot._id, quantity });
      remaining -= quantity;
      if (!remaining) break;
    }
    if (remaining) return null;
  }
  for (const { inventoryId, quantity } of lines) {
    const result = await Inventory.updateOne({
      _id: inventoryId, status: "available", ...sellableLots,
      $expr: { $gte: [{ $subtract: [{ $subtract: ["$onHand", "$reserved"] }, "$held"] }, quantity] },
    }, {
      $inc: { reserved: quantity },
      $push: { movements: { orderId, kind: "reserve", quantity: -quantity, reason: "Checkout reservation" } },
    }, { session });
    if (!result.modifiedCount) throw new ApiError(409, "INSUFFICIENT_STOCK", "Stock changed during checkout.");
  }
  return lines;
}

export async function releaseStock(reservation, reason, session) {
  for (const { inventoryId, quantity } of reservation.lines) {
    const result = await Inventory.updateOne(
      { _id: inventoryId, reserved: { $gte: quantity } },
      {
        $inc: { reserved: -quantity },
        $push: { movements: { orderId: reservation.orderId, kind: "release", quantity, reason } },
      }, { session },
    );
    if (!result.modifiedCount) throw new ApiError(409, "INVENTORY_CONFLICT", "Reserved stock needs reconciliation.");
  }
}

// All callers provide a transaction, including payment failure webhooks.
export async function cancelUnpaid(orderId, failureCode, failureReason, session, cutoff) {
  const reservation = await Reservation.findOneAndUpdate({
    orderId, status: "active", ...(cutoff && { expiresAt: { $lte: cutoff } }),
  }, {
    $set: { status: cutoff ? "expired" : "released", releasedAt: new Date() },
  }, { session });
  if (!reservation) return false;
  const order = await Order.findOneAndUpdate({
    _id: orderId, paymentStatus: { $in: ["unpaid", "pending"] },
  }, {
    $set: { paymentStatus: "failed", fulfillmentStatus: "cancelled" },
    $push: { statusHistory: { status: "cancelled", at: new Date(), note: failureReason } },
  }, { session });
  if (!order) throw new ApiError(409, "ORDER_CONFLICT", "Reservation and order states disagree.");
  await releaseStock(reservation, failureReason, session);
  if (order.couponCode) {
    await Coupon.updateOne(
      { code: order.couponCode, "redemptions.orderId": orderId, redeemedCount: { $gt: 0 } },
      { $inc: { redeemedCount: -1 }, $pull: { redemptions: { orderId } } }, { session },
    );
  }
  await PaymentAttempt.updateMany(
    { orderId, status: { $in: ["created", "authorized"] } },
    { $set: { status: "failed", failureCode, failureReason } }, { session },
  );
  return true;
}

export async function releaseExpiredReservations() {
  if (mongoose.connection.readyState !== 1) return 0;
  const cutoff = new Date();
  let released = 0;
  const expired = Reservation.find({ status: "active", expiresAt: { $lte: cutoff } })
    .select("orderId").lean().cursor();
  for await (const { orderId } of expired) {
    const changed = await mongoose.connection.transaction((session) =>
      cancelUnpaid(orderId, "RESERVATION_EXPIRED", "Payment window expired", session, cutoff));
    if (changed) released++;
  }
  return released;
}
