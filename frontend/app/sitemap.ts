import type { MetadataRoute } from "next";
import { listProducts } from "@/lib/catalog";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const { data } = await listProducts();
  return ["", "/shop", "/how-it-works", "/care", "/help", ...data.filter((item) => !item.isDemo).map(({ slug }) => `/products/${slug}`)].map((path) => ({ url: `${base}${path}` }));
}
