import Link from "next/link";
import { ArrowRight, ArrowUpRight, Brush, Droplet, Power, Snowflake, Usb } from "lucide-react";
import { ProductVisual } from "@/components/product-visual";
import { listProducts, money } from "@/lib/catalog";
import { api } from "@/lib/api";

export const revalidate = 300;

const features = [
  { icon: Power, name: "One-touch UV-C", detail: "Start a cycle once the cap is closed." },
  { icon: Snowflake, name: "Vacuum insulated", detail: "Double-wall stainless steel." },
  { icon: Usb, name: "USB-C rechargeable", detail: "A replaceable cap with a removable seal." },
];

const cycleSteps = [
  { icon: Droplet, title: "Fill with drinking water", text: "Use cool or room-temperature plain water from a source you know is safe to drink." },
  { icon: Power, title: "Close the cap and press", text: "The cap runs a manual UV-C cycle and signals when the cycle is complete." },
  { icon: Brush, title: "Wash regularly", text: "Clean the bottle and gasket as directed, then let them air dry." },
];

export default async function Home() {
  const [{ data }, home] = await Promise.all([
    listProducts("sort=featured&limit=3"),
    api<{ testimonials?: { quote: string; author: string }[] }>("/content/home", { next: { revalidate: 300 } }).catch(() => null),
  ]);
  const featured = data.find((product) => product.featured);
  const testimonials = home?.data?.testimonials ?? [];
  const variant = featured?.variants[0];
  const href = featured ? `/products/${featured.slug}` : "/shop";
  return <div className="store-home">
    <section className="container store-hero-shell">
      <div className="store-hero">
        <div className="store-hero-copy">
          {featured && <p className="store-product-label">{featured.title}{variant ? ` · ${variant.capacityMl} mL` : ""}</p>}
          <h1>The everyday<br className="store-title-break" /> <em>UV-C bottle.</em></h1>
          <p className="store-lead">Insulated stainless steel with a rechargeable cap and a one-touch cycle.</p>
          <div className="button-row store-hero-actions">
            <Link href={href} className="button">{featured ? `Explore ${featured.title}` : "Shop the collection"} <ArrowRight size={18} /></Link>
            <Link href="#cycle" className="text-link">How it works <ArrowUpRight size={15} /></Link>
          </div>
          <p className="store-use-note"><Droplet size={16} /> For already potable, plain drinking water.</p>
        </div>
        <ProductVisual src={featured?.gallery[0]?.url} alt={featured?.gallery[0]?.alt} className="store-hero-visual" priority />
      </div>
      <dl className="store-feature-strip">
        {features.map(({ icon: Icon, name, detail }) => <div key={name}>
          <span className="store-feature-icon"><Icon size={22} strokeWidth={1.6} aria-hidden="true" /></span>
          <div><dt>{name}</dt><dd>{detail}</dd></div>
        </div>)}
      </dl>
    </section>

    <section className="container store-cycle" id="cycle">
      <div className="store-cycle-image">
        <ProductVisual
          src="/images/purecap-cap.webp"
          alt="Close-up of the PureCap concept bottle with its cap closed, showing the flush button and indicator"
          className="store-cap-visual"
        />
      </div>
      <div className="store-cycle-copy">
        <h2>How the cycle works</h2>
        <ol className="store-cycle-steps">
          {cycleSteps.map(({ icon: Icon, title, text }) => <li key={title}>
            <span className="store-feature-icon"><Icon size={20} strokeWidth={1.65} aria-hidden="true" /></span>
            <div><h3>{title}</h3><p>{text}</p></div>
          </li>)}
        </ol>
        <Link href="/care" className="text-link">Read the care guide <ArrowUpRight size={16} /></Link>
      </div>
    </section>

    {featured && <section className="container store-featured">
      <div className="store-featured-info">
        <h2>{featured.title}</h2>
        <p>{featured.shortDescription}</p>
      </div>
      {variant && <span className="store-featured-price">
        <span>{variant.capacityMl} mL · {variant.color}</span>
        <strong>{money(variant.pricePaise, variant.currency)}</strong>
      </span>}
      <Link href={href} className="button">View bottle <ArrowRight size={17} /></Link>
    </section>}

    {testimonials.length > 0 && <section className="container store-testimonials">
      <h2>Customer testimonials</h2>
      <div>{testimonials.map(({ quote, author }, index) => <figure className="panel" key={index}>
        <blockquote>{quote}</blockquote><figcaption>{author}</figcaption>
      </figure>)}</div>
    </section>}
  </div>;
}
