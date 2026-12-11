import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Subscribe } from "@/components/subscribe";

type Article = {
  title: string;
  description: string;
  sections: [string, string][];
};

const articles: Record<string, Article> = {
  about: {
    title: "About PureCap",
    description: "An India-first hydration brand pairing double-wall stainless steel with a serviceable, closed-cap UV-C lid.",
    sections: [
      [
        "Built for everyday Indian refills",
        "Even when you fill a reusable bottle from clean office dispensers or home RO water, damp caps and silicone seals develop stale odor and biofilm within days. PureCap was engineered in Bengaluru to keep already potable water fresh at every refill without requiring an app, fragile screen, or ₹18,000 import price tag.",
      ],
      [
        "Closed-cap UV-C safety engineering",
        "PureCap uses a recessed 265–275 nm UV-C emitter inside the screw cap paired with an optical closure interlock. A manual one-touch cycle only engages once the cap is completely seated onto the insulated stainless-steel body, eliminating accidental exposure during daily commuting, desk work, and gym use.",
      ],
      [
        "Designed to wash and repair",
        "Electronic water bottles often become e-waste the moment a seal wears down or a cap fails. Every PureCap bottle uses a removable food-grade silicone gasket you can pop out for thorough hand-washing, plus modular replacement caps and gaskets sold as individual service spares.",
      ],
    ],
  },
  contact: {
    title: "Contact PureCap",
    description: "Reach PureCap support for order tracking, warranty service, spare parts, or bulk inquiries in India.",
    sections: [
      [
        "Customer support & warranty help",
        "For help with an order, Razorpay payment inquiry, PIN-code delivery estimate, or replacement cap and gasket compatibility, email support@purecap.store with your order reference (for example, PC-261206-XXXXXX). Our support desk operates Monday through Saturday, 10:00 AM to 6:30 PM IST from Bengaluru, Karnataka, India.",
      ],
      [
        "Instant self-service order tracking",
        "Every completed order receives a confirmation email with a live tracking link. You can also request a fresh guest tracking link anytime from our tracking portal using your order reference and checkout email, or sign in to view full order and shipment status inside your customer account.",
      ],
      [
        "Studio & business inquiries",
        "PureCap Studio develops direct-to-consumer insulated hydration hardware for daily commuters, teams, and corporate gifting across India. Reach out to support@purecap.store for bulk workspace hydration orders, media kits, or hardware safety documentation.",
      ],
    ],
  },
  "how-it-works": {
    title: "How the PureCap UV-C cycle works",
    description: "A manual three-step closed-cap UV-C hygiene cycle for water you already trust.",
    sections: [
      ["Fill", "Use cool or room-temperature plain drinking water from an already potable source such as home RO or filtered office water."],
      ["Close and start", "Thread and seat the UV-C cap completely onto the stainless-steel body, then press once to start the manual 265–275 nm cycle protected by an optical closure interlock."],
      ["Carry and wash", "Keep water cold for 12+ hours on the move, pop out the removable food-grade silicone gasket to wash regularly, and dry the USB-C port completely before recharging."],
    ],
  },
  care: {
    title: "Care and cleaning",
    description: "Keep the insulated steel body, removable gasket, and rechargeable UV-C cap clean and safe.",
    sections: [
      ["Steel body and gasket", "Hand-wash the vacuum-insulated stainless-steel body and pop-out food-grade silicone gasket regularly with mild soap and warm water, then allow both to air dry."],
      ["Rechargeable UV-C cap", "Wipe the UV-C cap exterior cleanly with a damp cloth, keep the quartz lens free of residue, and dry the USB-C charging port completely before plugging in a cable."],
      ["Replacement parts", "Always check your bottle capacity and SKU before ordering a replacement UV-C cap or silicone gasket so seals fit securely."],
    ],
  },
  help: {
    title: "Help & frequently asked questions",
    description: "Answers on potable water use, optical UV-C safety, India shipping, warranty, and order tracking.",
    sections: [
      ["Where can I use the PureCap bottle?", "PureCap is designed for already potable plain drinking water—such as home RO, office dispensers, gym filters, and bottled water—at work, commutes, and travel. Continue regular washing."],
      ["Is the UV-C light safe around eyes and skin?", "Yes. PureCap uses a manual closed-cap design with a physical and optical closure interlock, so the 265–275 nm UV-C cycle will not run unless the cap is sealed completely onto the steel bottle."],
      ["How do I track a shipment or order?", "Open the order tracking page at /track and enter your order reference and checkout email to receive a secure tracking link, or sign in to /account to view live carrier tracking."],
      ["Are replacement caps and gaskets available?", "Yes. Unlike sealed smart bottles, PureCap uses a hand-removable silicone gasket and supports affordable modular spare caps and replacement gaskets to keep your bottle in service for years."],
    ],
  },
  "shipping-returns": {
    title: "Shipping and returns",
    description: "PIN-code delivery verification, India shipping rates, and return support for PureCap orders.",
    sections: [
      ["India PIN-code delivery", "Enter your six-digit Indian delivery PIN code at checkout to verify serviceability and view live order totals before paying securely via Razorpay (UPI, cards, and netbanking)."],
      ["Returns, warranty & spares", "Keep your PureCap order reference (PC-...) when requesting warranty service, replacement seals, or return assistance through support@purecap.store."],
    ],
  },
  privacy: {
    title: "Privacy",
    description: "How PureCap handles guest carts, authenticated accounts, Razorpay checkout data, and product updates.",
    sections: [
      ["Cart, orders, and accounts", "Guest shopping carts stay locally in your browser until checkout. Authenticated accounts store only your profile, saved shipping addresses, wishlist, and order history on encrypted connections with HttpOnly refresh cookies."],
      ["Payments & product updates", "Payments are processed securely via Razorpay; PureCap never stores raw card or UPI PIN credentials. Marketing updates are strictly opt-in, and you can withdraw consent anytime via email preferences."],
    ],
  },
  unsubscribe: {
    title: "Email preferences",
    description: "Withdraw your consent to receive PureCap product updates and launch announcements.",
    sections: [],
  },
};

