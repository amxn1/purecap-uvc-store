import { model, Schema } from 'mongoose'
import { integer, objectId } from './shared.js'

const challengeSchema = new Schema({
  userId: objectId('User'),
  purpose: { type: String, enum: ['signup', 'login', 'reset-password', 'track-order'], required: true },
  secretHash: { type: String, required: true, select: false },
  expiresAt: { type: Date, required: true, expires: 0 },
  attempts: integer(0, { default: 0 }),
  consumedAt: { type: Date, default: null },
  payload: { type: Schema.Types.Mixed },
}, { timestamps: true })

challengeSchema.index({ userId: 1, purpose: 1, createdAt: -1 })

export const AuthChallenge = model('AuthChallenge', challengeSchema)
export default AuthChallenge
