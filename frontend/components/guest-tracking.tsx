"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { errorMessage, post } from "@/lib/api";
import { useResource } from "@/lib/resource";
import { OrderSummary, type Order } from "./order-details";

export function GuestTracking({ token }: { token?: string }) {
  const result = useResource<Order>(token ? `/orders/track/${encodeURIComponent(token)}` : null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  async function requestLink(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setBusy(true);
    try {
      await post("/orders/track/request", Object.fromEntries(new FormData(event.currentTarget)));
      setMessage("If the order matches, we'll send a tracking link.");
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <section className="small-container page-section"><div className="panel form-panel">
    <h1>Track an order</h1>
    {token ? <>
      {result.loading && <p role="status">Loading shipment status…</p>}
      {result.error && <p className="notice" role="status">{result.error}</p>}
      {result.data && <OrderSummary order={result.data} />}
    </> : <form method="post" className="stack-form" onSubmit={requestLink}>
      <p>Enter the reference and email from your order to request a private tracking link.</p>
      <label>Order reference<input name="reference" required maxLength={80} /></label>
      <label>Email<input type="email" name="email" required autoComplete="email" /></label>
      <button className="button" disabled={busy}>Request tracking link</button>
      <p className="form-status" role="status">{message}</p>
    </form>}
    <Link className="text-link" href="/account/orders">View your account orders</Link>
  </div></section>;
}
