import { z } from "zod";
import mongoose from "mongoose";
import { recordAudit } from "./audit.js";
import { ApiError, objectId, send } from "./http.js";
import { Order, PaymentAttempt, Refund, Reservation } from "./models/index.js";
import { createRazorpayClient } from "./razorpay.js";
import { releaseStock } from "./reservations.js";

function mismatch() {
  return new ApiError(409, "REFUND_CONFLICT", "Refund details do not match the pending request.");
}

// HTTP responses and signed events can arrive in either order.
export async function settleRefund(entity, session, localId) {
  const id = localId ?? entity.notes?.refundId;
  const filter = objectId.safeParse(id).success ? { _id: id } : { providerRefundId: entity.id };
  const refund = await Refund.findOne(filter).session(session);
  if (!refund) throw new ApiError(503, "REFUND_UNAVAILABLE", "Refund record is not available yet.");
  const attempt = await PaymentAttempt.findById(refund.paymentAttemptId).session(session);
  if (!attempt || (refund.providerRefundId && refund.providerRefundId !== entity.id) ||
      (entity.payment_id && entity.payment_id !== attempt.providerPaymentId) ||
      (entity.amount != null && Number(entity.amount) !== refund.amountPaise) ||
      (entity.currency && entity.currency !== refund.currency)) throw mismatch();
  if (refund.status !== "pending") return refund;
  if (entity.id) refund.providerRefundId = entity.id;
  if (!["processed", "failed"].includes(entity.status)) return refund.save({ session });

  const order = await Order.findById(refund.orderId).session(session);
  if (!order || order.pendingRefundPaise !== refund.amountPaise) throw mismatch();
  order.pendingRefundPaise = 0;
  refund.status = entity.status;
  if (refund.status === "failed") {
    refund.failureReason = "Provider rejected the refund.";
  } else {
    refund.processedAt = new Date();
    order.refundedPaise += refund.amountPaise;
    const full = order.refundedPaise === order.totalPaise;
    order.paymentStatus = full ? "refunded" : "partially_refunded";
    order.statusHistory.push({ status: order.paymentStatus, actorId: refund.actorId, note: "Refund " + entity.id });
    if (full) {
      attempt.status = "refunded";
      await attempt.save({ session });
      if (!["shipped", "delivered"].includes(order.fulfillmentStatus)) {
        const reservation = await Reservation.findOneAndUpdate(
          { orderId: order._id, status: "committed" },
          { $set: { status: "released", releasedAt: new Date() } }, { session },
        );
        if (reservation) await releaseStock(reservation, "Full refund before shipment", session);
        order.fulfillmentStatus = "cancelled";
        order.statusHistory.push({ status: "cancelled", note: "Fully refunded before shipment" });
      }
    }
  }
  await order.save({ session });
  return refund.save({ session });
}

