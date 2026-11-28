"use client";

import { ArrowRight } from "lucide-react";
import { useState, type FormEvent } from "react";
import { errorMessage, post } from "@/lib/api";

export function Subscribe({ unsubscribe = false }: { unsubscribe?: boolean }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await post(`/newsletter/${unsubscribe ? "unsubscribe" : "subscribe"}`, { email: fields.get("email"), consent: !unsubscribe, token: fields.get("token") || undefined });
      setMessage(unsubscribe ? "Your preference has been updated." : "Thanks. Your subscription is recorded.");
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <form className="subscribe" onSubmit={submit}>
    {unsubscribe ? <label>Unsubscribe token<input name="token" required /></label> : <div className="inline-input"><input aria-label="Email address" type="email" name="email" placeholder="Email address" required /><button type="submit" aria-label="Subscribe" disabled={busy}><ArrowRight size={18} /></button></div>}
    {!unsubscribe && <label className="checkbox"><input name="consent" type="checkbox" required /> Send me product updates.</label>}
    {unsubscribe && <button className="button" disabled={busy}>Unsubscribe</button>}
    {message && <p role="status" className="form-status">{message}</p>}
  </form>;
}
