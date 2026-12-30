import { siteUrl } from "@/lib/api-base";
import { headers } from "next/headers";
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
        "PureCap is a bottle concept for everyday refills with already potable plain water. The design pairs an insulated steel body with a removable gasket that you can wash separately.",
      ],
      [
        "Closed-cap UV-C safety engineering",
        "The proposed cycle is intended for use only with the cap fully closed. Testing of the finished cap and its shutoff system is still required.",
      ],
      [
        "Designed to wash and repair",
        "The design includes a removable silicone gasket and a replaceable cap. Contact support for compatible parts and availability.",
      ],
    ],
  },
  contact: {
    title: "Contact PureCap",
    description: "Reach PureCap support for order tracking, warranty service, spare parts, or bulk inquiries in India.",
    sections: [
      [
        "Customer support & warranty help",
        "For help with an order, Razorpay payment inquiry, PIN-code delivery estimate, or replacement cap and gasket compatibility, email support@purecap.cv with your order reference (for example, PC-261206-XXXXXX). Our support desk operates Monday through Saturday, 10:00 AM to 6:30 PM IST from Bengaluru, Karnataka, India.",
      ],
      [
        "Instant self-service order tracking",
        "Every completed order receives a confirmation email with a live tracking link. You can also request a fresh guest tracking link anytime from our tracking portal using your order reference and checkout email, or sign in to view full order and shipment status inside your customer account.",
      ],
      [
        "Studio & business inquiries",
        "PureCap Studio develops direct-to-consumer insulated hydration hardware for daily commuters, teams, and corporate gifting across India. Reach out to support@purecap.cv for bulk workspace hydration orders, media kits, or hardware safety documentation.",
      ],
    ],
  },
  "how-it-works": {
    title: "How the PureCap UV-C cycle works",
    description: "A manual three-step closed-cap UV-C cycle for water you already trust.",
    sections: [
      ["Fill", "Use cool or room-temperature plain drinking water from an already potable source such as home RO or filtered office water."],
      ["Close and start", "The design calls for a manual cycle with the cap fully seated. Follow the instructions for your specific model."],
      ["Carry and wash", "Remove the silicone gasket for regular washing. Dry the USB-C port completely before recharging."],
    ],
  },
  care: {
    title: "Care and cleaning",
    description: "Keep the insulated steel body, removable gasket, and rechargeable UV-C cap clean and safe.",
    sections: [
      ["Steel body and gasket", "Hand-wash the vacuum-insulated stainless-steel body and pop-out silicone gasket regularly with mild soap and warm water, then allow both to air dry."],
      ["Rechargeable UV-C cap", "Wipe the UV-C cap exterior cleanly with a damp cloth, keep the quartz lens free of residue, and dry the USB-C charging port completely before plugging in a cable."],
      ["Replacement parts", "Always check your bottle capacity and SKU before ordering a replacement UV-C cap or silicone gasket so seals fit securely."],
    ],
  },
  help: {
    title: "Help & frequently asked questions",
    description: "Answers on potable water use, closed-cap use, India shipping, warranty, and order tracking.",
    sections: [
      ["Where can I use the PureCap bottle?", "PureCap is designed for already potable plain drinking water—such as home RO, office dispensers, gym filters, and bottled water—at work, commutes, and travel. Continue regular washing."],
      ["Is the UV-C light safe around eyes and skin?", "Keep the cap closed throughout the cycle. Safety testing of the finished design is pending. Never operate an open or damaged cap."],
      ["How do I track a shipment or order?", "Open the order tracking page at /track and enter your order reference and checkout email to receive a secure tracking link, or sign in to /account to view live carrier tracking."],
      ["Are replacement caps and gaskets available?", "Contact support with your model and capacity to check compatible replacement parts and availability."],
    ],
  },
  "shipping-returns": {
    title: "Shipping and returns",
    description: "PIN-code delivery verification, India shipping rates, and return support for PureCap orders.",
    sections: [
      ["Test checkout", "Enter a six-digit Indian PIN code to preview delivery availability and pricing. Razorpay runs in test mode. Test orders incur no charges and do not ship."],
      ["Returns and support", "Test orders require no return or refund. For questions about bottles, replacement seals or warranty coverage, email support@purecap.cv."],
    ],
  },
  privacy: {
    title: "Privacy",
    description: "How PureCap handles guest carts, authenticated accounts, Razorpay checkout data, and product updates.",
    sections: [
      ["Optional analytics", "If you agree, we count page views, visits and browser errors by page type. Where enabled, Google Analytics uses cookies to measure browsing, verified sign-ups and purchases. Change your choice above at any time. Declining has no effect on shopping."],
      ["Store reports and feedback", "We use account verification dates and order records to measure registrations and purchases. We count server errors separately. Your feedback is private to authorised staff and is kept for up to 180 days. Please leave out payment and contact details."],
      ["Cart, orders, and accounts", "Guest shopping carts stay locally in your browser until checkout. Authenticated accounts store only your profile, saved shipping addresses, wishlist, and order history on encrypted connections with HttpOnly refresh cookies."],
      ["Payments & product updates", "Checkout uses Razorpay test mode. Use only simulated payment details. Marketing updates are strictly opt-in, and you can withdraw consent anytime via email preferences."],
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
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const { info } = await params;
  const article = articles[info];
  if (!article) notFound();

  const supportEmail = "support@purecap.cv";
  const base = siteUrl();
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
    <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd).replace(/</g, "\\u003c") }} />
    {extraJsonLd && <script nonce={nonce} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(extraJsonLd).replace(/</g, "\\u003c") }} />}
    <div className="page-intro"><h1>{article.title}</h1><p>{article.description}</p></div>
    {info === "unsubscribe" ? <div className="panel"><Subscribe unsubscribe /></div> : <div className="support-cards">{article.sections.map(([heading, body]) => <article className="panel" key={heading}><h2>{heading}</h2><p>{body.split(supportEmail).reduce<React.ReactNode[]>((parts, text, index) => {
      if (index > 0) parts.push(<a key={index} href={`mailto:${supportEmail}`}>{supportEmail}</a>);
      parts.push(text);
      return parts;
    }, [])}</p></article>)}</div>}
    <div className="button-row"><Link className="button secondary" href={info === "help" ? "/track" : "/help"}>{info === "help" ? "Track an order" : "Get help"} <ArrowRight size={16} /></Link><Link className="text-link" href="/shop">Browse bottles</Link></div>
  </section>;
}
