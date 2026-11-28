import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const cartItemSchema = new Schema({
  variantId: objectId('Variant', true),
  quantity: integer(1, { required: true }),
}, { _id: false })

const cartSchema = new Schema({
  userId: { ...objectId('User', true), unique: true },
  items: {
    type: [cartItemSchema],
    validate: {
      validator: (items) => new Set(items.map((item) => String(item.variantId))).size === items.length,
      message: 'A variant may appear in the cart once',
    },
  },
  couponCode: { type: String, uppercase: true, trim: true, maxlength: 64 },
}, { timestamps: true })

export const Cart = model('Cart', cartSchema)
export default Cart
