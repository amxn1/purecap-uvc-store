import mongoose from "mongoose";
import { AuditEvent } from "./models/index.js";

/**
 * Persist an immutable staff audit record without letting audit storage failures mask primary errors.
 */
export async function recordAudit(req, { action, targetType, targetId, metadata }) {
  if (mongoose.connection.readyState !== 1 || !req?.user?._id) return null;
  try {
    return await AuditEvent.create({
      actorId: req.user._id,
      action,
      targetType,
      targetId: String(targetId),
      requestId: req.requestId,
      metadata,
    });
  } catch (error) {
    console.error("Audit log failed", { action, targetType, errorType: error.name });
    return null;
  }
}
