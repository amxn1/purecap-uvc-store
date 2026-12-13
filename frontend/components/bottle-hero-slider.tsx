"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, BatteryCharging, CircleDot, Droplet, Thermometer } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import type { HomeContent, Product } from "@/lib/catalog";
import { PureCapBottle3D } from "./purecap-bottle-3d";
import { InstallAppButton } from "./pwa-install";
import { useStore } from "./store-state";

const editions = [
  { name: "One", color: "#89977d", fruitFilter: "none", copy: "An insulated steel bottle for everyday refills, with a rechargeable UV-C cap." },
  { name: "Pro", color: "#567289", fruitFilter: "hue-rotate(54deg) saturate(.86)", copy: "A 750 mL steel bottle for longer days away from home." },
  { name: "Mini", color: "#dcb457", fruitFilter: "hue-rotate(-52deg) saturate(1.18) brightness(1.04)", copy: "A compact 350 mL bottle that fits in your everyday bag." },
  { name: "Go", color: "#ae737d", fruitFilter: "hue-rotate(108deg) saturate(.88)", copy: "A slim 500 mL bottle for the commute and the gym." },
];

// These finishes are visual concepts only. Purchase links use published catalogue variants.
const previews = [
  { color: "Avocado Green", colorCode: "#89977d" },
  { color: "Sandy Beige", colorCode: "#e6d8c4" },
  { color: "Forest Black", colorCode: "#373735" },
  { color: "Mint Breeze", colorCode: "#b7d0b2" },
];

const details = [
  { icon: Thermometer, label: "Vacuum-insulated steel" },
  { icon: CircleDot, label: "Closed-cap UV-C cycle" },
  { icon: BatteryCharging, label: "USB-C charging" },
  { icon: Droplet, label: "Removable silicone seal" },
];

function Stepper({ subject, step }: { subject: string; step: (delta: number) => void }) {
  return <>
    <button className="pc-arrow pc-prev" type="button" aria-label={"Previous " + subject} onClick={() => step(-1)}>
      <ArrowLeft aria-hidden strokeWidth={1.25} />
    </button>
    <button className="pc-arrow pc-next" type="button" aria-label={"Next " + subject} onClick={() => step(1)}>
      <ArrowRight aria-hidden strokeWidth={1.25} />
    </button>
  </>;
}

