import { siteUrl } from "@/lib/api-base";
import type { MetadataRoute } from "next";
import { listProducts } from "@/lib/catalog";

const staticRoutes = [
  { path: "/", changeFrequency: "daily" as const, priority: 1.0 },
  { path: "/shop", changeFrequency: "daily" as const, priority: 0.9 },
  { path: "/how-it-works", changeFrequency: "monthly" as const, priority: 0.8 },
  { path: "/about", changeFrequency: "monthly" as const, priority: 0.7 },
  { path: "/care", changeFrequency: "monthly" as const, priority: 0.7 },
  { path: "/help", changeFrequency: "monthly" as const, priority: 0.7 },
  { path: "/contact", changeFrequency: "monthly" as const, priority: 0.6 },
  { path: "/shipping-returns", changeFrequency: "monthly" as const, priority: 0.6 },
  { path: "/privacy", changeFrequency: "yearly" as const, priority: 0.4 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const data = [];
  for (let page = 1; ; page++) {
    const result = await listProducts("page=" + page);
    data.push(...result.data);
    if (!result.meta || !result.data.length || page * result.meta.limit >= result.meta.total) break;
  }
  // No authoritative edit dates are available. A crawl is not a content change.
  const productRoutes = data
    .filter((item) => !item.isDemo)
    .map(({ slug }) => ({
      url: `${base}/products/${slug}`,
      changeFrequency: "weekly" as const,
      priority: 0.85,
    }));

  return [
    ...staticRoutes.map(({ path, changeFrequency, priority }) => ({
      url: `${base}${path}`,
      changeFrequency,
      priority,
    })),
    ...productRoutes,
  ];
}
