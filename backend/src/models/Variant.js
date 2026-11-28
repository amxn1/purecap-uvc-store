import { model, Schema } from 'mongoose'
import { currency, imageSchema, integer, objectId } from './shared.js'

const variantSchema = new Schema({
  productId: objectId('Product', true),
  sku: { type: String, required: true, trim: true, uppercase: true, maxlength: 64, unique: true },
  capacityMl: integer(1, { required: true }),
  color: { type: String, required: true, trim: true, maxlength: 80 },
  colorCode: { type: String, required: true, trim: true, lowercase: true, maxlength: 40 },
  pricePaise: integer(0, { required: true }),
  currency: currency(),
  status: { type: String, enum: ['draft', 'active', 'archived'], default: 'draft', required: true },
  gallery: [imageSchema],
}, { timestamps: true })

variantSchema.index({ productId: 1, capacityMl: 1, colorCode: 1 }, { unique: true })
variantSchema.index({ productId: 1, status: 1 })

export const Variant = model('Variant', variantSchema)
export default Variant
