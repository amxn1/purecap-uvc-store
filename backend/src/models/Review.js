import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const reviewSchema = new Schema({
  userId: objectId('User', true),
  productId: objectId('Product', true),
  orderId: objectId('Order', true),
  lineId: objectId(undefined, true),
  rating: integer(1, { max: 5, required: true }),
  title: { type: String, trim: true, maxlength: 100 },
  text: { type: String, required: true, trim: true, maxlength: 2000 },
  status: { type: String, enum: ['pending', 'published', 'rejected', 'removed'], default: 'pending', required: true },
  moderatedBy: objectId('User'),
  moderatedAt: { type: Date, default: null },
}, { timestamps: true })

reviewSchema.index({ userId: 1, productId: 1 }, { unique: true })
reviewSchema.index({ productId: 1, status: 1, createdAt: -1 })

export const Review = model('Review', reviewSchema)
export default Review
