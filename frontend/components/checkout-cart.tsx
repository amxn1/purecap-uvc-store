"use client";

import Link from "next/link";
import { ArrowRight, LockKeyhole, Minus, Plus, ShoppingBag } from "lucide-react";
import { useState, type FormEvent } from "react";
import { errorMessage, post } from "@/lib/api";
import { money } from "@/lib/catalog";
import { ProductVisual } from "./product-visual";
import { useStore } from "./store-state";

type Quote = { subtotalPaise: number; shippingPaise: number; totalPaise: number; discountPaise?: number; currency: string; serviceable: boolean; paymentsEnabled: boolean };

export function CheckoutCart({ checkout = false }: { checkout?: boolean }) {
  const { cart, cartReady, updateQuantity, cartIssue } = useStore();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const subtotal = cart.reduce((sum, item) => sum + item.quantity * item.pricePaise, 0);
  const currency = cart[0]?.currency ?? "INR";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setQuote(null);
    setMessage("");
    try {
      const { data } = await post<Quote>("/checkout/quote", {
        items: cart.map(({ variantId, quantity }) => ({ variantId, quantity })),
        pinCode: form.get("pinCode"),
        couponCode: String(form.get("couponCode") || "").trim() || undefined,
      });
      setQuote(data);
      if (!data.serviceable) setMessage("Delivery is unavailable for this PIN code.");
    } catch (error) {
      setMessage(cart.every((line) => line.isDemo) ? "Live quotes are unavailable for this product preview. Your cart still shows the illustrative subtotal." : errorMessage(error));
    } finally { setBusy(false); }
  }

  return <section className="container page-section">
    <div className="page-intro"><p className="eyebrow">PURECAP STORE</p><h1>{checkout ? "Checkout" : "Your cart"}</h1><p>{checkout ? "Review estimated delivery and the order total." : "Review the items you’ve added."}</p></div>
    {!cartReady ? <p role="status">Loading cart…</p> : cart.length === 0 ? <div className="empty"><ShoppingBag size={28} /><h2>Your cart is empty</h2><Link className="button" href="/shop">Browse the collection <ArrowRight size={16} /></Link></div> :
      <div className="two-columns">
        {checkout ? <section className="panel"><h2>Delivery quote</h2><p>Enter a PIN code to check serviceability. Your full address is collected when ordering opens.</p>
          <form className="stack-form" onSubmit={submit} onChange={() => { setQuote(null); setMessage(""); }}>
            <label>Delivery PIN code<input name="pinCode" inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} placeholder="Six digits" required /></label>
            <label>Coupon code <input name="couponCode" autoComplete="off" maxLength={32} placeholder="Optional" /></label>
            <button className="button" disabled={busy}>{busy ? "Checking…" : "Check delivery and total"}</button>
            <p role="status" className="form-status">{message}</p>
          </form>
          {quote?.serviceable && <p className="notice">Standard delivery is available for this PIN code.</p>}
          <fieldset disabled className="address-preview">
            <legend>Shipping address preview</legend>
            <label>Recipient<input autoComplete="shipping name" /></label>
            <label>Street address<input autoComplete="shipping address-line1" /></label>
            <label>City<input autoComplete="shipping address-level2" /></label>
            <label>State<input autoComplete="shipping address-level1" /></label>
          </fieldset>
          <Link href="/cart" className="text-link">Back to cart</Link>
        </section> : <section className="panel cart-items" aria-label="Cart items">{cart.map((item) => <article className="cart-row" key={item.variantId}>
          <ProductVisual color={item.colorCode} src={item.isDemo ? "/images/purecap-hero.webp" : undefined} />
          <div><h3><Link href={`/products/${item.slug}`}>{item.title}</Link></h3><p>{item.capacityMl} mL · {item.color}{item.isDemo && " · Preview"}</p><button className="text-link bare" onClick={() => updateQuantity(item, 0)}>Remove</button></div>
          <div className="qty"><button aria-label={`Decrease ${item.title} quantity`} onClick={() => updateQuantity(item, item.quantity - 1)}><Minus size={14} /></button><output aria-label="Quantity">{item.quantity}</output><button aria-label={`Increase ${item.title} quantity`} disabled={item.quantity >= item.limit} onClick={() => updateQuantity(item, item.quantity + 1)}><Plus size={14} /></button></div>
          <strong>{money(item.quantity * item.pricePaise, item.currency)}</strong>
        </article>)}{cartIssue && <p role="status" className="notice">{cartIssue}</p>}</section>}
        <aside className="panel">
          <h2>Order summary</h2>
          <dl className="spec-list">
            {checkout && cart.map((item) => <div key={item.variantId}><dt>{item.title} × {item.quantity}</dt><dd>{money(item.quantity * item.pricePaise, item.currency)}</dd></div>)}
            <div><dt>Subtotal</dt><dd>{money(quote?.subtotalPaise ?? subtotal, currency)}</dd></div>
            {typeof quote?.discountPaise === "number" && quote.discountPaise > 0 && <div><dt>Discount</dt><dd>−{money(quote.discountPaise, currency)}</dd></div>}
            <div><dt>Shipping</dt><dd>{quote?.serviceable ? money(quote.shippingPaise, currency) : "Calculated at checkout"}</dd></div>
            {quote?.serviceable && <div><dt>Order total</dt><dd>{money(quote.totalPaise, currency)}</dd></div>}
          </dl>
          <div className="stack-form">{checkout ? <><p className="notice"><LockKeyhole size={17} /> Payments and order placement are unavailable in this preview.</p><button className="button" disabled>Place order</button></> : <Link href="/checkout" className="button">Review checkout <ArrowRight size={16} /></Link>}</div>
        </aside>
      </div>}
  </section>;
}
