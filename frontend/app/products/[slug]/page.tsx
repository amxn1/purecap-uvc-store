import { headers } from "next/headers";
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronRight, Droplet, ListChecks } from "lucide-react";
import { ProductBuy } from "@/components/product-buy";
import { PureCapProductHero } from "@/components/purecap-product-hero";
import { ProductVisual } from "@/components/product-visual";
import { ReviewPanel } from "@/components/review-panel";
import { editions } from "@/components/studio-fruit";
import { getProduct, getReviews } from "@/lib/catalog";

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<{ variant?: string | string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return {};
  const title = product.seo?.title || product.title;
  const description = product.seo?.description || product.shortDescription;
  const ogImage = product.gallery[0]?.url || "/images/purecap-hero.webp";
  return {
    title,
    description,
    alternates: { canonical: `/products/${slug}` },
    openGraph: {
      type: "website",
      url: `/products/${slug}`,
      title: `${title} · PureCap`,
      description,
      images: [{ url: ogImage, alt: product.gallery[0]?.alt || product.title }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${title} · PureCap`,
      description,
      images: [ogImage],
    },
    robots: product.isDemo ? { index: false } : undefined,
  };
}

export default async function ProductPage({ params, searchParams }: Props) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const reviews = await getReviews(product);
  const related = product.relatedProducts.filter((item) => typeof item !== "string");
  const { variant } = await searchParams;
  const chosen = product.variants.find((item) => item.id === variant);
  const featuredProduct = chosen ? {
    ...product,
    variants: [chosen, ...product.variants.filter((item) => item.id !== chosen.id)],
  } : product.isDemo && slug === "purecap-one" ? {
    ...product,
    gallery: [...product.gallery, { url: "/images/purecap-cap.webp", alt: "Close-up of the PureCap bottle cap and its status light" }],
  } : product;
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://purecap.cv";
  const ratingCount = product.ratingSummary?.count ?? 0;
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.shortDescription,
    image: product.gallery.map(({ url }) => new URL(url, base).href),
    brand: { "@type": "Brand", name: "PureCap" },
    ...(ratingCount > 0 ? {
      aggregateRating: {
        "@type": "AggregateRating",
        ratingValue: product.ratingSummary?.average ?? 5,
        reviewCount: ratingCount,
      },
    } : {}),
    offers: product.variants.map((variant) => ({
      "@type": "Offer", sku: variant.sku, priceCurrency: variant.currency, price: variant.pricePaise / 100,
      availability: `https://schema.org/${variant.availableQuantity > 0 ? "InStock" : "OutOfStock"}`,
      url: new URL(`/products/${slug}`, base).href,
    })),
  };
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: base },
      { "@type": "ListItem", position: 2, name: "Shop", item: new URL("/shop", base).href },
      { "@type": "ListItem", position: 3, name: product.title, item: new URL(`/products/${slug}`, base).href },
    ],
  };
  return <div className="container page-section commerce-product">
    {!product.isDemo && <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />}
    {!product.isDemo && <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }} />}
    <nav aria-label="Breadcrumb" className="breadcrumbs">
      <Link href="/">Home</Link><ChevronRight size={14} aria-hidden="true" />
      <Link href="/shop">Shop</Link><ChevronRight size={14} aria-hidden="true" />
      <span aria-current="page">{product.title}</span>
    </nav>
    {editions.some(e => "purecap-" + e.name.toLowerCase() === slug) ? <PureCapProductHero key={chosen?.id ?? slug} product={featuredProduct} /> : <ProductBuy key={chosen?.id ?? slug} product={featuredProduct} />}
    <div className="detail-sections">
      <section className="panel commerce-detail-panel">
        <h2><ListChecks size={22} aria-hidden="true" /> Specifications</h2>
        <dl className="spec-list">
          {Object.entries(product.specs).map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}
        </dl>
        {product.approvedClaims.length > 0 && <ul className="product-claims">
          {product.approvedClaims.map((claim) => <li key={claim}>{claim}</li>)}
        </ul>}
      </section>
      <section className="panel commerce-detail-panel product-care">
        <h2><Droplet size={22} aria-hidden="true" /> Use and care</h2>
        <p>Fill with cool or room-temperature plain water from a source you already trust. Close the cap before starting a cycle. Continue washing the body, cap and gasket as directed.</p>
        <Link href="/care" className="text-link">See the care guide <ArrowRight size={16} aria-hidden="true" /></Link>
      </section>
    </div>
    <ReviewPanel product={product} reviews={reviews} />
    {related.length > 0 && <section className="product-related">
      <h2>Related products</h2>
      <ul>{related.map((item) => {
        const edition = editions.find(e => "purecap-" + e.name.toLowerCase() === item.slug);
        return <li key={item.id}>
        <Link href={`/products/${item.slug}`}>
          <ProductVisual src={edition ? `/images/${edition.fruit}-care.webp` : item.gallery[0]?.url} className={edition ? `catalog-studio catalog-${edition.fruit}` : ""} color={item.variants?.[0]?.colorCode} backdrop={item.backdropColor} title={item.title} />
          <span>{item.title} <ArrowRight size={16} aria-hidden="true" /></span>
        </Link>
      </li>})}</ul>
    </section>}
  </div>;
}
