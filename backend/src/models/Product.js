import { model, Schema } from 'mongoose'
import { imageSchema, integer, objectId } from './shared.js'

const productSchema = new Schema({
  slug: { type: String, required: true, trim: true, lowercase: true, unique: true, match: /^[a-z0-9]+(?:-[a-z0-9]+)*$/ },
  title: { type: String, required: true, trim: true, maxlength: 160 },
  description: { type: String, required: true, trim: true, maxlength: 12000 },
  shortDescription: { type: String, trim: true, maxlength: 320 },
  status: { type: String, enum: ['draft', 'published', 'archived'], default: 'draft', required: true },
  featured: { type: Boolean, default: false },
  backdropColor: { type: String, trim: true, match: /^#[0-9a-fA-F]{6}$/ },
  gallery: [imageSchema],
  specs: { type: Map, of: String },
  usage: { type: String, maxlength: 4000 },
  care: { type: String, maxlength: 4000 },
  approvedClaims: [{ type: String, trim: true, maxlength: 500 }],
  seo: {
    title: { type: String, maxlength: 160 },
    description: { type: String, maxlength: 320 },
  },
  ratingSummary: {
    average: { type: Number, min: 0, max: 5, default: 0 },
    count: integer(0, { default: 0 }),
  },
  relatedProductIds: [objectId('Product')],
}, { timestamps: true })

productSchema.index({ status: 1, featured: -1, createdAt: -1 })

export const Product = model('Product', productSchema)
export default Product
