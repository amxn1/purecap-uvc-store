"use client";

import { useStore } from "./store-state";
import { ArrowRight } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { errorMessage, post } from "@/lib/api";

export function Subscribe({ unsubscribe = false }: { unsubscribe?: boolean }) {
  const { customer } = useStore();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [urlToken, setUrlToken] = useState("");

  useEffect(() => {
    if (!unsubscribe) return;
    const token = new URLSearchParams(window.location.search).get("token")?.trim() || "";
    if (token) setUrlToken(token);
  }, [unsubscribe]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    setMessage("");
    try {
      if (unsubscribe) {
        const token = String(fields.get("token") || "").trim();
        const email = String(fields.get("email") || "").trim();
        await post("/newsletter/unsubscribe", token ? { token } : { email }, token ? undefined : customer?.accessToken);
        setMessage("Your preference has been updated.");
      } else {
        await post("/newsletter/subscribe", { email: String(fields.get("email") || "").trim(), consent: fields.get("consent") === "on" });
        setMessage("Thanks. Your subscription is recorded.");
      }
      form.reset();
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }
  return <form method="post" className="subscribe" onSubmit={submit}>
    {unsubscribe ? (
      urlToken
        ? <label>Unsubscribe token<input name="token" value={urlToken} onChange={(e) => setUrlToken(e.target.value)} required /></label>
        : <label>Email address<input aria-label="Email address" type="email" name="email" placeholder="you@example.com" required /></label>
    ) : <div className="inline-input"><input aria-label="Email address" type="email" name="email" placeholder="Email address" required /><button type="submit" aria-label="Subscribe" disabled={busy}><ArrowRight size={18} /></button></div>}
    {!unsubscribe && <label className="checkbox"><input name="consent" type="checkbox" required /> Send me product updates.</label>}
    {unsubscribe && <button className="button" disabled={busy}>Unsubscribe</button>}
    {message && <p role="status" className="form-status">{message}</p>}
  </form>;
}
