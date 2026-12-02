import mongoose from "mongoose";

let pending = null;

/**
 * Reuse an active Mongoose connection or coalesce concurrent cold-start connects.
 */
export async function ensureDbConnection(mongoUri) {
  if (!mongoUri) return false;
  if (mongoose.connection.readyState === 1) return true;
  if (!pending) {
    mongoose.set("bufferCommands", false);
    pending = mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 5_000 })
      .then(() => true)
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}
