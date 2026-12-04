import { Schema } from 'mongoose'

export function objectId(ref, required = false) {
  const definition = { type: Schema.Types.ObjectId, required }
  if (ref) definition.ref = ref
  return definition
}

export function integer(min = 0, options = {}) {
  return {
    type: Number,
    min,
    validate: {
      validator: (value) => value == null || Number.isSafeInteger(value),
      message: '{PATH} must be a safe integer',
    },
    ...options,
  }
}

export function currency() {
  return { type: String, enum: ['INR'], default: 'INR', required: true }
}

export const addressFields = {
  name: { type: String, required: true, trim: true, maxlength: 100 },
  phone: { type: String, required: true, trim: true, maxlength: 20 },
  line1: { type: String, required: true, trim: true, maxlength: 200 },
  line2: { type: String, trim: true, maxlength: 200 },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  state: { type: String, required: true, trim: true, maxlength: 100 },
  pincode: { type: String, required: true, match: /^[1-9]\d{5}$/ },
  country: { type: String, enum: ['IN'], default: 'IN' },
}

export const imageSchema = new Schema({
  url: { type: String, required: true, trim: true, maxlength: 2048 },
  alt: { type: String, default: '', maxlength: 240 },
  publicId: { type: String, maxlength: 240 },
}, { _id: false })
