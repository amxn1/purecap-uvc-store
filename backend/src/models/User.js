import { model, Schema } from 'mongoose'
import { addressFields, objectId } from './shared.js'

const addressSchema = new Schema({
  ...addressFields,
  isDefault: { type: Boolean, default: false },
})

const userSchema = new Schema({
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254, unique: true },
  passwordHash: { type: String, required: true, select: false },
  name: { type: String, required: true, trim: true, maxlength: 100 },
  accountType: { type: String, enum: ['customer', 'staff'], default: 'customer', required: true },
  role: { type: String, enum: ['customer', 'super_admin', 'staff', 'vendor'], default: 'customer', required: true },
  permissions: [{ type: String, trim: true, maxlength: 100 }],
  verifiedAt: { type: Date, default: null },
  blockedAt: { type: Date, default: null },
  marketingOptIn: { type: Boolean, default: false },
  marketingOptInAt: { type: Date, default: null },
  addresses: [addressSchema],
  wishlist: [objectId('Variant')],
}, { timestamps: true })

userSchema.index({ accountType: 1, createdAt: -1 })
userSchema.index({ accountType: 1, verifiedAt: -1 })

userSchema.pre('validate', function () {
  if ((this.accountType === 'customer') !== (this.role === 'customer')) {
    this.invalidate('role', 'Role is incompatible with account type')
  }
  if (['customer', 'vendor'].includes(this.role) && this.permissions.length > 0) {
    this.invalidate('permissions', 'Customer and vendor accounts cannot carry staff permissions')
  }
})

export const User = model('User', userSchema)
export default User
