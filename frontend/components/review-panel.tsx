"use client";

import Link from "next/link";
import { MessageCircle, Star } from "lucide-react";
import { useState, type FormEvent } from "react";
import { errorMessage, post } from "@/lib/api";
import type { Product, Review } from "@/lib/catalog";
import { useStore } from "./store-state";

export function ReviewPanel({ product, reviews }: { product: Product; reviews: Review[] }) {
  const { customer } = useStore();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const average = reviews.length ? reviews.reduce((sum, item) => sum + item.rating, 0) / reviews.length : 0;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!customer) return;
    const form = event.currentTarget;
    const fields = new FormData(form);
    setBusy(true);
    try {
      await post(`/products/${product.slug}/reviews`, { rating: Number(fields.get("rating")), text: fields.get("text") }, customer.accessToken);
      setMessage("Review sent for moderation.");
      form.reset();
    } catch (error) { setMessage(errorMessage(error)); }
    finally { setBusy(false); }
  }

  return <section className="panel reviews commerce-detail-panel">
    <h2><MessageCircle size={22} aria-hidden="true" /> Customer reviews</h2>
    {reviews.length ? <>
      <p className="review-average"><Star size={17} fill="currentColor" aria-hidden="true" /> {average.toFixed(1)} out of 5 · {reviews.length} displayed {reviews.length === 1 ? "review" : "reviews"}</p>
      <ul className="review-list">
        {reviews.map((review, index) => <li key={review.id ?? index}>
          <div><strong>{review.title || review.authorName || "Customer"}</strong><span><Star size={15} fill="currentColor" aria-hidden="true" /> {review.rating} / 5</span></div>
          <p>{review.text || review.body}</p>
        </li>)}
      </ul>
    </> : <p className="muted">No published reviews yet.</p>}
    {!product.isDemo && (customer ? <details>
      <summary>Write a review</summary>
      <p>Reviews are available after delivery of an eligible order.</p>
      <form method="post" className="stack-form" onSubmit={submit}>
        <label>Rating<select name="rating" required defaultValue=""><option value="" disabled>Choose a rating</option>{[5, 4, 3, 2, 1].map((rating) => <option key={rating}>{rating}</option>)}</select></label>
        <label>Your review<textarea name="text" rows={4} required maxLength={1800} /></label>
        <button className="button" disabled={busy}>Submit for review</button>
        <p role="status">{message}</p>
      </form>
    </details> : <Link className="text-link" href="/login">Sign in to write a review</Link>)}
  </section>;
}
