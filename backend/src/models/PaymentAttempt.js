import { model, Schema } from 'mongoose'
import { currency, integer, objectId } from './shared.js'

const paymentAttemptSchema = new Schema({
  orderId: objectId('Order', true),
  provider: { type: String, enum: ['razorpay'], default: 'razorpay', required: true },
  providerOrderId: { type: String, trim: true, maxlength: 160 },
  providerPaymentId: { type: String, trim: true, maxlength: 160 },
  amountPaise: integer(0, { required: true }),
  currency: currency(),
  status: { type: String, enum: ['created', 'authorized', 'captured', 'failed', 'refunded'], default: 'created', required: true },
  idempotencyKey: { type: String, required: true, trim: true, maxlength: 160, unique: true },
  failureCode: { type: String, maxlength: 120 },
  failureReason: { type: String, maxlength: 500 },
  capturedAt: { type: Date, default: null },
}, { timestamps: true })

paymentAttemptSchema.index({ orderId: 1, createdAt: -1 })
paymentAttemptSchema.index({ providerOrderId: 1 }, { unique: true, partialFilterExpression: { providerOrderId: { $type: 'string' } } })
paymentAttemptSchema.index({ providerPaymentId: 1 }, { partialFilterExpression: { providerPaymentId: { $type: 'string' } } })

export const PaymentAttempt = model('PaymentAttempt', paymentAttemptSchema)
export default PaymentAttempt
