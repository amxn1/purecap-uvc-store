"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2, LockKeyhole, Minus, Plus, ShieldCheck, ShoppingBag } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, errorMessage, post } from "@/lib/api";
import { checkoutResult } from "@/lib/order-status";
import { money } from "@/lib/catalog";
import { ProductVisual } from "./product-visual";
import { useStore } from "./store-state";

type Quote = {
  subtotalPaise: number;
  shippingPaise: number;
  totalPaise: number;
  discountPaise?: number;
  currency: string;
  serviceable: boolean;
  paymentsEnabled: boolean;
  testMode: boolean;
};

type SavedAddress = {
  id: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string;
  city: string;
  state: string;
  pincode: string;
};

type CheckoutSessionResponse = {
  orderId: string;
  reference: string;
  keyId: string;
  razorpayOrderId: string;
  amountPaise: number;
  currency: string;
  expiresAt: string;
  prefill: { name: string; email: string; contact: string };
};

type VerifiedOrder = {
  orderId: string;
  reference: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  trackingToken?: string;
};

type RazorpaySuccess = {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
};

type RazorpayInstance = {
  open: () => void;
  on: (event: string, cb: (payload: { error?: { description?: string } }) => void) => void;
};

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

let razorpayLoadPromise: Promise<boolean> | null = null;

function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);
  if (razorpayLoadPromise) return razorpayLoadPromise;

  razorpayLoadPromise = new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    const timeout = window.setTimeout(() => {
      script.remove();
      razorpayLoadPromise = null;
      resolve(false);
    }, 15000);
    script.onload = () => {
      window.clearTimeout(timeout);
      const loaded = Boolean(window.Razorpay);
      if (!loaded) razorpayLoadPromise = null;
      resolve(loaded);
    };
    script.onerror = () => {
      window.clearTimeout(timeout);
      script.remove();
      razorpayLoadPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return razorpayLoadPromise;
}