export function generateStaticParams() {
  return Object.keys(articles).map((info) => ({ info }));
}

export async function generateMetadata({ params }: { params: Promise<{ info: string }> }): Promise<Metadata> {
  const { info } = await params;
  const article = articles[info];
  if (!article) return {};
  return {
    title: article.title,
    description: article.description,
    alternates: { canonical: `/${info}` },
    openGraph: {
      title: `${article.title} · PureCap`,
      description: article.description,
      type: "article",
      url: `/${info}`,
      images: [{ url: "/images/purecap-hero.webp", width: 1200, height: 630, alt: "PureCap UV-C insulated stainless-steel bottle" }],
    },
    twitter: {
      card: "summary_large_image",
      title: `${article.title} · PureCap`,
      description: article.description,
      images: ["/images/purecap-hero.webp"],
    },
  };
}

export default async function InfoPage({ params }: { params: Promise<{ info: string }> }) {
  const { info } = await params;
  const article = articles[info];
  if (!article) notFound();

  const base = process.env.NEXT_PUBLIC_SITE_URL ?? "https://purecap.cv";
  const breadcrumbJsonLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: base },
      { "@type": "ListItem", position: 2, name: article.title, item: new URL(`/${info}`, base).href },
    ],
  };

  const extraJsonLd = info === "help"
    ? {
        "@context": "https://schema.org",
        "@type": "FAQPage",
        mainEntity: article.sections.map(([question, answer]) => ({
          "@type": "Question",
          name: question,
          acceptedAnswer: { "@type": "Answer", text: answer },
        })),
      }
    : info === "how-it-works"
      ? {
          "@context": "https://schema.org",
          "@type": "HowTo",
          name: article.title,
          description: article.description,
          step: article.sections.map(([name, text], idx) => ({
            "@type": "HowToStep",
            position: idx + 1,
            name,
            text,
          })),
        }
      : null;

  return <section className="container page-section articles">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }} />
    {extraJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(extraJsonLd).replace(/</g, "\\u003c") }} />}
    <div className="page-intro"><h1>{article.title}</h1><p>{article.description}</p></div>
    {info === "unsubscribe" ? <div className="panel"><Subscribe unsubscribe /></div> : <div className="support-cards">{article.sections.map(([heading, body]) => <article className="panel" key={heading}><h2>{heading}</h2><p>{body}</p></article>)}</div>}
    <div className="button-row"><Link className="button secondary" href={info === "help" ? "/track" : "/help"}>{info === "help" ? "Track an order" : "Get help"} <ArrowRight size={16} /></Link><Link className="text-link" href="/shop">Browse bottles</Link></div>
  </section>;
}
