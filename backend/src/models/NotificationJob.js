import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const notificationJobSchema = new Schema({
  dedupeKey: { type: String, required: true, unique: true, trim: true, maxlength: 160 },
  kind: {
    type: String,
    enum: ['order_confirmation', 'order_shipped', 'order_delivered', 'abandoned_cart', 'product_update'],
    required: true,
  },
  orderId: objectId('Order'),
  userId: objectId('User'),
  recipientEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  status: { type: String, enum: ['pending', 'sent', 'skipped', 'failed'], default: 'pending', required: true },
  attempts: integer(0, { default: 0 }),
  lastError: { type: String, maxlength: 500 },
  sentAt: { type: Date, default: null },
}, { timestamps: true })

notificationJobSchema.index({ status: 1, createdAt: -1 })

export const NotificationJob = model('NotificationJob', notificationJobSchema)
export default NotificationJob