export function CheckoutCart({ checkout = false }: { checkout?: boolean }) {
  const { cart, cartReady, updateQuantity, clearCart, cartIssue, customer } = useStore();
  const [quote, setQuote] = useState<Quote | null>(null);
  const [pinCode, setPinCode] = useState("");
  const [pinInput, setPinInput] = useState("");
  const [couponCode, setCouponCode] = useState("");
  const [couponInput, setCouponInput] = useState("");
  const [savedAddresses, setSavedAddresses] = useState<SavedAddress[]>([]);
  const [selectedAddress, setSelectedAddress] = useState<SavedAddress | null>(null);
  const [message, setMessage] = useState("");
  const [payMessage, setPayMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [paying, setPaying] = useState(false);
  const [confirmed, setConfirmed] = useState<VerifiedOrder | null>(null);
  const idempotencyRef = useRef({ details: "", key: "" });
  const quoteSeqRef = useRef(0);

  const subtotal = cart.reduce((sum, item) => sum + item.quantity * item.pricePaise, 0);
  const currency = cart[0]?.currency ?? "INR";
  const isDemoOnly = cart.length > 0 && cart.every((line) => line.isDemo);

  useEffect(() => {
    if (!checkout || !customer) {
      setSavedAddresses([]);
      return;
    }
    let cancelled = false;
    api<SavedAddress[]>("/account/addresses", { token: customer.accessToken, cache: "no-store" })
      .then(({ data }) => {
        if (cancelled) return;
        setSavedAddresses(data);
        if (data[0]) {
          setSelectedAddress(data[0]);
          setPinInput((prev) => prev || data[0].pincode);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [checkout, customer]);

  async function runQuote(nextPin: string, nextCoupon: string) {
    const reqId = ++quoteSeqRef.current;
    setPinCode(nextPin);
    setCouponCode(nextCoupon);
    setBusy(true);
    setQuote(null);
    setMessage("");
    setPayMessage("");
    try {
      const { data } = await post<Quote>("/checkout/quote", {
        items: cart.map(({ variantId, quantity }) => ({ variantId, quantity })),
        pinCode: nextPin,
        couponCode: nextCoupon || undefined,
      });
      if (reqId !== quoteSeqRef.current) return;
      setQuote(data);
      if (!data.serviceable) setMessage("Delivery is unavailable for this PIN code.");
    } catch (error) {
      if (reqId !== quoteSeqRef.current) return;
      setMessage(isDemoOnly ? "Live quotes are unavailable for this product preview. Your cart still shows the illustrative subtotal." : errorMessage(error));
    } finally {
      if (reqId === quoteSeqRef.current) setBusy(false);
    }
  }

  useEffect(() => {
    if (!checkout || !cartReady || cart.length === 0 || isDemoOnly) return;
    const trimmedPin = pinInput.trim();
    if (!/^[1-9]\d{5}$/.test(trimmedPin)) return;
    const trimmedCoupon = couponInput.trim();
    if (quote && pinCode === trimmedPin && couponCode === trimmedCoupon) return;
    const timer = window.setTimeout(() => {
      void runQuote(trimmedPin, trimmedCoupon);
    }, 250);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkout, cartReady, cart.length, isDemoOnly, pinInput, couponInput]);

  async function submitQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextPin = String(form.get("pinCode") || pinInput).trim();
    const nextCoupon = String(form.get("couponCode") || couponInput).trim();
    setPinInput(nextPin);
    setCouponInput(nextCoupon);
    await runQuote(nextPin, nextCoupon);
  }

  async function placeOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!quote || !canPay || paying) return;

    const form = new FormData(event.currentTarget);
    const shippingAddress = {
      name: String(form.get("name") || "").trim(),
      phone: String(form.get("phone") || "").trim(),
      line1: String(form.get("line1") || "").trim(),
      ...(String(form.get("line2") || "").trim() ? { line2: String(form.get("line2") || "").trim() } : {}),
      city: String(form.get("city") || "").trim(),
      state: String(form.get("state") || "").trim(),
      pincode: String(form.get("pincode") || pinCode).trim(),
    };
    const guestEmail = customer ? undefined : String(form.get("guestEmail") || "").trim();

    setPaying(true);
    setPayMessage("");
    try {
      const scriptLoaded = await loadRazorpayScript();
      if (!scriptLoaded || !window.Razorpay) {
        throw new Error("Could not load Razorpay checkout. Check your connection and try again.");
      }

      const request = {
        items: cart.map(({ variantId, quantity }) => ({ variantId, quantity })),
        shippingAddress,
        expectedTotalPaise: quote.totalPaise,
        ...(guestEmail ? { guestEmail } : {}),
        ...(couponCode ? { couponCode } : {}),
      };
      const details = JSON.stringify([customer?.user.id, request]);
      if (details !== idempotencyRef.current.details) {
        const key = crypto.randomUUID?.() ?? `pc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        idempotencyRef.current = { details, key };
      }
      const { data: session } = await post<CheckoutSessionResponse>("/checkout/session", {
        ...request, idempotencyKey: idempotencyRef.current.key,
      }, customer?.accessToken);

      const rzp = new window.Razorpay({
        key: session.keyId,
        amount: session.amountPaise,
        currency: session.currency,
        name: "PureCap",
        description: `Order ${session.reference}`,
        order_id: session.razorpayOrderId,
        prefill: session.prefill,
        theme: { color: "#1f3c2f" },
        modal: {
          ondismiss: () => {
            setPaying(false);
            setPayMessage("Payment window closed before completion. Your stock reservation will auto-expire if unpaid.");
          },
        },
        handler: async (rzpResponse: RazorpaySuccess) => {
          try {
            const { data: verified } = await post<VerifiedOrder>("/checkout/verify", {
              orderId: session.orderId,
              razorpayOrderId: rzpResponse.razorpay_order_id,
              razorpayPaymentId: rzpResponse.razorpay_payment_id,
              razorpaySignature: rzpResponse.razorpay_signature,
            });
            if (checkoutResult(verified).paid) clearCart();
            setConfirmed(verified);
            setPayMessage("");
          } catch (verifyErr) {
            setPayMessage(errorMessage(verifyErr));
          } finally {
            setPaying(false);
          }
        },
      });

      rzp.on("payment.failed", (failed) => {
        idempotencyRef.current = { details: "", key: "" };
        setPaying(false);
        setPayMessage(failed?.error?.description || "Payment failed. You can retry with another payment method.");
      });
      rzp.open();
    } catch (error) {
      setPayMessage(errorMessage(error));
      setPaying(false);
    }
  }

  if (checkout && confirmed) {
    const outcome = checkoutResult(confirmed);
    return (
      <section className="small-container page-section">
        <div className="panel form-panel">
          <span className="workspace-icon" aria-hidden="true"><CheckCircle2 size={26} /></span>
          <p className="eyebrow" style={{ marginTop: "12px" }}>{outcome.paid ? "PAYMENT RECEIVED" : "ORDER STATUS"}</p>
          <h1>{outcome.title}</h1>
          <p>
            Order reference <strong>{confirmed.reference}</strong>. {outcome.detail}
          </p>
          <div className="button-row" style={{ marginTop: "20px" }}>
            {customer ? (
              <Link className="button" href={`/account/orders/${confirmed.orderId}`}>
                View order details <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ) : confirmed.trackingToken ? (
              <Link className="button" href={`/track/${encodeURIComponent(confirmed.trackingToken)}`}>
                Track your order <ArrowRight size={16} aria-hidden="true" />
              </Link>
            ) : (
              <Link className="button" href="/track">
                Track your order <ArrowRight size={16} aria-hidden="true" />
              </Link>
            )}
            <Link className="text-link" href="/shop">Continue shopping</Link>
          </div>
        </div>
      </section>
    );
  }

  const canPay = Boolean(quote?.serviceable && quote.paymentsEnabled && !isDemoOnly &&
    !busy && pinCode === pinInput.trim() && couponCode === couponInput.trim());

  return <section className="container page-section">
    <div className="page-intro"><p className="eyebrow">PURECAP STORE</p><h1>{checkout ? "Checkout" : "Your cart"}</h1><p>{checkout ? "Check delivery availability, confirm your address, and pay securely via Razorpay." : "Review the items you’ve added."}</p></div>
    {!cartReady ? <p role="status">Loading cart…</p> : cart.length === 0 ? <div className="empty"><ShoppingBag size={28} /><h2>Your cart is empty</h2><Link className="button" href="/shop">Browse the collection <ArrowRight size={16} /></Link></div> :
      <div className="two-columns">
        {checkout ? <section className="panel"><h2>1. Delivery quote</h2><p>Enter your six-digit PIN code to verify serviceability and calculate shipping.</p>
          <form className="stack-form" onSubmit={submitQuote}>
            <label>Delivery PIN code<input name="pinCode" inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} value={pinInput} onChange={(e) => { setPinInput(e.target.value); setQuote(null); setMessage(""); setPayMessage(""); }} placeholder="Six digits (e.g. 560001)" required /></label>
            <label>Coupon code <input name="couponCode" autoComplete="off" maxLength={32} value={couponInput} onChange={(e) => { setCouponInput(e.target.value); setQuote(null); setMessage(""); setPayMessage(""); }} placeholder="Optional" /></label>
            <button className="button secondary" disabled={busy}>{busy ? "Checking…" : "Check delivery and total"}</button>
            <p role="status" className="form-status">{message}</p>
          </form>
          {quote?.serviceable && <p className="notice">Standard delivery is available for PIN {pinCode}.</p>}

          <hr className="separator" />
          <h2>2. Shipping details &amp; payment</h2>
          {savedAddresses.length > 0 && (
            <label style={{ display: "grid", gap: "6px", marginBottom: "12px", fontWeight: 600, fontSize: "13px" }}>
              Use saved address
              <select
                value={selectedAddress?.id ?? ""}
                onChange={(e) => {
                  const nextAddr = savedAddresses.find((a) => a.id === e.target.value) ?? null;
                  setSelectedAddress(nextAddr);
                  if (nextAddr?.pincode) {
                    setPinInput(nextAddr.pincode);
                    setQuote(null);
                  }
                }}
              >
                {savedAddresses.map((addr) => (
                  <option key={addr.id} value={addr.id}>
                    {addr.name} · {addr.line1}, {addr.city} {addr.pincode}
                  </option>
                ))}
              </select>
            </label>
          )}
          <form id="checkout-pay-form" key={selectedAddress?.id ?? "guest"} className="stack-form" onSubmit={placeOrder}>
            {!customer && (
              <label>Email for order updates<input name="guestEmail" type="email" autoComplete="email" required /></label>
            )}
            <label>Recipient name<input name="name" defaultValue={selectedAddress?.name ?? customer?.user.name ?? ""} autoComplete="shipping name" maxLength={100} required /></label>
            <label>Mobile phone<input name="phone" type="tel" defaultValue={selectedAddress?.phone ?? ""} autoComplete="shipping tel" minLength={6} maxLength={20} required /></label>
            <label>Street address<input name="line1" defaultValue={selectedAddress?.line1 ?? ""} autoComplete="shipping address-line1" maxLength={200} required /></label>
            <label>Apartment / landmark (optional)<input name="line2" defaultValue={selectedAddress?.line2 ?? ""} autoComplete="shipping address-line2" maxLength={200} /></label>
            <div className="address-preview" style={{ marginBlock: 0 }}>
              <label>City<input name="city" defaultValue={selectedAddress?.city ?? ""} autoComplete="shipping address-level2" maxLength={100} required /></label>
              <label>State<input name="state" defaultValue={selectedAddress?.state ?? ""} autoComplete="shipping address-level1" maxLength={100} required /></label>
            </div>
            <input type="hidden" name="pincode" value={pinInput || pinCode || selectedAddress?.pincode || ""} />
          </form>
          <Link href="/cart" className="text-link">Back to cart</Link>
        </section> : <section className="panel cart-items" aria-label="Cart items">{cart.map((item) => <article className="cart-row" key={item.variantId}>
          <ProductVisual color={item.colorCode} studioBottle={true} />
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
            {quote?.serviceable && <div><dt>Order total</dt><dd><strong>{money(quote.totalPaise, currency)}</strong></dd></div>}
          </dl>
          <div className="stack-form">
            {checkout ? (
              isDemoOnly ? (
                <>
                  <p className="notice"><LockKeyhole size={17} /> Preview catalog items cannot be purchased. Seed or select live store products.</p>
                  <button className="button" disabled>Pay &amp; place order</button>
                </>
              ) : quote && !quote.paymentsEnabled ? (
                <>
                  <p className="notice"><LockKeyhole size={17} /> Online payments are unavailable on this server.</p>
                  <button className="button" disabled>Pay &amp; place order</button>
                </>
              ) : (
                <>
                  <p className="notice">
                    <ShieldCheck size={17} />
                    {!canPay ? "Check your delivery PIN code first to unlock payment." :
                      quote?.testMode ? "Razorpay test mode. Use test payment details only. No money will be charged." :
                      "Secured by Razorpay (UPI, Cards, Netbanking)."}
                  </p>
                  <button className="button" type="submit" form="checkout-pay-form" disabled={!canPay || paying}>
                    {paying ? "Opening Razorpay…" : quote?.serviceable ? `${quote.testMode ? "Test payment" : "Pay"} ${money(quote.totalPaise, currency)}` : "Pay & place order"}
                  </button>
                  {payMessage && <p role="status" className="form-status">{payMessage}</p>}
                </>
              )
            ) : (
              <Link href="/checkout" className="button">Review checkout <ArrowRight size={16} /></Link>
            )}
          </div>
        </aside>
      </div>}
  </section>;
}
