"use client";

export default function GlobalError({ reset }: { reset: () => void }) {
  return <html lang="en"><body>
    <main>
      <h1>PureCap couldn’t load this page</h1>
      <button type="button" onClick={() => reset()}>Try again</button>
    </main>
  </body></html>;
}
