import { model, Schema } from 'mongoose'
import { currency, integer, objectId } from './shared.js'

const refundSchema = new Schema({
  orderId: objectId('Order', true),
  paymentAttemptId: objectId('PaymentAttempt'),
  provider: { type: String, enum: ['razorpay'], default: 'razorpay', required: true },
  providerRefundId: { type: String, trim: true, maxlength: 160 },
  amountPaise: integer(1, { required: true }),
  currency: currency(),
  reason: { type: String, trim: true, maxlength: 500 },
  idempotencyKey: { type: String, required: true, trim: true, maxlength: 160, unique: true },
  status: { type: String, enum: ['pending', 'processed', 'failed'], default: 'pending', required: true },
  actorId: objectId('User', true),
  failureReason: { type: String, maxlength: 500 },
  processedAt: { type: Date, default: null },
}, { timestamps: true })

refundSchema.index({ orderId: 1, createdAt: -1 })
refundSchema.index({ providerRefundId: 1 }, { unique: true, partialFilterExpression: { providerRefundId: { $type: 'string' } } })

export const Refund = model('Refund', refundSchema)
export default Refund
