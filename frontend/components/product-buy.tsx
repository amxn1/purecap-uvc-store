"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Droplet, Heart, Maximize2, ShoppingBag, X } from "lucide-react";
import { ProductVisual } from "./product-visual";
import { useStore } from "./store-state";
import { errorMessage, post } from "@/lib/api";
import { money, type Product } from "@/lib/catalog";

export function ProductBuy({ product }: { product: Product }) {
  const [variantId, selectVariant] = useState(product.variants[0]?.id ?? "");
  const [selectedImage, setImage] = useState(0);
  const [message, setMessage] = useState("");
  const { cart, cartReady, updateQuantity, customer } = useStore();
  const galleryDialog = useRef<HTMLDialogElement>(null);
  const variant = product.variants.find((item) => item.id === variantId);
  const gallery = [...new Map([...(variant?.gallery ?? []), ...product.gallery].map((item) => [item.url, item])).values()];
  const image = gallery[selectedImage] ?? gallery[0];
  const imageLabel = image?.alt || `${product.title}, product photo ${selectedImage + 1}`;
  const inCart = cart.find((item) => item.variantId === variantId)?.quantity ?? 0;
  const stockLimit = Math.min(variant?.availableQuantity ?? 0, 10);
  const canAdd = stockLimit > inCart;

  function add() {
    if (!variant || !cartReady || !canAdd) return;
    updateQuantity({
      variantId: variant.id, slug: product.slug, title: product.title, color: variant.color, colorCode: variant.colorCode,
      capacityMl: variant.capacityMl, pricePaise: variant.pricePaise, currency: variant.currency,
      quantity: 1, limit: stockLimit, isDemo: product.isDemo,
    }, inCart + 1);
    setMessage("Added to your cart.");
  }

  async function wishlist() {
    if (!variant || !customer) return;
    try { await post("/account/wishlist", { variantId: variant.id }, customer.accessToken); setMessage("Saved to your wishlist."); }
    catch (error) { setMessage(errorMessage(error)); }
  }

  return <div className="product-detail commerce-product-buy">
    <header className="detail-heading">
      {variant && <p className="detail-edition">{variant.capacityMl} mL · {variant.color}</p>}
      <h1 id="product-name">{product.title}</h1>
      <p className="detail-description">{product.description}</p>
    </header>
    <div className="detail-gallery">
      <div className="detail-image-frame">
        <ProductVisual key={image?.url} src={image?.url} alt={imageLabel} color={variant?.colorCode} className="detail-visual" priority={selectedImage === 0} />
        {image && <button type="button" className="icon-btn detail-enlarge" aria-label="Enlarge product photo" onClick={() => galleryDialog.current?.showModal()}>
          <Maximize2 size={18} aria-hidden="true" />
        </button>}
      </div>
      {gallery.length > 1 && <div className="thumbnail-list" role="group" aria-label="Product images">
        {gallery.map((item, index) => <button type="button" aria-pressed={selectedImage === index} aria-label={item.alt || `View image ${index + 1}`} onClick={() => setImage(index)} key={item.url}>
          <ProductVisual src={item.url} alt="" />
        </button>)}
      </div>}
      {image && <dialog ref={galleryDialog} className="detail-dialog" aria-labelledby="gallery-title">
        <div className="detail-dialog-top">
          <h2 id="gallery-title">{product.title} gallery</h2>
          <button type="button" autoFocus className="icon-btn" aria-label="Close gallery" onClick={() => galleryDialog.current?.close()}><X size={21} aria-hidden="true" /></button>
        </div>
        <ProductVisual src={image.url} alt={imageLabel} />
        {gallery.length > 1 && <div className="detail-dialog-controls">
          <button type="button" className="icon-btn" aria-label="Previous photo" onClick={() => setImage((index) => (index + gallery.length - 1) % gallery.length)}><ArrowLeft size={21} aria-hidden="true" /></button>
          <span role="status">{selectedImage + 1} / {gallery.length}</span>
          <button type="button" className="icon-btn" aria-label="Next photo" onClick={() => setImage((index) => (index + 1) % gallery.length)}><ArrowRight size={21} aria-hidden="true" /></button>
        </div>}
      </dialog>}
    </div>
    <section className="detail-purchase" aria-labelledby="product-name">
      {variant && <div className="detail-price">
        <strong>{money(variant.pricePaise, variant.currency)}</strong>
        <span>{product.isDemo ? "Preview price" : "Tax details at checkout"}</span>
      </div>}
      {product.variants.length > 0 && <fieldset className="variants">
        <legend>Choose a variant</legend>
        {product.variants.map((item) => <label key={item.id} className={item.id === variantId ? "variant selected" : "variant"}>
          <input type="radio" name="variant" value={item.id} checked={item.id === variantId} onChange={() => { selectVariant(item.id); setImage(0); setMessage(""); }} />
          <span className="swatch" style={{ background: item.colorCode }} aria-hidden="true" />
          <span>{item.color}<small>{item.capacityMl} mL{item.availableQuantity <= 0 ? " · Sold out" : ""}</small></span>
        </label>)}
      </fieldset>}
      <div className="button-row product-actions">
        <button className="button" type="button" disabled={!cartReady || !canAdd} onClick={add}>
          <ShoppingBag size={18} aria-hidden="true" /> {!cartReady ? "Loading cart…" : canAdd ? "Add to cart" : inCart ? "Cart limit reached" : "Unavailable"}
        </button>
        {customer ? <button className="icon-btn bordered" type="button" disabled={product.isDemo} onClick={wishlist} aria-label="Save to wishlist" title={product.isDemo ? "Wishlist is unavailable for preview items" : "Save to wishlist"}><Heart size={20} aria-hidden="true" /></button> : <Link href="/login" className="icon-btn bordered" aria-label="Sign in to save to wishlist"><Heart size={20} aria-hidden="true" /></Link>}
      </div>
      <div aria-live="polite" className="button-row purchase-status">
        {message && <span>{message}</span>}
        {inCart > 0 && <Link className="text-link" href="/cart">View cart <ArrowRight size={15} aria-hidden="true" /></Link>}
      </div>
      <p className="notice"><Droplet size={18} aria-hidden="true" /> Use already potable plain water. Continue regular washing.</p>
    </section>
  </div>;
}
