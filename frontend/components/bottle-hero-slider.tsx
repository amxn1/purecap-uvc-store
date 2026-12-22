"use client";

import Link from "next/link";
import { preload } from "react-dom";
import { ArrowLeft, ArrowRight, BatteryCharging, CircleDot, Droplet, Thermometer } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { money, type HomeContent, type Product } from "@/lib/catalog";
import { PureCapBottle3D } from "./purecap-bottle-3d";
import { editions, finishFruit, FloatingFruit, type Fruit } from "./studio-fruit";

function StudioPhoto({ fruit, scene }: { fruit: Fruit; scene: "pedestal" | "care" }) {
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setNear(true);
      observer.disconnect();
    }, { rootMargin: "100px" });
    if (host.current) observer.observe(host.current);
    return () => observer.disconnect();
  }, []);
  // Keep the previous photo visible until the selected finish has loaded.
  const [visible, setVisible] = useState<Fruit | null>(null);
  return (
    <div className="pc-photos" aria-hidden="true" ref={host}>
      {near && editions.filter(({ fruit: name }) => name === fruit || name === visible).map(({ fruit: name }) => (
        <img key={name} className="pc-photo" data-active={name === visible} alt=""
          src={`/images/${name}-${scene}.webp`} fetchPriority="low" decoding="async"
          onLoad={() => { if (name === fruit) setVisible(name); }} />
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
  preload("/images/avocado-bottle.webp", { as: "image", fetchPriority: "high" });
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
    <div className="pc-studio pc-home" style={{ "--pc-finish": color, "--pc-direction": direction } as CSSProperties}>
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
        <FloatingFruit fruit={fruit} previous={previous === null ? undefined : models[previous].fruit} />
        <nav className="model-tabs" aria-label="Bottle models" onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          const delta = event.key === "ArrowRight" ? 1 : -1;
          const next = (index + delta + models.length) % models.length;
          showModel(next, delta);
          event.currentTarget.querySelectorAll("button")[next]?.focus();
        }}>
          {models.map(({ name, slug, color: tone }, i) => (
            <button key={slug} type="button" aria-pressed={i === index} onClick={() => showModel(i)}>
              <i aria-hidden style={{ backgroundColor: tone }} />{name}
            </button>
          ))}
        </nav>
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
          <Link href={href}>Shop {model.name}{variant && <span>{money(variant.pricePaise, variant.currency)}</span>} <ArrowRight size={18} /></Link>
        </div>
      </section>

      <section className="pc-scene pc-intro">
        <StudioPhoto fruit={fruit} scene="pedestal" />
        <div className="pc-copy">
          <p>{cms?.hero?.title?.trim() || "Insulated stainless steel"}</p>
          <h2>PureCap<br />{model.name}</h2>
          <p className="pc-description">{cms?.hero?.description?.trim() || product?.shortDescription || model.copy}</p>
          <Link className="pc-pill" href={href}>Explore {model.name} <ArrowRight size={17} /></Link>
        </div>
      </section>

      <section className="pc-scene pc-details">
        <StudioPhoto fruit={fruit} scene="care" />
        <div className="pc-copy">
          <p>Inside {title}</p>
          <h2>Made for daily refills.</h2>
          <ul>
            {details.map(({ icon: Icon, label }) => (
              <li key={label}><Icon strokeWidth={1.35} aria-hidden />{label}</li>
            ))}
          </ul>
          <Link className="pc-pill" href="/how-it-works">How it works <ArrowRight size={17} /></Link>
        </div>
      </section>

      <section className="pc-scene pc-finishes">
        <p>{title} {variant && " · " + variant.capacityMl + " mL"}</p>
        <h2>{live ? "Choose your color" : "Preview the colors"}</h2>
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
        <Link className="pc-pill" href={href}>Shop {model.name} <ArrowRight size={17} /></Link>
      </section>
      {quote && <figure className="pc-quote"><blockquote>“{quote.quote}”</blockquote><figcaption>{quote.author}</figcaption></figure>}

    </div>
  );
}
