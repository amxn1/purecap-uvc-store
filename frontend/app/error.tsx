"use client";

import Link from "next/link";

export default function PageError({ retry }: { retry: () => void }) {
  return <section className="container page-section">
    <div className="empty" role="alert">
      <h1>We couldn’t load this page</h1>
      <p>Try again in a moment. If you just paid, check your orders before placing another order.</p>
      <div className="button-row">
        <button type="button" className="button" onClick={retry}>Try again</button>
        <Link className="text-link" href="/account/orders">View orders</Link>
        <Link className="text-link" href="/">Back to PureCap</Link>
      </div>
    </div>
  </section>;
}
