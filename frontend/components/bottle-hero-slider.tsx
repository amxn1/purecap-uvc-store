"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { HomeContent, Product } from "@/lib/catalog";
import { PureCapBottle3D } from "./purecap-bottle-3d";
import { InstallAppButton } from "./pwa-install";
import { useStore } from "./store-state";

type PieceKind = "cap" | "droplet";

type FloatingPiece = {
  kind: PieceKind;
  x: number;
  y: number;
  w: number;
  h: number;
  rot: number;
  mirror: boolean;
  layer: "fruit" | "corner";
  dur: string;
  delay: string;
};

type BottleSlide = {
  id: string;
  slug: string;
  name: string;
  backdrop: string;
  bottleColor: string;
  bottleFilter: string;
  bottleBox: { x: number; y: number; w: number; h: number };
  href: string;
  pieces: FloatingPiece[];
};

const SLIDES: BottleSlide[] = [
  {
    id: "one",
    slug: "purecap-one",
    name: "PureCap One",
    backdrop: "#9BB89F",
    bottleColor: "#2d4c37",
    bottleFilter: "none",
    bottleBox: { x: 420, y: 110, w: 600, h: 590 },
    href: "/products/purecap-one",
    pieces: [
      { kind: "droplet", x: 383, y: 178, w: 104, h: 104, rot: 0, mirror: false, layer: "fruit", dur: "4.1s", delay: "-1.2s" },
      { kind: "cap", x: 960, y: 232, w: 118, h: 118, rot: 0, mirror: false, layer: "fruit", dur: "4.6s", delay: "-2.7s" },
      { kind: "droplet", x: 295, y: 478, w: 129, h: 129, rot: -8, mirror: false, layer: "fruit", dur: "3.7s", delay: "-0.8s" },
      { kind: "droplet", x: 1247, y: 455, w: 123, h: 123, rot: 15, mirror: false, layer: "fruit", dur: "4.4s", delay: "-3.1s" },
      { kind: "cap", x: 968, y: 590, w: 110, h: 110, rot: 30, mirror: false, layer: "fruit", dur: "3.9s", delay: "-1.9s" },
      { kind: "cap", x: -15, y: 590, w: 255, h: 255, rot: 0, mirror: false, layer: "corner", dur: "4.8s", delay: "-2.2s" },
      { kind: "droplet", x: 1282, y: 40, w: 200, h: 200, rot: 0, mirror: false, layer: "corner", dur: "4.3s", delay: "-0.5s" },
    ],
  },
  {
    id: "pro",
    slug: "purecap-pro",
    name: "PureCap Pro",
    backdrop: "#9EB4C7",
    bottleColor: "#39566e",
    bottleFilter: "hue-rotate(95deg) saturate(0.82) brightness(1.03)",
    bottleBox: { x: 420, y: 110, w: 600, h: 590 },
    href: "/shop",
    pieces: [
      { kind: "cap", x: 376, y: 170, w: 132, h: 132, rot: -15, mirror: true, layer: "fruit", dur: "3.8s", delay: "-1.4s" },
      { kind: "droplet", x: 960, y: 228, w: 138, h: 138, rot: 0, mirror: false, layer: "fruit", dur: "4.5s", delay: "-2.9s" },
      { kind: "droplet", x: 303, y: 460, w: 145, h: 145, rot: 0, mirror: false, layer: "fruit", dur: "4.2s", delay: "-0.6s" },
      { kind: "cap", x: 1187, y: 462, w: 132, h: 132, rot: -25, mirror: false, layer: "fruit", dur: "3.5s", delay: "-3.4s" },
      { kind: "droplet", x: 946, y: 606, w: 130, h: 130, rot: 10, mirror: true, layer: "fruit", dur: "4.7s", delay: "-1.7s" },
      { kind: "droplet", x: -10, y: 575, w: 260, h: 260, rot: 0, mirror: false, layer: "corner", dur: "4.9s", delay: "-2.5s" },
      { kind: "cap", x: 1285, y: 30, w: 200, h: 200, rot: 0, mirror: false, layer: "corner", dur: "4.0s", delay: "-1.1s" },
    ],
  },
  {
    id: "mini",
    slug: "purecap-mini",
    name: "PureCap Mini",
    backdrop: "#E8D494",
    bottleColor: "#e2b22c",
    bottleFilter: "hue-rotate(-75deg) saturate(1.9) brightness(1.35)",
    bottleBox: { x: 420, y: 110, w: 600, h: 590 },
    href: "/shop",
    pieces: [
      { kind: "droplet", x: 387, y: 147, w: 123, h: 123, rot: 0, mirror: false, layer: "fruit", dur: "4.3s", delay: "-2.1s" },
      { kind: "cap", x: 970, y: 223, w: 130, h: 130, rot: -10, mirror: true, layer: "fruit", dur: "3.6s", delay: "-0.9s" },
      { kind: "cap", x: 298, y: 483, w: 126, h: 126, rot: 15, mirror: false, layer: "fruit", dur: "4.8s", delay: "-3.2s" },
      { kind: "droplet", x: 1245, y: 462, w: 140, h: 140, rot: 20, mirror: false, layer: "fruit", dur: "4.0s", delay: "-1.5s" },
      { kind: "droplet", x: 950, y: 582, w: 124, h: 124, rot: -12, mirror: false, layer: "fruit", dur: "3.4s", delay: "-2.8s" },
      { kind: "cap", x: 0, y: 585, w: 235, h: 235, rot: 0, mirror: false, layer: "corner", dur: "4.5s", delay: "-0.7s" },
      { kind: "droplet", x: 1280, y: 30, w: 190, h: 190, rot: 0, mirror: false, layer: "corner", dur: "4.2s", delay: "-3.6s" },
    ],
  },
  {
    id: "go",
    slug: "purecap-go",
    name: "PureCap Go",
    backdrop: "#E3A9B4",
    bottleColor: "#9c5666",
    bottleFilter: "hue-rotate(-135deg) saturate(0.88) brightness(1.04)",
    bottleBox: { x: 420, y: 110, w: 600, h: 590 },
    href: "/shop",
    pieces: [
      { kind: "cap", x: 372, y: 142, w: 128, h: 128, rot: 0, mirror: false, layer: "fruit", dur: "4.4s", delay: "-1.0s" },
      { kind: "droplet", x: 955, y: 225, w: 117, h: 117, rot: 20, mirror: false, layer: "fruit", dur: "3.9s", delay: "-2.4s" },
      { kind: "droplet", x: 290, y: 455, w: 136, h: 136, rot: -10, mirror: false, layer: "fruit", dur: "4.7s", delay: "-3.5s" },
      { kind: "cap", x: 1250, y: 432, w: 130, h: 130, rot: 15, mirror: false, layer: "fruit", dur: "3.5s", delay: "-0.4s" },
      { kind: "droplet", x: 962, y: 558, w: 140, h: 140, rot: -15, mirror: false, layer: "fruit", dur: "4.1s", delay: "-1.8s" },
      { kind: "droplet", x: -10, y: 555, w: 245, h: 245, rot: 0, mirror: false, layer: "corner", dur: "4.6s", delay: "-2.6s" },
      { kind: "cap", x: 1285, y: 35, w: 200, h: 200, rot: 20, mirror: false, layer: "corner", dur: "3.8s", delay: "-1.3s" },
    ],
  },
];

