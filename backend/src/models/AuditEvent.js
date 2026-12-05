import { model, Schema } from 'mongoose'
import { objectId } from './shared.js'

const auditEventSchema = new Schema({
  actorId: objectId('User', true),
  action: { type: String, required: true, trim: true, maxlength: 100 },
  targetType: { type: String, required: true, trim: true, maxlength: 60 },
  targetId: { type: String, required: true, trim: true, maxlength: 100 },
  requestId: { type: String, trim: true, maxlength: 100 },
  metadata: { type: Schema.Types.Mixed },
}, { timestamps: { createdAt: true, updatedAt: false } })

auditEventSchema.index({ createdAt: -1 })
auditEventSchema.index({ actorId: 1, createdAt: -1 })
auditEventSchema.index({ targetType: 1, targetId: 1, createdAt: -1 })

export const AuditEvent = model('AuditEvent', auditEventSchema)
export default AuditEvent
