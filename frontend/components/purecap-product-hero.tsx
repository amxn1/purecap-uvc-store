"use client";

import SneakerProductHero, { type SneakerVariant } from "@/components/ui/sneaker-product-hero";
import { useStore } from "@/components/store-state";
import type { Product } from "@/lib/catalog";

const EDITION_META: Record<string, { defaultVariant: number; eyebrow: string }> = {
  "purecap-one": { defaultVariant: 0, eyebrow: "Insulated UV-C Bottle · Everyday Edition" },
  "purecap-pro": { defaultVariant: 1, eyebrow: "Insulated UV-C Bottle · Pro Edition" },
  "purecap-mini": { defaultVariant: 2, eyebrow: "Insulated UV-C Bottle · Compact Edition" },
  "purecap-go": { defaultVariant: 3, eyebrow: "Insulated UV-C Bottle · Commute Edition" },
};

export function PureCapProductHero({ product }: { product: Product }) {
  const { cart, cartReady, updateQuantity } = useStore();
  const baseVariant = product.variants[0];
  const basePriceInr = Math.round((baseVariant?.pricePaise ?? 299900) / 100);
  const baseCapacity = baseVariant?.capacityMl ?? 500;
  const meta = EDITION_META[product.slug] ?? EDITION_META["purecap-one"];

  const variants: SneakerVariant[] = [
    {
      name: "Forest",
      swatch: "#48604a",
      tint: "#48604a",
      bottleColor: "#2d4c37",
      src: "/images/purecap-hero.webp",
      gallery: [
        { src: "/images/purecap-hero.webp", label: "Bottle profile" },
        { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
        { src: "/images/purecap-hero.webp", label: "Shoulder & seal", focus: [0.5, 0.32], zoom: 1.7 },
        { src: "/images/purecap-cap.webp", label: "Flush button", focus: [0.52, 0.42], zoom: 1.9 },
        { src: "/images/purecap-hero.webp", label: "Matte finish", focus: [0.52, 0.65], zoom: 1.8 },
      ],
      stock: { "350 mL": 14, "500 mL": baseVariant?.availableQuantity ?? 12, "750 mL": 6 },
    },
    {
      name: "Slate",
      swatch: "#5a768a",
      tint: "#5a768a",
      bottleColor: "#39566e",
      src: "/images/purecap-hero.webp",
      gallery: [
        { src: "/images/purecap-hero.webp", label: "Bottle profile" },
        { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
        { src: "/images/purecap-hero.webp", label: "Insulated body", focus: [0.5, 0.55], zoom: 1.6 },
        { src: "/images/purecap-cap.webp", label: "Status indicator", focus: [0.5, 0.4], zoom: 2.0 },
      ],
      stock: {
        "350 mL": 9,
        "500 mL": 7,
        "750 mL": product.slug === "purecap-pro" ? (baseVariant?.availableQuantity ?? 12) : 0,
      },
    },
    {
      name: "Yellow",
      swatch: "#e2b22c",
      tint: "#e2b22c",
      bottleColor: "#e2b22c",
      src: "/images/purecap-hero.webp",
      gallery: [
        { src: "/images/purecap-hero.webp", label: "Bottle profile" },
        { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
        { src: "/images/purecap-hero.webp", label: "Base profile", focus: [0.5, 0.78], zoom: 1.7 },
        { src: "/images/purecap-cap.webp", label: "USB-C cap", focus: [0.48, 0.48], zoom: 1.8 },
      ],
      stock: {
        "350 mL": product.slug === "purecap-mini" ? (baseVariant?.availableQuantity ?? 15) : 2,
        "500 mL": 11,
        "750 mL": 6,
      },
    },
    {
      name: "Rose",
      swatch: "#c98595",
      tint: "#c98595",
      bottleColor: "#9c5666",
      src: "/images/purecap-hero.webp",
      gallery: [
        { src: "/images/purecap-hero.webp", label: "Bottle profile" },
        { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
        { src: "/images/purecap-hero.webp", label: "Rounded shoulder", focus: [0.5, 0.35], zoom: 1.8 },
        { src: "/images/purecap-cap.webp", label: "Seated gasket", focus: [0.52, 0.55], zoom: 1.9 },
      ],
      stock: {
        "350 mL": 8,
        "500 mL": product.slug === "purecap-go" ? (baseVariant?.availableQuantity ?? 10) : 5,
        "750 mL": 4,
      },
    },
  ];

  const price350 = baseCapacity === 350 ? basePriceInr : Math.max(1999, basePriceInr - (baseCapacity === 750 ? 1000 : 500));
  const price500 = baseCapacity === 500 ? basePriceInr : baseCapacity === 350 ? basePriceInr + 400 : basePriceInr - 500;
  const price750 = baseCapacity === 750 ? basePriceInr : baseCapacity === 350 ? basePriceInr + 900 : basePriceInr + 500;

  const sizes = [
    { label: "350 mL", price: price350, rating: 4.5, reviews: 42, stock: 10, scale: 0.78 },
    { label: "500 mL", price: price500, rating: 4.8, reviews: 128, stock: baseVariant?.availableQuantity ?? 12, scale: 1.0 },
    { label: "750 mL", price: price750, rating: 4.7, reviews: 64, stock: 5, scale: 1.18 },
  ];

  return (
    <SneakerProductHero
      variants={variants}
      defaultVariant={meta.defaultVariant}
      eyebrow={meta.eyebrow}
      title={product.title}
      description={product.description}
      sizes={sizes}
      price={basePriceInr}
      rating={4.8}
      reviews={128}
      currency="₹"
      lowStock={3}
      toast="Added to PureCap Cart"
      likeColor="#213c2b"
      use3DBottle={true}
      height="calc(100svh - 110px)"
      style={{ borderRadius: "28px", border: "1px solid rgba(255, 255, 255, 0.85)", boxShadow: "var(--shadow-md)" }}
      onAddToCart={({ variant, size, price }) => {
        if (!baseVariant || !cartReady) return;
        const capacityMl = parseInt(size, 10) || baseVariant.capacityMl;
        const inCart = cart.find((item) => item.variantId === baseVariant.id)?.quantity ?? 0;
        const limit = Math.min(baseVariant.availableQuantity || 10, 10);
        if (inCart >= limit) return;
        updateQuantity(
          {
            variantId: baseVariant.id,
            slug: product.slug,
            title: product.title,
            color: variant.name,
            colorCode: variant.swatch,
            capacityMl,
            pricePaise: price * 100,
            currency: baseVariant.currency,
            quantity: 1,
            limit,
            isDemo: product.isDemo,
          },
          inCart + 1,
        );
      }}
    />
  );
}
