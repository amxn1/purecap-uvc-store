import Link from "next/link";
import type { Metadata } from "next";
import { ArrowRight, ChevronRight, SearchX, SlidersHorizontal } from "lucide-react";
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
  const input = await searchParams;
  const value = (key: string) => typeof input[key] === "string" ? input[key] : "";
  const query = new URLSearchParams({ limit: "12" });
  for (const key of ["q", "capacityMl", "color", "maxPricePaise", "sort", "page"]) {
    const field = value(key);
    if (field) query.set(key, field);
  }
  const { data, meta } = await listProducts(query.toString());
  const page = meta?.page ?? Number(value("page") || 1);
  const pages = meta ? Math.max(1, Math.ceil(meta.total / meta.limit)) : 1;
  const total = meta?.total ?? data.length;
  const hasFilters = ["q", "capacityMl", "color", "maxPricePaise", "sort"].some((key) => Boolean(value(key)));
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
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionJsonLd).replace(/</g, "\\u003c") }} />
    <nav aria-label="Breadcrumb" className="breadcrumbs">
      <Link href="/">Home</Link><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">Shop</span>
    </nav>
    <header className="shop-heading">
      <p className="eyebrow">PureCap Studio Collection</p>
      <h1>The collection</h1>
      <p>Insulated bottles with a rechargeable UV-C cap for already potable water.</p>
    </header>
    <div className="shop-layout">
      <form className="filter-bar shop-filters" action="/shop" aria-label="Filter bottles">
        <div className="filter-title"><SlidersHorizontal size={17} aria-hidden="true" /> Filters</div>
        {value("q") && <input type="hidden" name="q" value={value("q")} />}
        <label>Capacity<select name="capacityMl" defaultValue={value("capacityMl")}><option value="">Any capacity</option><option value="350">350 mL</option><option value="500">500 mL</option><option value="750">750 mL</option></select></label>
        <label>Color<select name="color" defaultValue={value("color")}><option value="">Any color</option><option value="Forest">Forest</option><option value="Slate">Slate</option><option value="Yellow">Yellow</option><option value="Rose">Rose</option></select></label>
        <label>Price<select name="maxPricePaise" defaultValue={value("maxPricePaise")}><option value="">Any price</option><option value="250000">Up to ₹2,500</option><option value="300000">Up to ₹3,000</option><option value="400000">Up to ₹4,000</option></select></label>
        <label>Sort<select name="sort" defaultValue={value("sort")}><option value="">Featured</option><option value="price-asc">Price low to high</option><option value="price-desc">Price high to low</option><option value="newest">Newest</option></select></label>
        <div className="shop-filter-actions">
          <button className="button small" type="submit">Apply filters</button>
          {hasFilters && <Link className="text-link" href="/shop">Clear</Link>}
        </div>
      </form>
      <div className="shop-results">
        <p className="shop-results-count">{total} {total === 1 ? "bottle" : "bottles"}</p>
        {data.length > 0 ? <div className={`catalog-grid${data.length === 1 ? " catalog-grid-single" : ""}`}>
          {data.map((product) => {
            const variant = product.variants[0];
            const edition = editions.find(({ name }) => product.slug === `purecap-${name.toLowerCase()}`);
            const path = `/products/${product.slug}`;
            return <article className="catalog-card" key={product.id}>
              <Link href={path} className="catalog-media" tabIndex={-1} aria-hidden="true">
                <ProductVisual
                  src={edition ? `/images/${edition.fruit}-care.webp` : product.gallery[0]?.url}
                  className={edition ? `catalog-studio catalog-${edition.fruit}` : ""}
                  color={variant?.colorCode}
                  backdrop={product.backdropColor}
                  title={product.title}
                />
              </Link>
              <div className="catalog-info">
                <div className="catalog-copy">
                  {variant && <p className="catalog-variant">{variant.capacityMl} mL · {variant.color}</p>}
                  <h2><Link href={path}>{product.title}</Link></h2>
                  {product.shortDescription && <p className="catalog-description">{product.shortDescription}</p>}
                  {variant && <div className="catalog-price"><strong className="price">{money(variant.pricePaise, variant.currency)}</strong>{product.isDemo && <span>Preview price</span>}</div>}
                </div>
                <Link className="button secondary catalog-link" aria-label={`View ${product.title}`} href={path}>View bottle <ArrowRight size={16} aria-hidden="true" /></Link>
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
    </div>
  </section>;
}
