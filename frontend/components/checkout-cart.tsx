"use client";

import Link from "next/link";
import { ArrowLeft, ArrowRight, CheckCircle2, ChevronRight, Clock, LockKeyhole, Minus, Plus, ShieldCheck, ShoppingBag } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent, type ReactNode } from "react";
import { api, errorMessage, post } from "@/lib/api";
import { checkoutResult } from "@/lib/order-status";
import { trackOrder } from "@/lib/measurement";
import { money } from "@/lib/catalog";
import { editions, finishFruit, FloatingFruit } from "./studio-fruit";
import { Wordmark } from "./shell";
import { useStore, type CartLine } from "./store-state";

function PurchaseStudio({ checkout, children }: { checkout: boolean; children: ReactNode }) {
  const { cart, customer } = useStore();
  const first = cart[0];
  const edition = editions.find(({ name }) => first?.slug === "purecap-" + name.toLowerCase()) ?? editions[0];
  const fruit = finishFruit(first?.color ?? "", edition.fruit);
  const count = cart.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <div className="pc-studio pc-purchase" style={{ "--pc-finish": first?.colorCode ?? edition.color, "--pc-direction": 1 } as CSSProperties}>
      <div className="purchase-stage">
        <div className="purchase-scenery"><FloatingFruit fruit={fruit} /></div>
        <header className="purchase-nav">
          <Wordmark />
          <nav aria-label="Shopping steps">
            <Link href="/shop">Shop</Link><ChevronRight aria-hidden size={15} />
            <Link href="/cart" aria-current={checkout ? undefined : "page"}>Cart{count > 0 && ` (${count})`}</Link>
            <ChevronRight aria-hidden size={15} />
            {checkout || count ? <Link href="/checkout" aria-current={checkout ? "page" : undefined}>Checkout</Link> : <span>Checkout</span>}
          </nav>
          <div className="pc-actions">
            <Link href="/help">Help</Link>
            <Link href={customer ? "/account" : "/login"}>{customer ? "Account" : "Sign in"}</Link>
          </div>
        </header>
        <main id="main">{children}</main>
      </div>
      <footer className="pc-footer">
        <Link href="/shop">Shop all</Link>
        <Link href="/shipping-returns">Shipping &amp; returns</Link>
        <Link href="/track">Track order</Link>
        <Link href="/contact">Contact</Link>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </div>
  );
}

function BottleThumbnail({ item }: { item: CartLine }) {
  return <span aria-hidden="true" className="purchase-bottle" style={{ "--finish": item.colorCode } as CSSProperties}>
    <span className="pc-sample" />
  </span>;
}