export async function requestRefund(config, req, res, input) {
  const idempotencyKey = input.idempotencyKey || `refund:${req.params.id}:${req.user._id}:${Date.now()}`;
  const { refund, replay } = await mongoose.connection.transaction(async (session) => {
    const previous = await Refund.findOne({ idempotencyKey }).session(session);
    if (previous) {
      if (!previous.orderId.equals(req.params.id) || (input.amountPaise && input.amountPaise !== previous.amountPaise)) {
        throw mismatch();
      }
      if (previous.status === "pending" && !previous.providerRefundId &&
          !await Order.exists({ _id: previous.orderId, pendingRefundPaise: previous.amountPaise }).session(session)) {
        throw mismatch();
      }
      return { refund: previous, replay: true };
    }
    const order = await Order.findById(req.params.id).session(session);
    if (!order) throw new ApiError(404, "ORDER_NOT_FOUND", "Order not found.");
    if (!["paid", "partially_refunded"].includes(order.paymentStatus) || order.pendingRefundPaise) {
      throw new ApiError(409, "INVALID_ORDER_STATE", "Refunds require a paid order with no refund in progress.");
    }
    const remaining = order.totalPaise - order.refundedPaise;
    const amountPaise = input.amountPaise ?? remaining;
    if (amountPaise <= 0 || amountPaise > remaining) {
      throw new ApiError(422, "INVALID_REFUND_AMOUNT", "Refund exceeds remaining captured amount.");
    }
    const attempt = await PaymentAttempt.findOne({ orderId: order._id, status: "captured" }).session(session);
    if (!attempt?.providerPaymentId) throw new ApiError(409, "PAYMENT_NOT_FOUND", "Captured payment not found.");
    order.pendingRefundPaise = amountPaise;
    await order.save({ session });
    const [created] = await Refund.create([{
      orderId: order._id, paymentAttemptId: attempt._id, provider: "razorpay",
      amountPaise, currency: order.currency, reason: input.reason || "Staff refund",
      idempotencyKey, actorId: req.user._id,
    }], { session });
    return { refund: created, replay: false };
  });

  let result = refund;
  if (refund.status === "pending" && !refund.providerRefundId) {
    const attempt = await PaymentAttempt.findById(refund.paymentAttemptId);
    let entity;
    try {
      entity = await createRazorpayClient(config).createRefund({
        paymentId: attempt.providerPaymentId, amountPaise: refund.amountPaise,
        idempotencyKey: refund.id,
        notes: { orderId: String(refund.orderId), refundId: refund.id },
      });
    } catch (error) {
      // A lost response is ambiguous. Keep funds locked and reuse the same
      // provider key on retry. Only a definitive rejection unlocks them.
      if (error.rejected) {
        await mongoose.connection.transaction((session) => settleRefund({ status: "failed" }, session, refund.id));
        throw error;
      }
      throw new ApiError(502, "REFUND_UNCONFIRMED", "Refund outcome unknown. Check refund history before retrying.");
    }
    if (!entity?.id) throw new ApiError(502, "REFUND_UNCONFIRMED", "Refund confirmation is pending.");
    result = await mongoose.connection.transaction((session) => settleRefund(entity, session, refund.id));
    await recordAudit(req, {
      action: "order.refund", targetType: "Order", targetId: refund.orderId,
      metadata: { refundId: refund.id, providerRefundId: result.providerRefundId, amountPaise: refund.amountPaise, reason: refund.reason },
    });
  }
  const order = await Order.findById(refund.orderId).lean();
  return send(res, {
    id: result.id, providerRefundId: result.providerRefundId, amountPaise: result.amountPaise,
    status: result.status, paymentStatus: order.paymentStatus, refundedPaise: order.refundedPaise,
    idempotentReplay: replay,
  }, { status: replay ? 200 : 201 });
}

export async function reconcileRefund(config, req, res) {
  const refund = await Refund.findById(req.params.id);
  if (!refund) throw new ApiError(404, "REFUND_NOT_FOUND", "Refund not found.");
  if (refund.status !== "pending") return send(res, { id: refund.id, status: refund.status });
  const { providerRefundId } = z.object({
    providerRefundId: z.string().regex(/^rfnd_[A-Za-z0-9_-]{1,150}$/).optional(),
  }).strict().parse(req.body ?? {});
  const id = refund.providerRefundId || providerRefundId;
  if (!id) throw new ApiError(409, "REFUND_ID_REQUIRED", "Provide the Razorpay refund ID for this pending refund.");
  const entity = await createRazorpayClient(config).fetchRefund(id);
  if (entity?.id !== id || !entity.payment_id || entity.amount !== refund.amountPaise ||
      entity.currency !== refund.currency || (!refund.providerRefundId && entity.notes?.refundId !== refund.id)) throw mismatch();
  const result = await mongoose.connection.transaction(session => settleRefund(entity, session, refund.id));
  await recordAudit(req, { action: "refund.reconcile", targetType: "Refund", targetId: refund._id,
    metadata: { status: result.status } });
  return send(res, { id: refund.id, status: result.status });
}