export function BottleHeroSlider({ initialProducts, homeContent }: { initialProducts: Product[]; homeContent: HomeContent }) {
  const { cart, customer } = useStore();
  const count = cart.reduce((total, item) => total + item.quantity, 0);
  const cms = homeContent.isDemo ? undefined : homeContent;
  const models = editions.map((edition) => {
    const slug = "purecap-" + edition.name.toLowerCase();
    return { ...edition, slug, product: initialProducts.find((item) => item.slug === slug) };
  });
  const [index, setIndex] = useState(() => Math.max(0, models.findIndex(({ slug }) => cms?.hero?.productSlug === slug)));
  const [previous, setPrevious] = useState<number | null>(null);
  const [direction, setDirection] = useState(1);
  const bottle = useRef<HTMLDivElement>(null);
  const [finish, setFinish] = useState<number | null>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const model = models[index];
  const product = model.product;
  const title = "PureCap " + model.name;
  const live = product && !product.isDemo && product.variants.length > 0;
  const colors = live ? product.variants.filter((variant, i, all) =>
    all.findIndex((v) => v.colorCode === variant.colorCode) === i
  ) : previews;
  const selected = finish !== null && colors[finish] ? finish : 0;
  const color = !live && finish === null ? model.color : colors[selected].colorCode;
  const variant = live ? product.variants.find((v) => v.colorCode === color) : undefined;
  const href = product ? "/products/" + model.slug + (variant ? "?variant=" + encodeURIComponent(variant.id) : "") : "/shop";
  const quote = cms?.testimonials?.find((item) => item.quote?.trim() && item.author?.trim());

  function showModel(next: number, delta = next - index) {
    const target = (next + models.length) % models.length;
    if (target === index) return;
    const sign = Math.sign(delta);
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setPrevious(index);
      setDirection(sign);
      // Keep the canvas mounted so cap position and drag orientation survive the switch.
      const object = bottle.current?.querySelector(".pc-object");
      object?.getAnimations().forEach((animation) => animation.cancel());
      object?.animate([
        { transform: "none" },
        { transform: `translateX(${-sign * 5}%) rotate(${-sign * 6}deg) scale(.91)`, offset: .34 },
        { transform: `translateX(${sign * 2}%) rotate(${sign * 2}deg) scale(1.015)`, offset: .76 },
        { transform: "none" },
      ], { duration: 780, easing: "cubic-bezier(.36,0,.24,1)" });
    } else {
      setPrevious(null);
    }
    setIndex(target);
    setFinish(null);
  }

  function stepColor(delta: number) {
    setFinish((selected + delta + colors.length) % colors.length);
  }

  return (
    <div className="pc-studio" style={{ "--pc-finish": color, "--pc-direction": direction, "--pc-fruit-filter": model.fruitFilter } as CSSProperties}>
      <header className="pc-header">
        <Link className="pc-logo" href="/shop" aria-label="PureCap shop">PureCap</Link>
        <nav aria-label="Bottle models" onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const next = (index + (event.key === "ArrowRight" ? 1 : -1) + models.length) % models.length;
          showModel(next, event.key === "ArrowRight" ? 1 : -1);
          event.currentTarget.querySelectorAll("button")[next]?.focus();
        }}>
          {models.map(({ name, slug }, i) => (
            <button key={slug} type="button" aria-pressed={i === index} onClick={() => showModel(i)}>
              <span>PureCap </span>{name}
            </button>
          ))}
        </nav>
        <div className="pc-actions">
          <Link href="/cart">Cart{count > 0 && " (" + count + ")"}</Link>
          <Link href={customer ? "/account" : "/signup"}>{customer ? "Account" : "Register"}</Link>
        </div>
      </header>

      <section className="pc-scene pc-hero" aria-label="Bottle preview"
        onTouchStart={(event) => {
          if ((event.target as HTMLElement).closest(".pc-model,button,a")) return;
          const point = event.touches[0];
          touch.current = { x: point.clientX, y: point.clientY };
        }}
        onTouchCancel={() => { touch.current = null; }}
        onTouchEnd={(event) => {
          if (!touch.current) return;
          const point = event.changedTouches[0];
          const dx = point.clientX - touch.current.x;
          const dy = point.clientY - touch.current.y;
          touch.current = null;
          if (Math.abs(dx) > Math.max(55, Math.abs(dy) * 1.5)) showModel(index + (dx > 0 ? -1 : 1));
        }}>
        <picture>
          <source media="(max-aspect-ratio: 4/5)" srcSet="/images/avocado-mobile.webp" />
          <img className="pc-photo" src="/images/avocado-orchard.webp" alt="" fetchPriority="high" />
        </picture>
        <h1 aria-live="polite" aria-atomic="true">
          {previous !== null && <span className="pc-leaving" aria-hidden key={"old-" + previous}
            onAnimationEnd={() => setPrevious(null)}>PureCap {models[previous].name}</span>}
          <span key={title} className={previous === null ? undefined : "pc-entering"}>{title}</span>
        </h1>
        <div className="pc-model" ref={bottle}>
          <PureCapBottle3D color={color} />
        </div>
        <div className="pc-controls">
          <Stepper subject="model" step={(delta) => showModel(index + delta)} />
          <Link href={href}>Shop Now</Link>
        </div>
      </section>

      <section className="pc-scene pc-intro">
        <img className="pc-photo" src="/images/avocado-pedestal.webp" alt="" loading="lazy" />
        <div className="pc-copy">
          <p>{cms?.hero?.title?.trim() || "Stay Fresh. Stay Pure."}</p>
          <h2>PureCap<br />{model.name}</h2>
          <p className="pc-description">{cms?.hero?.description?.trim() || product?.shortDescription || model.copy}</p>
          <Link className="pc-pill" href={href}>Shop Now</Link>
        </div>
      </section>

      <section className="pc-scene pc-details">
        <img className="pc-photo" src="/images/avocado-care.webp" alt="" loading="lazy" />
        <div className="pc-copy">
          <p>Made for daily refills.</p>
          <h2>{title}</h2>
          <ul>
            {details.map(({ icon: Icon, label }) => (
              <li key={label}><Icon strokeWidth={1.35} aria-hidden />{label}</li>
            ))}
          </ul>
          <Link className="pc-pill" href={href}>Shop Now</Link>
        </div>
      </section>

      <section className="pc-scene pc-finishes">
        <p>{live ? "Choose Your Color" : "Preview Your Color"}</p>
        <h2>{title}</h2>
        <div className="pc-picker">
          {colors.length > 1 && <Stepper subject="color" step={stepColor} />}
          <div className="pc-options" role="group" aria-label="Bottle colors">
            {colors.map((option, i) => (
              <button type="button" key={option.colorCode}
                aria-pressed={option.colorCode === color}
                onClick={() => setFinish(i)}>
                <span className="pc-sample" style={{ "--finish": option.colorCode } as CSSProperties} />
                {option.color}
              </button>
            ))}
          </div>
        </div>
        <Link className="pc-pill" href={href}>Shop Now</Link>
      </section>
      {quote && <figure className="pc-quote"><blockquote>“{quote.quote}”</blockquote><figcaption>{quote.author}</figcaption></figure>}
      <footer className="pc-footer">
        <Link href="/shop">Shop all</Link>
        <Link href="/how-it-works">How it works</Link>
        <Link href="/care">Care</Link>
        <Link href="/help">Help</Link>
        <InstallAppButton className="pc-install" />
      </footer>
    </div>
  );
}