type Quote = {
  subtotalPaise: number;
  shippingPaise: number;
  totalPaise: number;
  discountPaise?: number;
  currency: string;
  serviceable: boolean;
  paymentsEnabled: boolean;
  testMode: boolean;
  isolated?: boolean;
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
  isolated?: boolean;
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
  isolated?: boolean;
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
  const debounce = useRef<number | undefined>(undefined);
  const payment = useRef<AbortController | null>(null);
  const cartKey = JSON.stringify(cart.map(({ variantId, quantity, pricePaise }) => [variantId, quantity, pricePaise]));
  const quotedCart = useRef("");

  useEffect(() => {
    setSelectedAddress(null);
    setSavedAddresses([]);
    setQuote(null);
    setPinInput("");
    setConfirmed(null);
    setPaying(false);
    return () => {
      payment.current?.abort();
      quoteSeqRef.current++;
    };
  }, [customer?.user.id]);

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
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [checkout, customer]);

  async function runQuote(nextPin: string, nextCoupon: string) {
    const reqId = ++quoteSeqRef.current;
    quotedCart.current = cartKey;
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
    quoteSeqRef.current++;
    setBusy(false);
    if (quotedCart.current !== cartKey) setQuote(null);
    if (!checkout || !cartReady || cart.length === 0 || isDemoOnly) return;
    const trimmedPin = pinInput.trim();
    if (!/^[1-9]\d{5}$/.test(trimmedPin)) return;
    const trimmedCoupon = couponInput.trim();
    if (quotedCart.current === cartKey && quote && pinCode === trimmedPin && couponCode === trimmedCoupon) return;
    debounce.current = window.setTimeout(() => {
      void runQuote(trimmedPin, trimmedCoupon);
    }, 250);
    return () => window.clearTimeout(debounce.current);
  }, [checkout, cartReady, cartKey, isDemoOnly, pinInput, couponInput]);

  async function submitQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextPin = String(form.get("pinCode") || pinInput).trim();
    const nextCoupon = String(form.get("couponCode") || couponInput).trim();
    window.clearTimeout(debounce.current);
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

    payment.current?.abort();
    const controller = new AbortController();
    payment.current = controller;
    const { signal } = controller;
    setPaying(true);
    setPayMessage("");
    try {
      const scriptLoaded = await loadRazorpayScript();
      if (signal.aborted) return;
      if (!scriptLoaded || !window.Razorpay) {
        throw new Error("Could not load Razorpay checkout. Check your connection and try again.");
      }

      const request = {
        items: cart.map(({ variantId, quantity }) => ({ variantId, quantity })),
        ...(quote.isolated ? { pinCode } : { shippingAddress, guestEmail }),
        expectedTotalPaise: quote.totalPaise,
        ...(couponCode ? { couponCode } : {}),
      };
      const details = JSON.stringify([customer?.user.id, request]);
      if (details !== idempotencyRef.current.details) {
        const key = crypto.randomUUID?.() ?? `pc-${Date.now()}-${Math.random().toString(36).slice(2)}`;
        idempotencyRef.current = { details, key };
      }
      const { data: session } = await post<CheckoutSessionResponse>("/checkout/session", {
        ...request, idempotencyKey: idempotencyRef.current.key,
      }, customer?.accessToken, signal);
      if (signal.aborted) return;

      if (!/^rzp_test_[A-Za-z0-9]+$/.test(session.keyId) || Boolean(quote.isolated) !== Boolean(session.isolated) ||
          session.amountPaise !== quote.totalPaise || session.currency !== "INR" ||
          !/^order_[a-zA-Z0-9_-]{1,154}$/.test(session.razorpayOrderId)) {
        throw new Error("Test checkout is unavailable. Refresh the page and try again.");
      }
      const measure = (event: "begin_checkout" | "purchase") => {
        if (!session.keyId.startsWith("rzp_test_")) {
          trackOrder(event, session.orderId, session.currency, session.amountPaise, quote.shippingPaise, cart);
        }
      };
      const rzp = new window.Razorpay({
        key: session.keyId,
        amount: session.amountPaise,
        currency: session.currency,
        name: "PureCap",
        description: session.isolated ? "PureCap test payment" : `Order ${session.reference}`,
        order_id: session.razorpayOrderId,
        prefill: session.prefill,
        theme: { color: "#1f3c2f" },
        modal: {
          ondismiss: () => {
            if (signal.aborted) return;
            setPaying(false);
            setPayMessage(session.isolated ? "Test payment closed. No order was placed." :
              "Payment window closed before completion. Your stock reservation will auto-expire if unpaid.");
          },
        },
        handler: async (rzpResponse: RazorpaySuccess) => {
          if (signal.aborted) return;
          try {
            if (rzpResponse.razorpay_order_id !== session.razorpayOrderId) {
              throw new Error("The payment does not match this test session.");
            }
            const verify = () => post<VerifiedOrder>("/checkout/verify", {
              orderId: session.orderId,
              razorpayOrderId: rzpResponse.razorpay_order_id,
              razorpayPaymentId: rzpResponse.razorpay_payment_id,
              razorpaySignature: rzpResponse.razorpay_signature,
            }, undefined, signal);
            let { data: verified } = await verify();
            for (let attempt = 0; verified.isolated && verified.paymentStatus === "pending" && attempt < 4; attempt++) {
              await new Promise<void>(resolve => {
                const timer = window.setTimeout(resolve, 1500);
                signal.addEventListener("abort", () => { window.clearTimeout(timer); resolve(); }, { once: true });
              });
              if (signal.aborted) return;
              verified = (await verify()).data;
            }
            if (signal.aborted) return;
            if (Boolean(verified.isolated) !== Boolean(session.isolated) || verified.reference !== session.reference) {
              throw new Error("The payment confirmation does not match this test session.");
            }
            if (verified.isolated) {
              idempotencyRef.current = { details: "", key: "" };
            } else if (checkoutResult(verified).paid) {
              measure("purchase");
              clearCart();
            }
            setConfirmed(verified);
            setPayMessage("");
          } catch (verifyErr) {
            if (!signal.aborted) setPayMessage(errorMessage(verifyErr));
          } finally {
            if (!signal.aborted) setPaying(false);
          }
        },
      });

      rzp.on("payment.failed", (failed) => {
        if (signal.aborted) return;
        setPayMessage(failed?.error?.description || "Payment failed. You can retry with another payment method.");
      });
      rzp.open();
      measure("begin_checkout");
    } catch (error) {
      if (signal.aborted) return;
      setPayMessage(errorMessage(error));
      setPaying(false);
    }
  }

  if (checkout && confirmed) {
    if (confirmed.isolated) {
      const paid = confirmed.paymentStatus === "paid";
      return <PurchaseStudio checkout>
        <div className="purchase-card purchase-result" role="status">
          {paid ? <CheckCircle2 size={32} /> : <Clock size={32} />}
          <p className="eyebrow">RAZORPAY TEST MODE</p>
          <h1>{paid ? "Test payment successful" : "Test payment pending"}</h1>
          <p>{paid ? "Razorpay confirmed the test payment." : "Razorpay has not confirmed capture yet."} No money was charged and nothing will ship.</p>
          <p>Test reference <strong>{confirmed.reference}</strong></p>
          <div className="button-row">
            <Link className="button" href="/shop">Continue shopping</Link>
            <Link className="text-link" href="/cart">Back to cart</Link>
          </div>
        </div>
      </PurchaseStudio>;
    }
    const outcome = checkoutResult(confirmed);
    return (
      <PurchaseStudio checkout>
        <div className="purchase-card purchase-result">
          {outcome.paid ? <CheckCircle2 size={32} /> : <Clock size={32} />}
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
              <Link className="button" href={`/track#token=${encodeURIComponent(confirmed.trackingToken)}`}>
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
      </PurchaseStudio>
    );
  }

  const canPay = Boolean(quotedCart.current === cartKey && quote?.serviceable && quote.paymentsEnabled && quote.testMode === true && !isDemoOnly &&
    !busy && pinCode === pinInput.trim() && couponCode === couponInput.trim());

  return <PurchaseStudio checkout={checkout}>
    {!cartReady ? <p className="purchase-loading" role="status">Loading cart…</p> : cart.length === 0 ? (
      <section className="purchase-empty">
        <ShoppingBag size={40} strokeWidth={1.4} aria-hidden />
        <h1>Your cart is empty</h1>
        {cartIssue && <p role="status">{cartIssue}</p>}
        <Link className="pc-pill" href="/shop">Browse the collection <ArrowRight size={16} /></Link>
      </section>
    ) : <>
      <h1>{checkout ? "Checkout" : "Your cart"}</h1>
      <div className="purchase-grid">
        {checkout ? <section className="purchase-card purchase-delivery"><h2>Delivery</h2><p>Enter your PIN code to check availability and shipping costs.</p>
          <form method="post" className="purchase-fields" onSubmit={submitQuote}>
            <label>Delivery PIN code<input name="pinCode" inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" maxLength={6} value={pinInput} onChange={(e) => { setPinInput(e.target.value); setQuote(null); setMessage(""); setPayMessage(""); }} placeholder="6-digit PIN" required /></label>
            <label>Coupon code <input name="couponCode" autoComplete="off" maxLength={32} value={couponInput} onChange={(e) => { setCouponInput(e.target.value); setQuote(null); setMessage(""); setPayMessage(""); }} placeholder="Optional" /></label>
            <button className="button secondary field-wide" disabled={busy}>{busy ? "Checking…" : "Check delivery and total"}</button>
            <p role="status" className="form-status">{message}</p>
          </form>
          {quote?.serviceable && <p className="notice">Standard delivery is available for PIN {pinCode}.</p>}

          <hr />
          {quote?.isolated ? <form method="post" id="checkout-pay-form" onSubmit={placeOrder}>
            <h2>Try Razorpay</h2>
            <p>Use Netbanking and choose a bank, then select Success or Failure on the test page. No shipping address or real banking details are needed.</p>
            <p className="notice">This test leaves your cart unchanged. No order will ship.</p>
          </form> : quote && !quote.isolated ? <>
          <h2>Shipping details</h2>
          {savedAddresses.length > 0 && (
            <label className="saved-address">
              Use saved address
              <select
                value={selectedAddress?.id ?? ""}
                onChange={(e) => {
                  const nextAddr = savedAddresses.find((a) => a.id === e.target.value) ?? null;
                  setSelectedAddress(nextAddr);
                  if (nextAddr?.pincode && nextAddr.pincode !== pinInput) {
                    setPinInput(nextAddr.pincode);
                    setQuote(null);
                  }
                }}
              >
                <option value="">Enter an address manually</option>
                {savedAddresses.map((addr) => (
                  <option key={addr.id} value={addr.id}>
                    {addr.name} · {addr.line1}, {addr.city} {addr.pincode}
                  </option>
                ))}
              </select>
            </label>
          )}
          <form method="post" id="checkout-pay-form" key={[customer?.user.id, selectedAddress?.id].join(":")} className="purchase-fields" onSubmit={placeOrder}>
            {!customer && (
              <label className="field-wide">Email for order updates<input name="guestEmail" type="email" autoComplete="email" required /></label>
            )}
            <label>Recipient name<input name="name" defaultValue={selectedAddress?.name ?? customer?.user.name ?? ""} autoComplete="shipping name" maxLength={100} required /></label>
            <label>Mobile phone<input name="phone" type="tel" defaultValue={selectedAddress?.phone ?? ""} autoComplete="shipping tel" minLength={6} maxLength={20} required /></label>
            <label className="field-wide">Street address<input name="line1" defaultValue={selectedAddress?.line1 ?? ""} autoComplete="shipping address-line1" maxLength={200} required /></label>
            <label className="field-wide">Apartment / landmark (optional)<input name="line2" defaultValue={selectedAddress?.line2 ?? ""} autoComplete="shipping address-line2" maxLength={200} /></label>
              <label>City<input name="city" defaultValue={selectedAddress?.city ?? ""} autoComplete="shipping address-level2" maxLength={100} required /></label>
              <label>State<input name="state" defaultValue={selectedAddress?.state ?? ""} autoComplete="shipping address-level1" maxLength={100} required /></label>
            <input type="hidden" name="pincode" value={pinInput || pinCode || selectedAddress?.pincode || ""} />
          </form>
          </> : null}
          <Link href="/cart" className="purchase-back"><ArrowLeft size={16} /> Back to cart</Link>
        </section> : <section className="purchase-card purchase-items" aria-label="Cart items">{cart.map((item) => <article className="purchase-item" key={item.variantId}>
          <BottleThumbnail item={item} />
          <div>
            <h2><Link href={`/products/${item.slug}?variant=${encodeURIComponent(item.variantId)}`}>{item.title}</Link></h2>
            <p>{item.capacityMl} mL · {item.color}{item.isDemo && " · Preview"}</p>
          </div>
          <strong>{money(item.quantity * item.pricePaise, item.currency)}</strong>
          <div className="qty"><button aria-label={`Decrease ${item.title} quantity`} onClick={() => updateQuantity(item, item.quantity - 1)}><Minus size={14} /></button><output aria-label="Quantity">{item.quantity}</output><button aria-label={`Increase ${item.title} quantity`} disabled={item.quantity >= item.limit} onClick={() => updateQuantity(item, item.quantity + 1)}><Plus size={14} /></button></div>
          <button className="purchase-remove" aria-label={`Remove ${item.title}`} onClick={() => updateQuantity(item, 0)}>Remove</button>
        </article>)}{cartIssue && <p role="status" className="notice">{cartIssue}</p>}
          <Link href="/shop" className="purchase-back"><ArrowLeft size={16} /> Continue shopping</Link>
        </section>}
        <aside className="purchase-card purchase-summary">
          <h2>Order summary</h2>
          {checkout && cart.map((item) => <div className="purchase-line" key={item.variantId}>
            <BottleThumbnail item={item} />
            <div>{item.title} × {item.quantity}<p>{item.capacityMl} mL · {item.color}</p></div>
            <strong>{money(item.quantity * item.pricePaise, item.currency)}</strong>
          </div>)}
          <dl className="purchase-totals">
            <div><dt>Subtotal</dt><dd>{money(quote?.subtotalPaise ?? subtotal, currency)}</dd></div>
            {typeof quote?.discountPaise === "number" && quote.discountPaise > 0 && <div><dt>Discount</dt><dd>−{money(quote.discountPaise, currency)}</dd></div>}
            <div><dt>Shipping</dt><dd>{quote?.serviceable ? money(quote.shippingPaise, currency) : checkout ? "Check PIN code" : "Calculated at checkout"}</dd></div>
            {quote?.serviceable && <div><dt>Order total</dt><dd><strong>{money(quote.totalPaise, currency)}</strong></dd></div>}
          </dl>
          <div className="stack-form">
            {checkout ? (
              isDemoOnly ? (
                <>
                  <p className="notice"><LockKeyhole size={17} /> Preview catalog items cannot be purchased. Seed or select live store products.</p>
                  <button className="button" disabled>Pay &amp; place order</button>
                </>
              ) : quote && (!quote.paymentsEnabled || quote.testMode !== true) ? (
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
              <Link href="/checkout" className="button">Continue to checkout <ArrowRight size={16} /></Link>
            )}
          </div>
        </aside>
      </div>
    </>}
  </PurchaseStudio>;
}
