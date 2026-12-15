"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ArrowLeft, ArrowRight, Box, Check, Heart, Maximize2, ShoppingBag, Star, X } from "lucide-react";
import { api, post } from "@/lib/api";
import { money, type Product } from "@/lib/catalog";
import { useStore } from "./store-state";
import { PureCapBottle3D } from "./purecap-bottle-3d";
import { editions } from "./studio-fruit";

export function PureCapProductHero({ product }: { product: Product }) {
  const { cart, cartReady, updateQuantity, customer } = useStore();
  const [selected, select] = useState(product.variants[0]?.id);
  const variant = product.variants.find(v => v.id === selected);
  const alternateFinish = /beige|black|mint/i.test(variant?.color ?? "");
  const [view, setView] = useState(alternateFinish ? -1 : 0);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const edition = editions.find(e => product.slug === "purecap-" + e.name.toLowerCase()) ?? editions[0];
  const capacities = [...new Set(product.variants.map(v => v.capacityMl))].sort((a, b) => a - b);
  const finishes = product.variants.filter(v => v.capacityMl === variant?.capacityMl);
  const studioPhotos = alternateFinish ? [] : [
    { url: `/images/${edition.fruit}-care.webp`, alt: product.title + " studio view" },
    { url: `/images/${edition.fruit}-pedestal.webp`, alt: product.title + " side view" },
  ];
  const photos = [
    ...studioPhotos,
    ...(variant?.gallery ?? []),
    ...product.gallery.filter(image => image.url !== "/images/purecap-hero.webp" && image.url !== "/images/purecap-cap.webp"),
  ].filter((image, i, all) => all.findIndex(other => other.url === image.url) === i);
  const photo = photos[view];
  const modelView = view === -1 || !photo;
  const inCart = cart.find(item => item.variantId === selected)?.quantity ?? 0;
  const limit = Math.min(variant?.availableQuantity ?? 0, 10);
  const canAdd = cartReady && limit > inCart;
  const rating = product.ratingSummary;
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


  function choose(id: string) {
    select(id);
    setView(-1);
    setMessage("");
  }

  function add() {
    if (!variant || !canAdd) return;
    const { id, color, colorCode, capacityMl, pricePaise, currency } = variant;
    updateQuantity({
      variantId: id, slug: product.slug, title: product.title, color, colorCode, capacityMl,
      pricePaise, currency, quantity: 1, limit, isDemo: product.isDemo,
    }, inCart + 1);
    setMessage("Added to your cart.");
  }

  async function toggleWishlist() {
    if (saving || !customer || product.isDemo || !variant) return;
    const id = variant.id;
    const liked = wishlistIds.has(id);
    setSaving(true);
    try {
      if (liked) await api("/account/wishlist/" + encodeURIComponent(id), { method: "DELETE", token: customer.accessToken });
      else await post("/account/wishlist", { variantId: id }, customer.accessToken);
      setWishlistIds(prev => {
        const next = new Set(prev);
        if (liked) next.delete(id);
        else next.add(id);
        return next;
      });
      setMessage(liked ? "Removed from your wishlist." : "Saved to your wishlist.");
    } catch { setMessage("Could not update your wishlist."); }
    finally { setSaving(false); }
  }

  function step(delta: number) {
    if (!photos.length) return;
    setView(current => (current + delta + photos.length) % photos.length);
  }

  return <section className="bottle-detail" aria-labelledby="product-name" style={{ "--finish": variant?.colorCode ?? edition.color } as CSSProperties}>
    <div className="bottle-gallery" data-fruit={edition.fruit}>
      <div className="bottle-frame">
        {modelView ? <PureCapBottle3D color={variant?.colorCode ?? edition.color} /> : <>
          <img key={photo.url} src={photo.url} alt={photo.alt} className={view < studioPhotos.length ? "studio-frame" : ""} />
          <button className="icon-btn" aria-label="Enlarge product photo" onClick={() => dialog.current?.showModal()}><Maximize2 size={18} /></button>
        </>}
      </div>
      <div className="gallery-rail" role="group" aria-label="Product views">
        {photos.map((image, i) => <button key={image.url} aria-pressed={view === i} aria-label={"View " + image.alt} onClick={() => setView(i)}>
          <img src={image.url} alt="" className={i < studioPhotos.length ? "studio-frame" : ""} />
        </button>)}
        <button aria-pressed={modelView} onClick={() => setView(-1)} aria-label="Interactive bottle"><Box size={20} />3D</button>
      </div>
      <dialog ref={dialog} aria-label={product.title + " gallery"} className="detail-dialog" onKeyDown={event => {
        if (event.key === "ArrowLeft") step(-1);
        if (event.key === "ArrowRight") step(1);
      }}>
        <div className="detail-dialog-top"><h2>{photo?.alt}</h2>
          <button type="button" className="icon-btn" aria-label="Close gallery" onClick={() => dialog.current?.close()}><X /></button>
        </div>
        {photo && <img className="gallery-zoom" src={photo.url} alt={photo.alt} />}
        <div className="detail-dialog-controls">
          <button className="icon-btn" aria-label="Previous photo" onClick={() => step(-1)}><ArrowLeft /></button>
          <span role="status">{view + 1} / {photos.length}</span>
          <button className="icon-btn" aria-label="Next photo" onClick={() => step(1)}><ArrowRight /></button>
        </div>
      </dialog>
    </div>
    <div className="bottle-buy">
      <p className="eyebrow">Insulated UV-C bottle</p>
      <h1 id="product-name">{product.title}</h1>
      <div className="bottle-price">
        {variant && <strong>{money(variant.pricePaise, variant.currency)}</strong>}
        {product.isDemo && <span>Preview price</span>}
        {rating && rating.count > 0 && <span><Star size={16} fill="currentColor" /> {rating.average.toFixed(1)} ({rating.count})</span>}
      </div>
      <p>{product.description}</p>
      {variant && <>
        <fieldset className="bottle-swatches">
          <legend>Color <span>{variant.color}</span></legend>
          {finishes.map(v => <button key={v.id} aria-label={v.color} title={v.color} disabled={saving}
            aria-pressed={selected === v.id} onClick={() => choose(v.id)}>
            <span style={{ backgroundColor: v.colorCode }} />
          </button>)}
        </fieldset>
        <fieldset className="bottle-sizes">
          <legend>Capacity</legend>
          {capacities.map(ml => {
            const sizes = product.variants.filter(v => v.capacityMl === ml);
            const target = sizes.find(v => v.color === variant.color) ?? sizes[0];
            return <button key={ml} aria-pressed={ml === variant.capacityMl} disabled={saving}
              onClick={() => choose(target.id)}>{ml === variant.capacityMl && <Check size={15} />} {ml} mL</button>;
          })}
        </fieldset>
        {variant.availableQuantity > 0 && variant.availableQuantity <= 3 && <p>Only {variant.availableQuantity} left</p>}
      </>}
      <div className="bottle-actions">
        <button className="button" disabled={!canAdd} onClick={add}><ShoppingBag size={18} />
          {!cartReady ? "Loading cart…" : canAdd ? "Add to cart" : limit ? "Cart limit reached" : "Unavailable"}
        </button>
        {customer ? <button className="icon-btn bordered" aria-label="Save to wishlist" disabled={saving || product.isDemo || !variant}
          aria-pressed={wishlistIds.has(selected)} onClick={toggleWishlist}><Heart size={20} fill={wishlistIds.has(selected) ? "currentColor" : "none"} /></button>
          : <Link href="/login" className="icon-btn bordered" aria-label="Sign in to save to wishlist"><Heart size={20} /></Link>}
      </div>
      <div className="bottle-status" role="status">
        {message && <span>{message}</span>}
        {inCart > 0 && <Link href="/cart" className="text-link">View cart ({inCart}) <ArrowRight size={16} /></Link>}
      </div>
    </div>
  </section>;
}
