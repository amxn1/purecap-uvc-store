import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const reservationLineSchema = new Schema({
  lineId: objectId(undefined, true),
  variantId: objectId('Variant', true),
  inventoryId: objectId('Inventory', true),
  quantity: integer(1, { required: true }),
}, { _id: false })

const reservationSchema = new Schema({
  orderId: { ...objectId('Order', true), unique: true },
  status: { type: String, enum: ['active', 'committed', 'released', 'expired'], default: 'active', required: true },
  expiresAt: { type: Date, required: true },
  lines: [reservationLineSchema],
  committedAt: { type: Date, default: null },
  releasedAt: { type: Date, default: null },
}, { timestamps: true })

reservationSchema.index({ status: 1, expiresAt: 1 })

export const Reservation = model('Reservation', reservationSchema)
export default Reservation
