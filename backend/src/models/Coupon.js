import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const redemptionSchema = new Schema({
  orderId: objectId('Order', true),
  userId: objectId('User'),
  redeemedAt: { type: Date, default: Date.now },
}, { _id: false })

const couponSchema = new Schema({
  code: { type: String, required: true, trim: true, uppercase: true, unique: true, match: /^[A-Z0-9_-]{2,40}$/ },
  type: { type: String, enum: ['fixed', 'percent'], required: true },
  value: integer(1, { required: true }),
  productIds: [objectId('Product')],
  variantIds: [objectId('Variant')],
  startsAt: { type: Date, default: Date.now },
  endsAt: { type: Date, default: null },
  minSubtotalPaise: integer(0, { default: 0 }),
  usageLimit: integer(1, { default: null }),
  redeemedCount: integer(0, { default: 0 }),
  redemptions: [redemptionSchema],
  active: { type: Boolean, default: true },
}, { timestamps: true })

couponSchema.pre('validate', function () {
  if (this.type === 'percent' && this.value > 100) {
    this.invalidate('value', 'Percent discounts must be between 1 and 100')
  }
  if (this.endsAt && this.startsAt && this.endsAt <= this.startsAt) {
    this.invalidate('endsAt', 'Expiry must be after the start date')
  }
})

export const Coupon = model('Coupon', couponSchema)
export default Coupon
