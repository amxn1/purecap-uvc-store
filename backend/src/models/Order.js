import { model, Schema } from 'mongoose'
import { addressFields, currency, integer, objectId } from './shared.js'

const orderLineSchema = new Schema({
  variantId: objectId('Variant', true),
  productId: objectId('Product', true),
  sku: { type: String, required: true, maxlength: 64 },
  title: { type: String, required: true, maxlength: 160 },
  capacityMl: integer(1),
  color: { type: String, maxlength: 80 },
  quantity: integer(1, { required: true }),
  unitPricePaise: integer(0, { required: true }),
  totalPaise: integer(0, { required: true }),
})

const allocationSchema = new Schema({
  lineId: objectId(undefined, true),
  inventoryId: objectId('Inventory', true),
  quantity: integer(1, { required: true }),
}, { _id: false })

const statusEventSchema = new Schema({
  status: { type: String, required: true },
  at: { type: Date, default: Date.now },
  actorId: objectId('User'),
  note: { type: String, maxlength: 500 },
}, { _id: false })

const orderSchema = new Schema({
  reference: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
  userId: objectId('User'),
  guestEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
  shippingAddress: { type: new Schema(addressFields, { _id: false }), required: true },
  items: {
    type: [orderLineSchema],
    validate: { validator: (items) => items.length > 0, message: 'Orders must contain at least one line' },
  },
  allocations: [allocationSchema],
  couponCode: { type: String, trim: true, uppercase: true, maxlength: 64 },
  currency: currency(),
  subtotalPaise: integer(0, { required: true }),
  discountPaise: integer(0, { default: 0 }),
  shippingPaise: integer(0, { default: 0 }),
  taxPaise: integer(0, { default: 0 }),
  totalPaise: integer(0, { required: true }),
  pendingRefundPaise: integer(0, { default: 0 }),
  refundedPaise: integer(0, { default: 0 }),
  paymentStatus: { type: String, enum: ['unpaid', 'pending', 'paid', 'failed', 'partially_refunded', 'refunded'], default: 'unpaid', required: true },
  fulfillmentStatus: { type: String, enum: ['pending', 'processing', 'shipped', 'delivered', 'cancelled', 'on_hold'], default: 'pending', required: true },
  statusHistory: [statusEventSchema],
  paidAt: { type: Date, default: null },
  idempotencyKey: { type: String, trim: true, maxlength: 160 },
  isDevelopmentFixture: { type: Boolean, default: false },
}, { timestamps: true })

orderSchema.index({ idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } })
orderSchema.index({ userId: 1, createdAt: -1 })
orderSchema.index({ fulfillmentStatus: 1, createdAt: -1 })
orderSchema.index({ paidAt: -1 })

orderSchema.pre('validate', function () {
  if (!this.userId && !this.guestEmail) {
    this.invalidate('guestEmail', 'Orders must belong to a customer or have a guest email')
  }
})

export const Order = model('Order', orderSchema)
export default Order
