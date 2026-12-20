import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://purecap.cv";
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/vendor", "/account", "/checkout", "/cart", "/track", "/login", "/signup", "/reset-password"] }, sitemap: `${base}/sitemap.xml` };
}
