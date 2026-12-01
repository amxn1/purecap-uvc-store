import { model, Schema } from 'mongoose'
import { objectId } from './shared.js'

const supportTicketSchema = new Schema({
  orderId: objectId('Order'),
  userId: objectId('User'),
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  subject: { type: String, required: true, trim: true, maxlength: 200 },
  reason: { type: String, trim: true, maxlength: 500 },
  status: { type: String, enum: ['open', 'in_progress', 'resolved', 'closed'], default: 'open', required: true },
  resolution: { type: String, trim: true, maxlength: 1000 },
}, { timestamps: true })

supportTicketSchema.index({ status: 1, createdAt: -1 })

export const SupportTicket = model('SupportTicket', supportTicketSchema)
export default SupportTicket
