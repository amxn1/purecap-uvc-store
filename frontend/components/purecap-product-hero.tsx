"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import SneakerProductHero, { type SneakerVariant } from "@/components/ui/sneaker-product-hero";
import { useStore } from "@/components/store-state";
import { api, post } from "@/lib/api";
import type { Product, Variant } from "@/lib/catalog";

const EDITION_META: Record<string, { defaultVariant: number; eyebrow: string }> = {
  "purecap-one": { defaultVariant: 0, eyebrow: "Insulated UV-C Bottle · Everyday Edition" },
  "purecap-pro": { defaultVariant: 1, eyebrow: "Insulated UV-C Bottle · Pro Edition" },
  "purecap-mini": { defaultVariant: 2, eyebrow: "Insulated UV-C Bottle · Compact Edition" },
  "purecap-go": { defaultVariant: 3, eyebrow: "Insulated UV-C Bottle · Commute Edition" },
};

const PALETTE = [
  {
    name: "Forest",
    swatch: "#48604a",
    tint: "#48604a",
    bottleColor: "#2d4c37",
    gallery: [
      { src: "/images/purecap-hero.webp", label: "Bottle profile" },
      { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
      { src: "/images/purecap-hero.webp", label: "Shoulder & seal", focus: [0.5, 0.32] as [number, number], zoom: 1.7 },
      { src: "/images/purecap-cap.webp", label: "Flush button", focus: [0.52, 0.42] as [number, number], zoom: 1.9 },
      { src: "/images/purecap-hero.webp", label: "Matte finish", focus: [0.52, 0.65] as [number, number], zoom: 1.8 },
    ],
  },
  {
    name: "Slate",
    swatch: "#5a768a",
    tint: "#5a768a",
    bottleColor: "#39566e",
    gallery: [
      { src: "/images/purecap-hero.webp", label: "Bottle profile" },
      { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
      { src: "/images/purecap-hero.webp", label: "Insulated body", focus: [0.5, 0.55] as [number, number], zoom: 1.6 },
      { src: "/images/purecap-cap.webp", label: "Status indicator", focus: [0.5, 0.4] as [number, number], zoom: 2.0 },
    ],
  },
  {
    name: "Yellow",
    swatch: "#e2b22c",
    tint: "#e2b22c",
    bottleColor: "#e2b22c",
    gallery: [
      { src: "/images/purecap-hero.webp", label: "Bottle profile" },
      { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
      { src: "/images/purecap-hero.webp", label: "Base profile", focus: [0.5, 0.78] as [number, number], zoom: 1.7 },
      { src: "/images/purecap-cap.webp", label: "USB-C cap", focus: [0.48, 0.48] as [number, number], zoom: 1.8 },
    ],
  },
  {
    name: "Rose",
    swatch: "#c98595",
    tint: "#c98595",
    bottleColor: "#9c5666",
    gallery: [
      { src: "/images/purecap-hero.webp", label: "Bottle profile" },
      { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
      { src: "/images/purecap-hero.webp", label: "Rounded shoulder", focus: [0.5, 0.35] as [number, number], zoom: 1.8 },
      { src: "/images/purecap-cap.webp", label: "Seated gasket", focus: [0.52, 0.55] as [number, number], zoom: 1.9 },
    ],
  },
];

function matchVariant(variants: Variant[], colorName: string, capacityMl: number): Variant | undefined {
  const needle = colorName.trim().toLowerCase();
  return variants.find(
    (item) => item.color.trim().toLowerCase() === needle && item.capacityMl === capacityMl,
  );
}

export function PureCapProductHero({ product }: { product: Product }) {
  const { cart, cartReady, updateQuantity, customer } = useStore();
  const router = useRouter();
  const baseVariant = product.variants[0];
  const basePriceInr = Math.round((baseVariant?.pricePaise ?? 299900) / 100);
  const baseCapacity = baseVariant?.capacityMl ?? 500;
  const meta = EDITION_META[product.slug] ?? EDITION_META["purecap-one"];

  const capacities = useMemo(() => {
    const set = new Set<number>([350, 500, 750]);
    for (const v of product.variants) set.add(v.capacityMl);
    return Array.from(set).sort((a, b) => a - b);
  }, [product.variants]);

  const variants = useMemo<SneakerVariant[]>(() => {
    const colors = [...PALETTE];
    for (const v of product.variants) {
      const exists = colors.some((c) => c.name.toLowerCase() === v.color.trim().toLowerCase());
      if (!exists) {
        colors.push({
          name: v.color,
          swatch: v.colorCode,
          tint: product.backdropColor || v.colorCode,
          bottleColor: v.colorCode,
          gallery: [
            { src: product.gallery[0]?.url || "/images/purecap-hero.webp", label: "Bottle profile" },
            { src: "/images/purecap-cap.webp", label: "UV-C cap close-up" },
          ],
        });
      }
    }

    return colors.map((colorDef) => {
      const stock: Record<string, number> = {};
      const prices: Record<string, number> = {};
      for (const ml of capacities) {
        const label = `${ml} mL`;
        const matched = matchVariant(product.variants, colorDef.name, ml);
        stock[label] = matched ? matched.availableQuantity : 0;
        prices[label] = matched ? Math.round(matched.pricePaise / 100) : basePriceInr;
      }
      return {
        name: colorDef.name,
        swatch: colorDef.swatch,
        tint: colorDef.tint,
        bottleColor: colorDef.bottleColor,
        src: product.gallery[0]?.url || "/images/purecap-hero.webp",
        gallery: colorDef.gallery,
        stock,
        prices,
      };
    });
  }, [basePriceInr, capacities, product.backdropColor, product.gallery, product.variants]);

  const defaultVariantIndex = useMemo(() => {
    if (baseVariant) {
      const idx = variants.findIndex((v) => v.name.toLowerCase() === baseVariant.color.trim().toLowerCase());
      if (idx >= 0) return idx;
    }
    return Math.min(meta.defaultVariant, Math.max(variants.length - 1, 0));
  }, [baseVariant, meta.defaultVariant, variants]);

  const defaultSizeLabel = `${baseCapacity} mL`;

  const sizes = useMemo(() => {
    return capacities.map((ml) => {
      const label = `${ml} mL`;
      const matched = product.variants.find((v) => v.capacityMl === ml);
      const price = matched ? Math.round(matched.pricePaise / 100) : basePriceInr;
      const scale = ml === 350 ? 0.78 : ml === 500 ? 1.0 : ml === 750 ? 1.18 : Math.max(0.75, Math.min(1.22, 0.56 + ml / 1250));
      return { label, price, scale };
    });
  }, [basePriceInr, capacities, product.variants]);

  const [selection, setSelection] = useState<{ color: string; size: string }>({
    color: variants[defaultVariantIndex]?.name ?? baseVariant?.color ?? "Forest",
    size: defaultSizeLabel,
  });

  const [wishlistIds, setWishlistIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!customer || product.isDemo) {
      setWishlistIds(new Set());
      return;
    }
    let cancelled = false;
    api<{ variantId: string }[]>("/account/wishlist", { token: customer.accessToken, cache: "no-store" })
      .then(({ data }) => {
        if (!cancelled) setWishlistIds(new Set(data.map((entry) => entry.variantId)));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [customer, product.isDemo]);

  const activeMatchedVariant = matchVariant(
    product.variants,
    selection.color,
    parseInt(selection.size, 10) || baseCapacity,
  );
  const activeInCart = activeMatchedVariant
    ? (cart.find((item) => item.variantId === activeMatchedVariant.id)?.quantity ?? 0)
    : 0;
  const activeLimit = activeMatchedVariant ? Math.min(activeMatchedVariant.availableQuantity, 10) : 0;
  const cartLimitReached = Boolean(
    activeMatchedVariant && activeMatchedVariant.availableQuantity > 0 && activeInCart >= activeLimit,
  );
  const activeLiked = Boolean(activeMatchedVariant && wishlistIds.has(activeMatchedVariant.id));

  return (
    <SneakerProductHero
      variants={variants}
      defaultVariant={defaultVariantIndex}
      defaultSize={defaultSizeLabel}
      eyebrow={meta.eyebrow}
      title={product.title}
      description={product.description}
      sizes={sizes}
      price={basePriceInr}
      rating={product.ratingSummary?.average ?? 0}
      reviews={product.ratingSummary?.count ?? 0}
      currency="₹"
      lowStock={3}
      toast="Added to PureCap Cart"
      likeColor="#213c2b"
      liked={customer ? activeLiked : false}
      cartLimitReached={cartLimitReached}
      use3DBottle={true}
      height="calc(100svh - 110px)"
      style={{ borderRadius: "28px", border: "1px solid rgba(255, 255, 255, 0.85)", boxShadow: "var(--shadow-md)" }}
      onActiveChange={({ variant, size }) => {
        setSelection({ color: variant.name, size });
      }}
      onLikeChange={async (nextLiked) => {
        if (!customer) {
          router.push("/login");
          return { ok: false, message: "Sign in to save" };
        }
        if (product.isDemo || !activeMatchedVariant) {
          return { ok: false, message: "Unavailable for preview" };
        }
        try {
          if (nextLiked) {
            await post("/account/wishlist", { variantId: activeMatchedVariant.id }, customer.accessToken);
            setWishlistIds((prev) => new Set(prev).add(activeMatchedVariant.id));
            return { ok: true, message: "Saved to wishlist" };
          }
          await api(`/account/wishlist/${encodeURIComponent(activeMatchedVariant.id)}`, {
            method: "DELETE",
            token: customer.accessToken,
          });
          setWishlistIds((prev) => {
            const copy = new Set(prev);
            copy.delete(activeMatchedVariant.id);
            return copy;
          });
          return { ok: true, message: "Removed from wishlist" };
        } catch {
          return { ok: false, message: "Could not update wishlist" };
        }
      }}
      onAddToCart={({ variant, size }) => {
        if (!cartReady) return false;
        const capacityMl = parseInt(size, 10) || baseCapacity;
        const matched = matchVariant(product.variants, variant.name, capacityMl);
        if (!matched) return false;
        const limit = Math.min(matched.availableQuantity, 10);
        if (limit <= 0) return false;
        const inCart = cart.find((item) => item.variantId === matched.id)?.quantity ?? 0;
        if (inCart >= limit) return false;
        updateQuantity(
          {
            variantId: matched.id,
            slug: product.slug,
            title: product.title,
            color: matched.color,
            colorCode: matched.colorCode,
            capacityMl: matched.capacityMl,
            pricePaise: matched.pricePaise,
            currency: matched.currency,
            quantity: 1,
            limit,
            isDemo: product.isDemo,
          },
          inCart + 1,
        );
        return true;
      }}
    />
  );
}