const SHADOWS = [
  { cx: 345, cy: 650, w: 170, h: 24 },
  { cx: 720, cy: 708, w: 320, h: 30 },
  { cx: 1318, cy: 638, w: 160, h: 22 },
  { cx: 1045, cy: 760, w: 150, h: 22 },
];

const COVER_TABLE: [number, number][] = [
  [0, 0],
  [0.031, 0.006],
  [0.134, 0.012],
  [0.206, 0.023],
  [0.278, 0.047],
  [0.34, 0.07],
  [0.412, 0.105],
  [0.485, 0.158],
  [0.546, 0.246],
  [0.583, 0.55],
  [0.62, 0.825],
  [0.69, 0.9],
  [0.79, 0.94],
  [0.85, 0.956],
  [0.93, 0.975],
  [1, 1],
];

const PARALLAX_FACTORS = {
  word: 0.4,
  shadow: 0.3,
  bottle: 0.15,
  fruit: 0.55,
  corner: 0.75,
} as const;

type LayerKey = keyof typeof PARALLAX_FACTORS;

function cover(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  for (let i = 0; i < COVER_TABLE.length - 1; i++) {
    const [t0, c0] = COVER_TABLE[i];
    const [t1, c1] = COVER_TABLE[i + 1];
    if (t >= t0 && t <= t1) {
      const k = (t - t0) / (t1 - t0);
      const s = 3 * k * k - 2 * k * k * k;
      return c0 + (c1 - c0) * s;
    }
  }
  return 1;
}

