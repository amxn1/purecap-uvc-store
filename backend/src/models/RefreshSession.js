import { model, Schema } from 'mongoose'
import { objectId } from './shared.js'

const sessionSchema = new Schema({
  userId: objectId('User', true),
  audience: { type: String, enum: ['customer', 'staff'], required: true },
  tokenHash: { type: String, required: true, select: false, unique: true },
  familyId: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true, expires: 0 },
  revokedAt: { type: Date, default: null },
}, { timestamps: true })

sessionSchema.index({ userId: 1, audience: 1, revokedAt: 1 })

export const RefreshSession = model('RefreshSession', sessionSchema)
export default RefreshSession
