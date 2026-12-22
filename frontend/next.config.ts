import type { NextConfig } from "next";

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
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
        source: "/:section(account|admin|vendor|track|cart|checkout|reset-password|unsubscribe|login|signup|forgot-password)/:path*",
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
          { key: "Content-Security-Policy", value: "default-src 'none'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'" },
          { key: "Service-Worker-Allowed", value: "/" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;
