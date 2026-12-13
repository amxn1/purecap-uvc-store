"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, BatteryCharging, CircleDot, Droplet, Thermometer } from "lucide-react";
import { useRef, useState, type CSSProperties } from "react";
import type { HomeContent, Product } from "@/lib/catalog";
import { PureCapBottle3D } from "./purecap-bottle-3d";
import { InstallAppButton } from "./pwa-install";
import { useStore } from "./store-state";

const editions = [
  { name: "One", color: "#89977d", fruit: "avocado", copy: "An insulated steel bottle for everyday refills, with a rechargeable UV-C cap." },
  { name: "Pro", color: "#567289", fruit: "blueberry", copy: "A 750 mL steel bottle for longer days away from home." },
  { name: "Mini", color: "#dcb457", fruit: "lemon", copy: "A compact 350 mL bottle that fits in your everyday bag." },
  { name: "Go", color: "#ae737d", fruit: "strawberry", copy: "A slim 500 mL bottle for the commute and the gym." },
] as const;

type Fruit = typeof editions[number]["fruit"];

function finishFruit(name: string, fallback: Fruit): Fruit {
  if (/blue|slate/i.test(name)) return "blueberry";
  if (/yellow|gold/i.test(name)) return "lemon";
  if (/rose|pink|red/i.test(name)) return "strawberry";
  if (/green|mint/i.test(name)) return "avocado";
  return fallback;
}

// The four corners share a single source photo per finish and viewport.
function FloatingFruit({ fruit }: { fruit: Fruit }) {
  return (
    <div className="pc-photos" aria-hidden="true">
      {editions.map(({ fruit: name }) => (
        <div className="pc-orchard" key={name} data-fruit={name} data-active={name === fruit} style={{
          "--orchard": `url(/images/${name}-orchard.webp)`,
          "--orchard-mobile": `url(/images/${name}-mobile.webp)`,
        } as CSSProperties}>
          <span className="pc-fruit pc-upper-left" />
          <span className="pc-fruit pc-upper-right" />
          <span className="pc-fruit pc-lower-left" />
          <span className="pc-fruit pc-lower-right" />
        </div>
      ))}
    </div>
  );
}

function StudioPhoto({ fruit, scene }: { fruit: Fruit; scene: "pedestal" | "care" }) {
  return (
    <div className="pc-photos" aria-hidden="true">
      {editions.map(({ fruit: name }) => (
        <img key={name} className="pc-photo" data-active={name === fruit} alt=""
          src={`/images/${name}-${scene}.webp`} loading="lazy" />
      ))}
    </div>
  );
}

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
  const fruit = !live && finish === null ? model.fruit : finishFruit(colors[selected].color, model.fruit);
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
      const currentPose = object ? getComputedStyle(object).transform : "none";
      object?.getAnimations().forEach((animation) => animation.cancel());
      object?.animate([
        { transform: currentPose },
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
    <div className="pc-studio" style={{ "--pc-finish": color, "--pc-direction": direction } as CSSProperties}>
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
        <FloatingFruit fruit={fruit} />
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
        <StudioPhoto fruit={fruit} scene="pedestal" />
        <div className="pc-copy">
          <p>{cms?.hero?.title?.trim() || "Stay Fresh. Stay Pure."}</p>
          <h2>PureCap<br />{model.name}</h2>
          <p className="pc-description">{cms?.hero?.description?.trim() || product?.shortDescription || model.copy}</p>
          <Link className="pc-pill" href={href}>Shop Now</Link>
        </div>
      </section>

      <section className="pc-scene pc-details">
        <StudioPhoto fruit={fruit} scene="care" />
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
        {editions.map(({ fruit: name }) => (
          <div key={name} className="pc-corners" data-active={name === fruit} aria-hidden="true"
            style={{ "--corner-image": `url(/images/${name}-orchard.webp)` } as CSSProperties} />
        ))}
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
