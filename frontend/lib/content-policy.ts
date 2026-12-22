const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
const apiOrigin = apiUrl && /^https?:\/\//.test(apiUrl) ? new URL(apiUrl).origin : "";
const dev = process.env.NODE_ENV === "development";

export function pagePolicy(nonce: string) {
  return [
    "default-src 'self'",
    "base-uri 'none'",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "script-src 'self' 'nonce-" + nonce + "' https://checkout.razorpay.com https://*.razorpay.com" + (dev ? " 'unsafe-eval'" : ""),
    "script-src-attr 'none'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' " + apiOrigin + " https://api.cloudinary.com https://*.razorpay.com https://*.razorpay.in" + (dev ? " ws: wss:" : ""),
    "frame-src 'self' https://*.razorpay.com https://*.razorpay.in",
    "form-action 'self' https://*.razorpay.com https://*.razorpay.in",
    "worker-src 'self' blob:",
  ].join("; ");
}
