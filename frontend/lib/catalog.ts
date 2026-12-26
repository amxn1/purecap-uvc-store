import { cache } from "react";
import { api, ApiError } from "@/lib/api";

export type Variant = {
  id: string;
  sku: string;
  capacityMl: number;
  color: string;
  colorCode: string;
  pricePaise: number;
  currency: string;
  availableQuantity: number;
  status?: "draft" | "active" | "archived";
  gallery?: { url: string; alt: string }[];
};

export type Product = {
  id: string;
  slug: string;
  title: string;
  description: string;
  shortDescription: string;
  status?: "draft" | "published" | "archived";
  featured: boolean;
  backdropColor?: string;
  gallery: { url: string; alt: string }[];
  specs: Record<string, string>;
  approvedClaims: string[];
  variants: Variant[];
  relatedProducts: (string | Product)[];
  seo: { title?: string; description?: string };
  ratingSummary?: { average: number; count: number };
  isDemo?: boolean;
};

export type HomeContent = {
  hero?: { title?: string; description?: string; productSlug?: string };
  features?: { title: string; description: string }[];
  testimonials?: { quote: string; author: string }[];
  isDemo?: boolean;
};

export type Review = { id?: string; rating: number; title?: string; text?: string; body?: string; authorName?: string };

const demoEnabled = process.env.NEXT_PUBLIC_DEMO_CATALOG !== "false";

const demo: Product = {
  id: "demo-purecap-one", slug: "purecap-one", title: "PureCap One", featured: true, isDemo: true,
  shortDescription: "A vacuum-insulated steel bottle with a one-touch, closed-cap UV-C cycle.",
  description: "A simple bottle for your commute, desk or gym bag. Fill it from a source you already trust, close the cap and start the cycle with one touch. The rechargeable cap and removable gasket make everyday care easier.",
  gallery: [{ url: "/images/purecap-hero.webp", alt: "Olive PureCap bottle with a dark cap in a warm studio" }],
  specs: { Capacity: "500 mL nominal", Body: "Vacuum-insulated stainless steel", Charging: "USB-C", Cycle: "Manual, closed-cap", Care: "Hand wash and air dry" },
  approvedClaims: [], relatedProducts: [], seo: {},
  variants: [{ id: "000000000000000000000011", sku: "PC-ONE-500-FOREST", capacityMl: 500, color: "Forest", colorCode: "#48604a", pricePaise: 299900, currency: "INR", availableQuantity: 12 }],
};

export const money = (amount: number, currency = "INR") => new Intl.NumberFormat("en-IN", { style: "currency", currency, maximumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);

const homepageOptions = { next: { revalidate: 30 }, credentials: "omit" } as const;

export async function listProducts(query = "", context?: "homepage") {
  try {
    const result = await api<Product[]>(`/products${query ? `?${query}` : ""}`,
      context === "homepage" ? homepageOptions : demoEnabled ? { next: { revalidate: 60 } } : { cache: "no-store" });
    if (result.data.length || !demoEnabled || result.meta?.total) return result;
  } catch {
    if (!demoEnabled) return { data: [], meta: { total: 0, page: 1, limit: 12 } };
  }
  return { data: filterDemo(new URLSearchParams(query)), meta: undefined };
}

function filterDemo(query: URLSearchParams) {
  const capacity = query.get("capacityMl");
  const color = query.get("color")?.toLowerCase();
  const max = query.get("maxPricePaise");
  const search = query.get("q")?.toLowerCase();
  const variant = demo.variants[0];
  if ((capacity && Number(capacity) !== variant.capacityMl) || (color && !variant.color.toLowerCase().includes(color)) ||
     (max && Number(max) < variant.pricePaise) || (search && !demo.title.toLowerCase().includes(search)) || Number(query.get("page") ?? 1) > 1) return [];
  return [demo];
}

export const getProduct = cache(async (slug: string) => {
  if (demoEnabled && slug === demo.slug) {
    try { return (await api<Product>(`/products/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } })).data; }
    catch { return demo; }
  }
  try { return (await api<Product>(`/products/${encodeURIComponent(slug)}`, { cache: "no-store" })).data; }
  catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    return null;
  }
});

export async function getReviews(product: Product) {
  if (product.isDemo) return [];
  try { return (await api<Review[]>(`/products/${encodeURIComponent(product.slug)}/reviews`, { next: { revalidate: 300 } })).data; }
  catch { return []; }
}

export async function getHomeContent(): Promise<HomeContent> {
  try { return (await api<HomeContent>("/content/home", homepageOptions)).data ?? {}; }
  catch { return {}; }
}
