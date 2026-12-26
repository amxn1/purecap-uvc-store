import { siteUrl } from "@/lib/api-base";
import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const base = siteUrl();
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/vendor", "/account", "/checkout", "/cart", "/track", "/login", "/signup", "/reset-password"] }, sitemap: `${base}/sitemap.xml` };
}
