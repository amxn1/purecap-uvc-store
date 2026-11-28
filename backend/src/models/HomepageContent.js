import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const homepageContentSchema = new Schema({
  key: { type: String, default: 'home', enum: ['home'], required: true, unique: true },
  draft: { type: Schema.Types.Mixed },
  published: { type: Schema.Types.Mixed },
  version: integer(0, { default: 0 }),
  publishedAt: { type: Date, default: null },
  updatedBy: objectId('User'),
  publishedBy: objectId('User'),
}, { timestamps: true })

export const HomepageContent = model('HomepageContent', homepageContentSchema)
export default HomepageContent
