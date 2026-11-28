import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const shipmentEventSchema = new Schema({
  status: { type: String, required: true },
  at: { type: Date, default: Date.now },
  note: { type: String, maxlength: 500 },
  actorId: objectId('User'),
}, { _id: false })

const shipmentLineSchema = new Schema({
  lineId: objectId(undefined, true),
  inventoryId: objectId('Inventory', true),
  quantity: integer(1, { required: true }),
}, { _id: false })

const shipmentSchema = new Schema({
  orderId: objectId('Order', true),
  carrier: { type: String, required: true, trim: true, maxlength: 100 },
  trackingId: { type: String, trim: true, maxlength: 160 },
  trackingUrl: { type: String, trim: true, maxlength: 2048, match: /^https?:\/\//i },
  providerReference: { type: String, trim: true, maxlength: 160 },
  status: { type: String, enum: ['pending', 'shipped', 'delivered', 'cancelled'], default: 'pending', required: true },
  shippedAt: { type: Date, default: null },
  deliveredAt: { type: Date, default: null },
  events: [shipmentEventSchema],
  lines: [shipmentLineSchema],
}, { timestamps: true })

shipmentSchema.index({ orderId: 1, createdAt: -1 })

shipmentSchema.pre('validate', function () {
  if (['shipped', 'delivered'].includes(this.status) && !this.trackingId) {
    this.invalidate('trackingId', 'Dispatch requires a tracking ID')
  }
})

export const Shipment = model('Shipment', shipmentSchema)
export default Shipment
