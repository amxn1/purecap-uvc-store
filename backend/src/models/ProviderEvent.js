import { model, Schema } from 'mongoose'

const providerEventSchema = new Schema({
  provider: { type: String, enum: ['razorpay'], required: true },
  eventId: { type: String, required: true, trim: true, maxlength: 160 },
  eventType: { type: String, required: true, trim: true, maxlength: 120 },
  providerOrderId: { type: String, trim: true, maxlength: 160 },
  providerPaymentId: { type: String, trim: true, maxlength: 160 },
  payloadHash: { type: String, match: /^[a-f0-9]{64}$/ },
  status: { type: String, enum: ['processed', 'ignored', 'failed'], default: 'processed', required: true },
  processedAt: { type: Date, default: Date.now },
}, { timestamps: true })

providerEventSchema.index({ provider: 1, eventId: 1 }, { unique: true })

export const ProviderEvent = model('ProviderEvent', providerEventSchema)
export default ProviderEvent
