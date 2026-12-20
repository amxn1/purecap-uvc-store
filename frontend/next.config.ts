import type { NextConfig } from "next";

const apiUrl = process.env.NEXT_PUBLIC_API_BASE_URL;
const apiOrigin = apiUrl && /^https?:\/\//.test(apiUrl) ? new URL(apiUrl).origin : "";
const dev = process.env.NODE_ENV === "development";
// Static App Router pages require inline bootstrap scripts. Restrict external
// scripts to the app and Razorpay, and forbid inline event handlers.
const policy = [
  "default-src 'self'",
  "base-uri 'none'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "script-src 'self' 'unsafe-inline' https://checkout.razorpay.com https://*.razorpay.com" + (dev ? " 'unsafe-eval'" : ""),
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' " + apiOrigin + " https://api.cloudinary.com https://*.razorpay.com https://*.razorpay.in" + (dev ? " ws: wss:" : ""),
  "frame-src 'self' https://*.razorpay.com https://*.razorpay.in",
  "form-action 'self' https://*.razorpay.com https://*.razorpay.in",
  "worker-src 'self' blob:",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: policy },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders,
      },
      // Keep the optional Google tag out of storefront, account and payment documents.
      {
        source: "/metrics.html",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Content-Security-Policy", value: [
            "default-src 'none'", "frame-ancestors 'self'", "base-uri 'none'",
            "script-src 'self' https://www.googletagmanager.com",
            "connect-src https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com",
            "img-src https://*.google-analytics.com https://*.googletagmanager.com",
          ].join("; ") },
        ],
      },
      {
        source: "/:section(account|admin|vendor|track|checkout|reset-password|unsubscribe|login|signup|forgot-password)/:path*",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
          { key: "Cache-Control", value: "private, no-store" },
        ],
      },
      {
        source: "/sw.js",
        headers: [
          ...securityHeaders,
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
