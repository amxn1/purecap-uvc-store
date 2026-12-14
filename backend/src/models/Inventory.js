import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const movementSchema = new Schema({
  actorId: objectId('User'),
  orderId: objectId('Order'),
  kind: { type: String, enum: ['receipt', 'adjustment', 'reserve', 'release', 'ship', 'hold', 'unhold'], required: true },
  quantity: integer(Number.MIN_SAFE_INTEGER, { required: true }),
  reason: { type: String, maxlength: 500 },
  at: { type: Date, default: Date.now },
})

const inventorySchema = new Schema({
  variantId: objectId('Variant', true),
  kind: { type: String, enum: ['sellable', 'spare'], default: 'sellable', required: true },
  lotCode: { type: String, required: true, trim: true, maxlength: 100, default: 'default' },
  onHand: integer(0, { default: 0, required: true }),
  reserved: integer(0, { default: 0, required: true }),
  held: integer(0, { default: 0, required: true }),
  status: { type: String, enum: ['available', 'held'], default: 'available', required: true },
  lowStockThreshold: integer(0, { default: 5 }),
  holdReason: { type: String, maxlength: 500 },
  vendorId: objectId('User'),
  vendorReport: {
    quantity: integer(0),
    at: Date,
  },
  movements: [movementSchema],
}, { timestamps: true })

inventorySchema.index({ variantId: 1, lotCode: 1 }, { unique: true })
inventorySchema.index({ variantId: 1, status: 1 })
inventorySchema.index({ vendorId: 1, _id: 1 })

inventorySchema.pre('validate', function () {
  if (this.reserved + this.held > this.onHand) {
    this.invalidate('onHand', 'On-hand quantity must cover reserved and held stock')
  }
})

export const Inventory = model('Inventory', inventorySchema)
export default Inventory
