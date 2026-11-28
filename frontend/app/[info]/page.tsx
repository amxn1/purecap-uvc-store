import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { Subscribe } from "@/components/subscribe";

const articles: Record<string, { title: string; description: string; sections: [string, string][] }> = {
  "how-it-works": {
    title: "How the cycle works",
    description: "A manual closed-cap cycle for water you already trust.",
    sections: [
      ["Fill", "Use cool or room-temperature plain drinking water from an already potable source."],
      ["Close and start", "Seat the cap fully, then start the manual cycle. A completed cycle is an operating status. Choose your water source independently."],
      ["Carry and wash", "Keep the bottle with you and wash the body, cap and gasket regularly. Dry the charging port before connecting a cable."],
    ],
  },
  care: {
    title: "Care and cleaning",
    description: "Keep the steel body, gasket and rechargeable cap in working order.",
    sections: [
      ["Steel body and gasket", "Follow the packaged care instructions. Hand wash and allow the body and removable gasket to air dry."],
      ["Rechargeable cap", "Wipe the cap as directed and dry the charging port before charging. Stop using a cap that is visibly damaged or fails to close securely."],
      ["Replacement parts", "Check the model and SKU before choosing a replacement cap or gasket. Compatible parts will appear in the collection as they become available."],
    ],
  },
  help: {
    title: "Care and support",
    description: "Find product care, delivery and order tracking information.",
    sections: [
      ["Where can I use the bottle?", "Use already potable plain water. Continue regular washing. The concept is intended for everyday refills at home, the office or the gym."],
      ["How do I track a shipment?", "Open the tracking page and request a link using the email and reference from your order."],
      ["How do I request support?", "Support contact and warranty terms will be available when the store opens for orders."],
    ],
  },
  "shipping-returns": {
    title: "Shipping and returns",
    description: "Preview information for the India storefront.",
    sections: [
      ["Delivery", "Enter your six-digit delivery PIN code at checkout to request a quote. Delivery estimates apply once the store is accepting orders."],
      ["Returns and warranty", "Published terms and instructions for requesting service will be available before purchase. Keep the order reference with the bottle."],
    ],
  },
  privacy: {
    title: "Privacy",
    description: "What the store preview uses and stores.",
    sections: [
      ["Cart and account", "The guest cart is stored in your browser. Account and order details are associated with an authenticated session after the store service is connected."],
      ["Product updates", "Product updates require opt-in. Use the unsubscribe link in a newsletter to withdraw consent."],
    ],
  },
  unsubscribe: {
    title: "Email preferences",
    description: "Withdraw your consent to receive product updates.",
    sections: [],
  },
};

export function generateStaticParams() { return Object.keys(articles).map((info) => ({ info })); }
export async function generateMetadata({ params }: { params: Promise<{ info: string }> }) {
  const { info } = await params;
  return { title: articles[info]?.title };
}

export default async function InfoPage({ params }: { params: Promise<{ info: string }> }) {
  const { info } = await params;
  const article = articles[info];
  if (!article) notFound();
  return <section className="container page-section articles">
    <div className="page-intro"><h1>{article.title}</h1><p>{article.description}</p></div>
    {info === "unsubscribe" ? <div className="panel"><Subscribe unsubscribe /></div> : <div className="support-cards">{article.sections.map(([heading, body]) => <article className="panel" key={heading}><h2>{heading}</h2><p>{body}</p></article>)}</div>}
    <div className="button-row"><Link className="button secondary" href={info === "help" ? "/track" : "/help"}>{info === "help" ? "Track an order" : "Get help"} <ArrowRight size={16} /></Link><Link className="text-link" href="/shop">Browse bottles</Link></div>
  </section>;
}
