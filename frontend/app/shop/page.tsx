import { headers } from "next/headers";
import Link from "next/link";
import type { Metadata } from "next";
import { ArrowUpRight, SearchX, Sun } from "lucide-react";
import { CollectionTools } from "@/components/collection-tools";
import { ProductVisual } from "@/components/product-visual";
import { editions } from "@/components/studio-fruit";
import { listProducts, money } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Shop UV-C Insulated Bottles",
  description: "Compare and buy PureCap vacuum-insulated UV-C stainless-steel bottles in 350 mL, 500 mL, and 750 mL across Forest, Slate, Rose, and Yellow.",
  alternates: { canonical: "/shop" },
  openGraph: {
    type: "website",
    url: "/shop",
    title: "Shop PureCap UV-C Insulated Bottles",
    description: "Vacuum-insulated steel bottles from ₹2,299 with closed-cap UV-C design and removable washable gaskets.",
    images: [{ url: "/images/purecap-hero.webp", width: 1200, height: 630, alt: "PureCap UV-C insulated bottle collection" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "Shop PureCap UV-C Insulated Bottles",
    description: "Insulated UV-C water bottles in 350 mL, 500 mL, and 750 mL across India.",
    images: ["/images/purecap-hero.webp"],
  },
};
type Search = Record<string, string | string[] | undefined>;

export default async function Shop({ searchParams }: { searchParams: Promise<Search> }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const input = await searchParams;
  const value = (key: string) => typeof input[key] === "string" ? input[key] : "";
  const query = new URLSearchParams({ limit: "12" });
  for (const key of ["q", "capacityMl", "color", "maxPricePaise", "sort", "page"]) {
    const field = value(key);
    if (field) query.set(key, field);
  }
  const [{ data, meta }, colorCatalog] = await Promise.all([
    listProducts(query.toString()),
    value("color") ? listProducts("limit=50") : null,
  ]);
  const finishes = [...new Set((colorCatalog?.data ?? data).flatMap(p => p.variants.map(v => v.color)))].sort();
  const page = meta?.page ?? Number(value("page") || 1);
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;
  const total = meta?.total ?? data.length;
  function pageHref(next: number) {
    const copy = new URLSearchParams(query);
    copy.set("page", String(next));
    return `/shop?${copy}`;
  }
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://purecap.cv";
  const collectionJsonLd = {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: "PureCap UV-C Bottle Collection",
    url: new URL("/shop", base).href,
    mainEntity: {
      "@type": "ItemList",
      itemListElement: data.filter((p) => !p.isDemo).map((product, idx) => ({
        "@type": "ListItem",
        position: idx + 1,
        url: new URL(`/products/${product.slug}`, base).href,
        name: product.title,
      })),
    },
  };
  return <section className="container page-section commerce-shop">
    <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd).replace(/</g, "\\u003c") }} />
    <header className="collection-cover">
      <p><Sun size={17} aria-hidden /> Insulated UV-C bottles</p>
      <h1>The collection</h1>
      <Link href="/how-it-works">How the cap works <ArrowUpRight size={17} aria-hidden /></Link>
    </header>
    <CollectionTools key={query.toString()} query={query.toString()} total={total} finishes={finishes} />
    <div className="shop-results">
        {data.length > 0 ? <div className={`catalog-grid${data.length === 1 ? " catalog-grid-single" : ""}`}>
          {data.map((product) => {
            const variant = product.variants[0];
            const edition = editions.find(({ name }) => product.slug === `purecap-${name.toLowerCase()}`);
            const path = `/products/${product.slug}`;
            const href = variant && (value("color") || value("capacityMl")) ? path + "?variant=" + encodeURIComponent(variant.id) : path;
            const finishes = product.variants.filter((item, i, variants) => variants.findIndex(v => v.color === item.color) === i);
            return <article className="catalog-card" key={product.id}>
              <Link href={href} className="catalog-media" tabIndex={-1} aria-hidden="true">
                {edition && variant && /beige|black|mint/i.test(variant.color) ?
                  <span className="finish-preview" style={{ "--finish": variant.colorCode } as React.CSSProperties}><span className="pc-sample" /></span> :
                  <ProductVisual
                    src={edition ? `/images/${edition.fruit}-care.webp` : product.gallery[0]?.url}
                    className={edition ? `catalog-studio catalog-${edition.fruit}` : ""}
                    color={variant?.colorCode} backdrop={product.backdropColor} title={product.title}
                  />}
                <span className="catalog-open"><ArrowUpRight size={19} /></span>
              </Link>
              <div className="catalog-info">
                <h2><Link href={href}>{product.title}</Link></h2>
                {variant && <>
                  <div className="catalog-price">{money(variant.pricePaise, variant.currency)}{product.isDemo && <small>Preview price</small>}</div>
                  <p className="catalog-variant">{variant.capacityMl} mL · {variant.color}</p>
                  <div className="finish-links">
                    {finishes.map(item => <Link key={item.id} href={path + "?variant=" + encodeURIComponent(item.id)}
                      title={item.color} aria-label={`View ${product.title} in ${item.color}`}>
                      <span style={{ backgroundColor: item.colorCode }} />
                    </Link>)}
                  </div>
                </>}
              </div>
            </article>;
          })}
        </div> : <div className="empty commerce-empty">
          <span className="commerce-empty-icon"><SearchX size={24} aria-hidden="true" /></span>
          <h2>No bottles match</h2><p>Try a different capacity, color or price.</p><Link href="/shop" className="button secondary">Clear filters</Link>
        </div>}
        {pages > 1 && <nav className="button-row pagination" aria-label="Catalog pages">
          {page > 1 && <Link className="button secondary" href={pageHref(page - 1)}>Previous</Link>}
          <span>Page {page} of {pages}</span>
          {page < pages && <Link className="button secondary" href={pageHref(page + 1)}>Next</Link>}
        </nav>}
    </div>
  </section>;
}
