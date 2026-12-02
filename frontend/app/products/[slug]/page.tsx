import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight, ChevronRight, Droplet, ListChecks } from "lucide-react";
import { ProductBuy } from "@/components/product-buy";
import { PureCapProductHero } from "@/components/purecap-product-hero";
import { ProductVisual } from "@/components/product-visual";
import { ReviewPanel } from "@/components/review-panel";
import { getProduct, getReviews, listProducts } from "@/lib/catalog";

type Props = { params: Promise<{ slug: string }> };
export const revalidate = 300;

export async function generateStaticParams() {
  const { data } = await listProducts();
  return data.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) return {};
  return {
    title: product.seo?.title || product.title,
    description: product.seo?.description || product.shortDescription,
    alternates: { canonical: `/products/${slug}` },
    robots: product.isDemo ? { index: false } : undefined,
  };
}

export default async function ProductPage({ params }: Props) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const reviews = await getReviews(product);
  const related = product.relatedProducts.filter((item) => typeof item !== "string");
  const featuredProduct = product.isDemo && slug === "purecap-one" ? {
    ...product,
    gallery: [...product.gallery, { url: "/images/purecap-cap.webp", alt: "Close-up of the PureCap bottle cap and its status light" }],
  } : product;
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.title,
    description: product.shortDescription,
    image: product.gallery.map(({ url }) => new URL(url, base).href),
    brand: { "@type": "Brand", name: "PureCap" },
    offers: product.variants.map((variant) => ({
      "@type": "Offer", sku: variant.sku, priceCurrency: variant.currency, price: variant.pricePaise / 100,
      availability: `https://schema.org/${variant.availableQuantity > 0 ? "InStock" : "OutOfStock"}`,
      url: new URL(`/products/${slug}`, base).href,
    })),
  };
  return <div className="container page-section commerce-product">
    {!product.isDemo && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />}
    <nav aria-label="Breadcrumb" className="breadcrumbs">
      <Link href="/">Home</Link><ChevronRight size={14} aria-hidden="true" />
      <Link href="/shop">Shop</Link><ChevronRight size={14} aria-hidden="true" />
      <span aria-current="page">{product.title}</span>
    </nav>
    {["purecap-one", "purecap-pro", "purecap-mini", "purecap-go"].includes(slug) ? <PureCapProductHero product={featuredProduct} /> : <ProductBuy product={featuredProduct} />}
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
      <ul>{related.map((item) => <li key={item.id}>
        <Link href={`/products/${item.slug}`}>
          <ProductVisual src={item.gallery[0]?.url} color={item.variants?.[0]?.colorCode} backdrop={item.backdropColor} title={item.title} studioBottle={true} />
          <span>{item.title} <ArrowRight size={16} aria-hidden="true" /></span>
        </Link>
      </li>)}</ul>
    </section>}
  </div>;
}