function easeOutQuad(x: number): number {
  const c = Math.max(0, Math.min(1, x));
  return 1 - (1 - c) * (1 - c);
}

const HERO_ORDER: Record<string, number> = {
  "purecap-one": 0,
  "purecap-pro": 1,
  "purecap-mini": 2,
  "purecap-go": 3,
};

export function BottleHeroSlider({ initialProducts = [], homeContent }: { initialProducts?: Product[]; homeContent?: HomeContent }) {
  const { cart, customer } = useStore();
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const slides = useMemo<BottleSlide[]>(() => {
    const dbSlides = initialProducts
      .filter((p) => !p.isDemo)
      .slice()
      .sort((a, b) => (HERO_ORDER[a.slug] ?? 99) - (HERO_ORDER[b.slug] ?? 99))
      .slice(0, 6)
      .map((p, idx) => {
        const template = SLIDES[HERO_ORDER[p.slug] ?? (idx % SLIDES.length)];
        const v = p.variants[0];
        return {
          id: p.id,
          slug: p.slug,
          name: p.title,
          backdrop: p.backdropColor || template.backdrop,
          bottleColor: v?.colorCode || template.bottleColor,
          bottleFilter: template.bottleFilter,
          bottleBox: template.bottleBox,
          href: `/products/${p.slug}`,
          pieces: template.pieces,
        };
      });
    return dbSlides.length > 0 ? dbSlides : SLIDES;
  }, [initialProducts]);

  const initialSlideIndex = useMemo(() => {
    const target = homeContent?.hero?.productSlug?.trim();
    if (!target) return 0;
    const found = slides.findIndex((slide) => slide.slug === target);
    return found >= 0 ? found : 0;
  }, [homeContent?.hero?.productSlug, slides]);

  const cmsHeroTitle = !homeContent?.isDemo ? homeContent?.hero?.title?.trim() : "";
  const cmsHeroDescription = !homeContent?.isDemo ? homeContent?.hero?.description?.trim() : "";
  const cmsTestimonials = !homeContent?.isDemo ? (homeContent?.testimonials ?? []).filter((t) => t.quote?.trim() && t.author?.trim()) : [];

  const [active, setActive] = useState(initialSlideIndex);
  const [wordStyles, setWordStyles] = useState<{ fontSize: string; letterSpacing: string; top: string }[]>(() =>
    slides.map(() => ({ fontSize: "calc(370 * var(--u))", letterSpacing: "0.005em", top: "calc(217 * var(--u))" }))
  );

  const activeRef = useRef(initialSlideIndex);
  const busyRef = useRef(false);
  const lastInteractRef = useRef(0);
  const slideRefs = useRef<(HTMLElement | null)[]>([]);
  const layerRefs = useRef<Record<number, Partial<Record<LayerKey, HTMLDivElement | null>>>>({});
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const underlineRef = useRef<HTMLDivElement | null>(null);
  const logoRef = useRef<HTMLAnchorElement | null>(null);
  const tabsWrapRef = useRef<HTMLDivElement | null>(null);
  const accountRef = useRef<HTMLDivElement | null>(null);
  const prevBtnRef = useRef<HTMLButtonElement | null>(null);
  const shopBtnRef = useRef<HTMLAnchorElement | null>(null);
  const nextBtnRef = useRef<HTMLButtonElement | null>(null);
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const unitPxRef = useRef(1);

  const updateUnderline = useCallback((index: number, instant = false) => {
    const tab = tabRefs.current[index];
    const line = underlineRef.current;
    if (!tab || !line) return;
    if (instant) {
      const prev = line.style.transition;
      line.style.transition = "none";
      line.style.width = `${tab.offsetWidth}px`;
      line.style.transform = `translateX(${tab.offsetLeft}px)`;
      void line.offsetWidth;
      line.style.transition = prev;
    } else {
      line.style.width = `${tab.offsetWidth}px`;
      line.style.transform = `translateX(${tab.offsetLeft}px)`;
    }
  }, []);

  const layoutScene = useCallback(() => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const isMobile = w <= 820 || h > w;
    const u = isMobile ? Math.min(w / 640, (h - 200) / 620) : Math.min(w / 1440, h / 900);
    const safeU = Math.max(0.25, u);
    unitPxRef.current = safeU;
    document.documentElement.style.setProperty("--u", `${safeU}px`);
    document.documentElement.style.setProperty("--fy", isMobile ? "8px" : "0px");

    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    const visibleDesignW = isMobile ? Math.min(1440, w / safeU) * 0.92 : 1330;
    const maxDesignW = isMobile ? visibleDesignW : 1400;

    const nextWordStyles = slides.map((slide) => {
      let F = 445;
      let tracking = "0.005em";
      if (ctx) {
        ctx.font = '700 100px "Poppins", system-ui, sans-serif';
        const m = ctx.measureText(slide.name);
        const ink100 = (m.actualBoundingBoxLeft ?? 0) + (m.actualBoundingBoxRight ?? m.width);
        const inkAt445 = (ink100 / 100) * 445;
        if (inkAt445 > visibleDesignW) {
          tracking = "-0.035em";
          F = Math.min(445, Math.floor((maxDesignW / (ink100 / 100)) * 0.96));
        }
      }
      const baseline = 403.5 + (0.698 * F) / 2;
      const top = baseline - 0.85 * F;
      return {
        fontSize: `calc(${F} * var(--u))`,
        letterSpacing: tracking,
        top: `calc(${top.toFixed(1)} * var(--u))`,
      };
    });

    setWordStyles(nextWordStyles);
    requestAnimationFrame(() => updateUnderline(activeRef.current, true));
  }, [slides, updateUnderline]);

  const goTo = useCallback(
    (targetIndex: number, dirOverride?: 1 | -1) => {
      if (busyRef.current) return;
      const count = slides.length;
      if (count <= 1) return;
      const next = ((targetIndex % count) + count) % count;
      const curr = activeRef.current;
      if (next === curr) return;

      lastInteractRef.current = Date.now();
      const dir: 1 | -1 = dirOverride ?? (next > curr ? 1 : -1);
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const slideA = slideRefs.current[curr];
      const slideB = slideRefs.current[next];
      if (!slideA || !slideB) return;

      if (reduced) {
        slideA.style.display = "none";
        slideB.style.display = "block";
        slideB.style.zIndex = "2";
        activeRef.current = next;
        setActive(next);
        updateUnderline(next, true);
        return;
      }

      busyRef.current = true;
      activeRef.current = next;
      setActive(next);
      updateUnderline(next);

      slideB.style.display = "block";
      slideB.style.zIndex = "1";
      slideB.style.clipPath = "none";
      slideA.style.display = "block";
      slideA.style.zIndex = "2";

      const frameW = 1440 * unitPxRef.current;
      const layersA = layerRefs.current[curr] || {};
      const layersB = layerRefs.current[next] || {};
      const keys: LayerKey[] = ["word", "shadow", "bottle", "fruit", "corner"];

      const start = performance.now();
      const duration = 520;

      const tick = (now: number) => {
        const t = (now - start) / duration;
        const c = cover(Math.min(1, t));

        if (dir === 1) {
          slideA.style.clipPath = `inset(0 ${c * 100}% 0 0)`;
        } else {
          slideA.style.clipPath = `inset(0 0 0 ${c * 100}%)`;
        }

        const driftX = -dir * c * 0.14 * frameW;
        for (const k of keys) {
          const elA = layersA[k];
          if (elA) elA.style.transform = `translateX(${driftX}px)`;
        }

        const rawK = (t - 0.5) / 0.42;
        const kProg = easeOutQuad(rawK);
        for (const k of keys) {
          const elB = layersB[k];
          if (elB) {
            const offset = dir * (1 - kProg) * PARALLAX_FACTORS[k] * frameW;
            elB.style.transform = `translateX(${offset}px)`;
          }
        }

        if (t < 1 || rawK < 1) {
          requestAnimationFrame(tick);
        } else {
          slideA.style.display = "none";
          slideA.style.clipPath = "";
          slideA.style.zIndex = "";
          slideB.style.zIndex = "2";
          for (const k of keys) {
            const elA = layersA[k];
            const elB = layersB[k];
            if (elA) elA.style.transform = "";
            if (elB) elB.style.transform = "";
          }
          busyRef.current = false;
        }
      };

      requestAnimationFrame(tick);
    },
    [slides.length, updateUnderline]
  );

  useEffect(() => {
    const firstSlide = slideRefs.current[initialSlideIndex];
    if (firstSlide) {
      firstSlide.style.display = "block";
      firstSlide.style.zIndex = "2";
    }

    let cancelled = false;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const uiNodes = [
      logoRef.current,
      tabsWrapRef.current,
      accountRef.current,
      prevBtnRef.current,
      shopBtnRef.current,
      nextBtnRef.current,
    ];

    const revealImmediately = () => {
      uiNodes.forEach((node) => node?.classList.remove("is-hidden"));
    };

    const runOpening = () => {
      if (cancelled) return;
      layoutScene();
      if (reduced) {
        revealImmediately();
        return;
      }

      const frameW = 1440 * unitPxRef.current;
      const firstLayers = layerRefs.current[initialSlideIndex] || {};
      const keys: LayerKey[] = ["word", "shadow", "bottle", "fruit", "corner"];
      keys.forEach((k) => {
        const el = firstLayers[k];
        if (!el) return;
        el.animate(
          [{ transform: `translateX(${PARALLAX_FACTORS[k] * frameW}px)` }, { transform: "translateX(0px)" }],
          { duration: 900, easing: "cubic-bezier(0.22, 0.8, 0.3, 1)", fill: "both" }
        );
      });

      const delays = [250, 330, 410, 490, 570, 650];
      uiNodes.forEach((node, idx) => {
        if (!node) return;
        node.classList.remove("is-hidden");
        node.animate(
          [
            { opacity: 0, translate: "0 14px" },
            { opacity: 1, translate: "0 0" },
          ],
          { duration: 1000, delay: delays[idx], easing: "cubic-bezier(0.22, 0.8, 0.3, 1)", fill: "both" }
        );
      });
    };

    document.fonts?.ready.then(runOpening).catch(runOpening);
    const failsafe = window.setTimeout(revealImmediately, 3000);

    window.addEventListener("resize", layoutScene);
    return () => {
      cancelled = true;
      window.clearTimeout(failsafe);
      window.removeEventListener("resize", layoutScene);
    };
  }, [initialSlideIndex, layoutScene]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") goTo(activeRef.current + 1, 1);
      if (e.key === "ArrowLeft") goTo(activeRef.current - 1, -1);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [goTo]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      if (Date.now() - lastInteractRef.current < 6000) return;
      goTo(activeRef.current + 1, 1);
    }, 2600);
    return () => window.clearInterval(timer);
  }, [goTo]);

  return (
    <>
      <div
        className="hero-stage"
        onPointerDown={(e) => {
          pointerStartRef.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          const start = pointerStartRef.current;
          pointerStartRef.current = null;
          if (!start) return;
          const dx = e.clientX - start.x;
          const dy = e.clientY - start.y;
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy)) {
            goTo(activeRef.current + (dx < 0 ? 1 : -1), dx < 0 ? 1 : -1);
          }
        }}
      >
        {slides.map((slide, idx) => (
          <section
            key={slide.id}
            ref={(el) => {
              slideRefs.current[idx] = el;
            }}
            className="hero-slide"
            style={{ backgroundColor: slide.backdrop }}
            aria-hidden={active !== idx}
          >
            <div className="hero-frame">
              {/* 1. Word layer */}
              <div
                className="hero-layer"
                ref={(el) => {
                  layerRefs.current[idx] = { ...layerRefs.current[idx], word: el };
                }}
              >
                <div className="hero-word" style={wordStyles[idx]}>
                  {slide.name}
                </div>
              </div>

              {/* 2. Shadow layer */}
              <div
                className="hero-layer"
                ref={(el) => {
                  layerRefs.current[idx] = { ...layerRefs.current[idx], shadow: el };
                }}
              >
                {SHADOWS.map((s, sIdx) => (
                  <div
                    key={sIdx}
                    className="hero-shadow"
                    style={{
                      left: `calc(${s.cx} * var(--u))`,
                      top: `calc(${s.cy} * var(--u))`,
                      width: `calc(${s.w} * var(--u))`,
                      height: `calc(${s.h} * var(--u))`,
                    }}
                  />
                ))}
              </div>

              {/* 3. 3D Bottle layer */}
              <div
                className="hero-layer"
                ref={(el) => {
                  layerRefs.current[idx] = { ...layerRefs.current[idx], bottle: el };
                }}
              >
                <div
                  className="hero-bottle-wrap"
                  style={{
                    left: `calc(${slide.bottleBox.x} * var(--u))`,
                    top: `calc(${slide.bottleBox.y} * var(--u))`,
                    width: `calc(${slide.bottleBox.w} * var(--u))`,
                    height: `calc(${slide.bottleBox.h} * var(--u))`,
                  }}
                >
                  <PureCapBottle3D color={slide.bottleColor} isActive={active === idx} />
                </div>
              </div>

              {/* 4. Sharp floating pieces layer */}
              <div
                className="hero-layer"
                ref={(el) => {
                  layerRefs.current[idx] = { ...layerRefs.current[idx], fruit: el };
                }}
              >
                {slide.pieces
                  .filter((p) => p.layer === "fruit")
                  .map((p, pIdx) => (
                    <div
                      key={pIdx}
                      className={`hero-piece-outer${p.mirror ? " mirrored" : ""}`}
                      style={{
                        left: `calc(${p.x} * var(--u))`,
                        top: `calc(${p.y} * var(--u))`,
                        width: `calc(${p.w} * var(--u))`,
                        height: `calc(${p.h} * var(--u))`,
                      }}
                    >
                      <div
                        className="hero-piece-inner"
                        style={
                          {
                            "--rot": `${p.rot}deg`,
                            animationDuration: p.dur,
                            animationDelay: p.delay,
                          } as React.CSSProperties
                        }
                      >
                        {p.kind === "cap" ? (
                          <div className="hero-cap-orb">
                            <img src="/images/purecap-cap.webp" alt="" style={{ filter: slide.bottleFilter }} draggable={false} />
                          </div>
                        ) : (
                          <div className="hero-droplet" />
                        )}
                      </div>
                    </div>
                  ))}
              </div>

              {/* 5. Blurred corner pieces layer */}
              <div
                className="hero-layer hero-corner-layer"
                ref={(el) => {
                  layerRefs.current[idx] = { ...layerRefs.current[idx], corner: el };
                }}
              >
                {slide.pieces
                  .filter((p) => p.layer === "corner")
                  .map((p, pIdx) => (
                    <div
                      key={pIdx}
                      className={`hero-piece-outer${p.mirror ? " mirrored" : ""}`}
                      style={{
                        left: `calc(${p.x} * var(--u))`,
                        top: `calc(${p.y} * var(--u))`,
                        width: `calc(${p.w} * var(--u))`,
                        height: `calc(${p.h} * var(--u))`,
                      }}
                    >
                      <div
                        className="hero-piece-inner"
                        style={
                          {
                            "--rot": `${p.rot}deg`,
                            animationDuration: p.dur,
                            animationDelay: p.delay,
                          } as React.CSSProperties
                        }
                      >
                        {p.kind === "cap" ? (
                          <div className="hero-cap-orb">
                            <img src="/images/purecap-cap.webp" alt="" style={{ filter: slide.bottleFilter }} draggable={false} />
                          </div>
                        ) : (
                          <div className="hero-droplet" />
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          </section>
        ))}
      </div>

      {/* Fixed white UI layer */}
      <div className="hero-ui">
        <header className="hero-header">
          <Link ref={logoRef} href="/shop" className="hero-logo is-hidden">
            PureCap
          </Link>

          <div ref={tabsWrapRef} className="hero-tabs is-hidden" role="tablist" aria-label="Bottle editions">
            {slides.map((slide, idx) => (
              <button
                key={slide.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                type="button"
                aria-current={active === idx ? "true" : undefined}
                onClick={() => goTo(idx)}
              >
                {slide.name}
              </button>
            ))}
            <div ref={underlineRef} className="hero-underline" />
          </div>

          <div ref={accountRef} className="hero-account is-hidden">
            <InstallAppButton className="hero-install-btn" label="Install App" />
            <Link href="/cart">Cart{cartCount > 0 ? ` (${cartCount})` : ""}</Link>
            <span className="hero-account-sep" aria-hidden="true">
              |
            </span>
            <Link href={customer ? "/account" : "/signup"}>{customer ? "Account" : "Register"}</Link>
          </div>
        </header>

        <div className="hero-install-mobile">
          <InstallAppButton className="hero-install-pill" label="Install App" />
        </div>

        <button
          ref={prevBtnRef}
          type="button"
          className="hero-arrow prev is-hidden"
          aria-label="Previous bottle"
          onClick={() => goTo(activeRef.current - 1, -1)}
        >
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M24 14H4 M12 6l-8 8 8 8" />
          </svg>
        </button>

        {(cmsHeroTitle || cmsHeroDescription || cmsTestimonials.length > 0) && (
          <div className="hero-cms-caption">
            {cmsHeroTitle && <p className="hero-cms-title">{cmsHeroTitle}</p>}
            {cmsHeroDescription && <p className="hero-cms-desc">{cmsHeroDescription}</p>}
            {cmsTestimonials.length > 0 && (
              <p className="hero-cms-desc" style={{ marginTop: "calc(6 * var(--n))", fontStyle: "italic" }}>
                “{cmsTestimonials[0].quote}” — {cmsTestimonials[0].author}
              </p>
            )}
          </div>
        )}

        <Link ref={shopBtnRef} href={(slides[active] ?? slides[0]).href} className="hero-shop-now is-hidden">
          SHOP NOW
        </Link>

        <button
          ref={nextBtnRef}
          type="button"
          className="hero-arrow next is-hidden"
          aria-label="Next bottle"
          onClick={() => goTo(activeRef.current + 1, 1)}
        >
          <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M4 14h20 M16 6l8 8-8 8" />
          </svg>
        </button>
      </div>
    </>
  );
}

