import { model, Schema } from 'mongoose'

const newsletterSubscriberSchema = new Schema({
  email: { type: String, required: true, trim: true, lowercase: true, unique: true, maxlength: 254 },
  name: { type: String, trim: true, maxlength: 100 },
  source: { type: String, enum: ['footer', 'signup', 'account'], default: 'footer' },
  status: { type: String, enum: ['subscribed', 'unsubscribed'], default: 'subscribed', required: true },
  subscribedAt: { type: Date, default: Date.now },
  unsubscribedAt: { type: Date },
}, { timestamps: true })

export const NewsletterSubscriber = model('NewsletterSubscriber', newsletterSubscriberSchema)
export default NewsletterSubscriber
