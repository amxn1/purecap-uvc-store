import { siteUrl } from "@/lib/api-base";
import { headers } from "next/headers";
import type { Metadata } from "next";
import Link from "next/link";
import { BottleHeroSlider } from "@/components/bottle-hero-slider";
import { getHomeContent, listProducts, money } from "@/lib/catalog";

const homeFaqs: [string, string][] = [
  [
    "What is PureCap and how does the UV-C cycle work?",
    "PureCap is an insulated steel bottle concept with a manual, closed-cap UV-C cycle for already potable plain drinking water. Performance and safety testing are pending.",
  ],
  [
    "How do I clean the bottle?",
    "Remove the silicone gasket for washing. Clean the bottle, gasket and cap regularly according to the care guide.",
  ],
  [
    "Which bottle sizes and prices are available in India?",
    "PureCap offers PureCap Mini (350 mL, ₹2,299), PureCap Go (500 mL, ₹2,699), PureCap One (500 mL, ₹2,999), and PureCap Pro (750 mL, ₹3,499) with Indian PIN-code delivery checks and Razorpay UPI/card checkout.",
  ],
  [
    "Can PureCap purify unsafe or turbid river water?",
    "No. Use already potable plain water and wash the body, cap and gasket regularly.",
  ],
];

export const metadata: Metadata = {
  title: "PureCap · Insulated UV-C Stainless Steel Water Bottle India",
  description: "Shop PureCap vacuum-insulated steel bottles (350 mL, 500 mL, 750 mL) from ₹2,299 with a closed-cap UV-C cycle, washable silicone gasket, and spare caps across India.",
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    title: "PureCap · Insulated UV-C Stainless Steel Water Bottle India",
    description: "One-touch closed-cap UV-C design inside double-wall stainless steel, built to wash and repair in India.",
    images: [{ url: "/images/purecap-hero.webp", width: 1200, height: 630, alt: "PureCap insulated UV-C stainless-steel bottle" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "PureCap · Insulated UV-C Water Bottle India",
    description: "Double-wall steel bottles from ₹2,299 with closed-cap UV-C design and modular spares.",
    images: ["/images/purecap-hero.webp"],
  },
};

export default async function Home() {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const [{ data }, homeContent] = await Promise.all([
    listProducts("sort=featured&limit=8", "homepage"),
    getHomeContent(),
  ]);

  const base = siteUrl();
  const itemListJsonLd = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: "PureCap UV-C Insulated Bottle Collection",
    url: base,
    itemListElement: data
      .filter((product) => !product.isDemo && product.variants[0])
      .map((product, index) => ({
        "@type": "ListItem",
        position: index + 1,
        item: {
          "@type": "Product",
          name: product.title,
          description: product.shortDescription,
          url: new URL(`/products/${product.slug}`, base).href,
          image: product.gallery[0]?.url ? new URL(product.gallery[0].url, base).href : undefined,
          brand: { "@type": "Brand", name: "PureCap" },
          offers: {
            "@type": "Offer",
            priceCurrency: product.variants[0].currency,
            price: product.variants[0].pricePaise / 100,
            availability: `https://schema.org/${product.variants[0].availableQuantity > 0 ? "InStock" : "OutOfStock"}`,
          },
        },
      })),
  };

  const faqJsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: homeFaqs.map(([question, answer]) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };

  return (
    <>
      <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd).replace(/</g, "\\u003c") }} />
      <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd).replace(/</g, "\\u003c") }} />

      <BottleHeroSlider initialProducts={data} homeContent={homeContent} />

      <section className="sr-only" aria-label="PureCap overview, bottle models, and answers">
        <h2>PureCap — Vacuum-Insulated UV-C Stainless Steel Water Bottle (India)</h2>
        <p>
          {homeContent?.hero?.description ||
            "An insulated steel bottle for already potable drinking water, with a removable gasket and a manual closed-cap UV-C cycle."}
        </p>

        <h2>PureCap Bottle Lineup</h2>
        <ul>
          {data.map((product) => {
            const v = product.variants[0];
            return (
              <li key={product.id}>
                <Link href={`/products/${product.slug}`}>{product.title}</Link>
                {v ? ` — ${v.capacityMl} mL (${v.color}), ${money(v.pricePaise, v.currency)}` : ""}: {product.shortDescription}
              </li>
            );
          })}
        </ul>

      </section>
      <section className="home-faq small-container page-section">
        <h2>Frequently Asked Questions</h2>
        <dl>
          {homeFaqs.map(([q, a]) => (
            <div key={q}>
              <dt>{q}</dt>
              <dd>{a}</dd>
            </div>
          ))}
        </dl>

      </section>
      <section className="sr-only">
        <nav aria-label="Primary pages">
          <Link href="/shop">Shop all PureCap bottles</Link>
          <Link href="/how-it-works">How the closed-cap UV-C cycle works</Link>
          <Link href="/care">Care and cleaning guide</Link>
          <Link href="/about">About PureCap</Link>
          <Link href="/contact">Contact support</Link>
          <Link href="/help">Help &amp; FAQ</Link>
          <Link href="/privacy">Privacy policy</Link>
        </nav>
      </section>
    </>
  );
}
