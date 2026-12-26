import { siteUrl } from "@/lib/api-base";
import { apiBaseUrl } from "./lib/api-base";
import { NextResponse, type NextRequest } from "next/server";
import { pagePolicy } from "./lib/content-policy";

const SITE = siteUrl();

const STATIC_MARKDOWN: Record<string, string> = {
  "/": `# PureCap — Vacuum-Insulated UV-C Water Bottle (India)

A bottle concept for already potable plain drinking water with an insulated steel body, a removable gasket and a manual closed-cap UV-C cycle.

- **Canonical URL:** ${SITE}
- **Shop Collection:** ${SITE}/shop
- **Agent Guide:** ${SITE}/llms.txt
- **Sitemap:** ${SITE}/sitemap.xml

## Illustrative product lineup (INR)

| Bottle | Capacity | Color | Price | URL |
| --- | --- | --- | --- | --- |
| PureCap Mini | 350 mL | Yellow | ₹2,299 | ${SITE}/products/purecap-mini |
| PureCap Go | 500 mL | Rose | ₹2,699 | ${SITE}/products/purecap-go |
| PureCap One | 500 mL | Forest | ₹2,999 | ${SITE}/products/purecap-one |
| PureCap Pro | 750 mL | Slate | ₹3,499 | ${SITE}/products/purecap-pro |

## Frequently Asked Questions

- **How does PureCap work?** Fill with already potable plain water, close the UV-C cap completely, and press once to start the closed-cap cycle.
- **Has the design been tested?** Finished-product safety and performance verification are pending.
- **Are spare parts available?** Contact support for compatibility and availability.
`,
  "/about": `# About PureCap

PureCap is an India-first hydration brand based in Bengaluru pairing vacuum-insulated stainless steel with a serviceable, closed-cap UV-C lid.

- **Closed-cap design** — Manual operation with the cap fully closed. Safety testing is pending.
- **Built to wash and repair:** Hand-removable silicone gasket and modular replacement caps.
- **Support:** support@purecap.store · ${SITE}/contact
`,
  "/contact": `# Contact PureCap

- **Support Email:** support@purecap.store
- **Hours:** Monday–Saturday, 10:00 AM – 6:30 PM IST (Bengaluru, Karnataka, India)
- **Order Tracking:** ${SITE}/track
- **Help & FAQ:** ${SITE}/help
`,
  "/how-it-works": `# How the PureCap UV-C Cycle Works

1. **Fill:** Add cool or room-temperature plain drinking water from an already potable source (home RO or filtered dispenser).
2. **Close the cap** completely. Follow the instructions for your model.
3. **Wash regularly** including the removable silicone gasket.
`,
  "/care": `# Care and Cleaning

- Hand-wash the stainless-steel body and removable silicone gasket regularly with mild soap and warm water.
- Wipe the UV-C cap exterior cleanly and dry the USB-C charging port completely before connecting a cable.
- Check your bottle SKU and capacity before ordering a replacement cap or gasket.
`,
  "/help": `# Help & Frequently Asked Questions

- **Water compatibility:** Designed for already potable plain drinking water; continue regular washing.
- **UV-C safety** — Keep the cap closed throughout use. Verification of the finished design is pending.
- **Order tracking:** Visit ${SITE}/track with your order reference and checkout email.
- **Spares:** Removable silicone gaskets and modular UV-C caps keep bottles in service for years.
`,
  "/shipping-returns": `# Shipping and Returns

## Test checkout

Enter a six-digit Indian PIN code to preview delivery availability and pricing. Razorpay runs in test mode. Test orders incur no charges and do not ship.

## Returns and support

Test orders require no return or refund. For questions about bottles, replacement seals or warranty coverage, email support@purecap.store.
`,
  "/privacy": `# Privacy Policy

## Optional analytics

If you agree, we count page views, visits and browser errors by page type. Where enabled, Google Analytics uses cookies to measure browsing, verified sign-ups and purchases. Change your choice above at any time. Declining has no effect on shopping.

## Store reports and feedback

We use account verification dates and order records to measure registrations and purchases. We count server errors separately. Your feedback is private to authorised staff and is kept for up to 180 days. Please leave out payment and contact details.

## Cart, orders, and accounts

Guest shopping carts stay locally in your browser until checkout. Authenticated accounts store only your profile, saved shipping addresses, wishlist, and order history on encrypted connections with HttpOnly refresh cookies.

## Payments & product updates

Checkout uses Razorpay test mode. Use only simulated payment details. Marketing updates are strictly opt-in, and you can withdraw consent anytime via email preferences.
`,
};

const KNOWN_INTERACTIVE_PATHS = new Set([
  "/cart",
  "/checkout",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/track",
  "/account",
  "/unsubscribe",
]);

function markdownResponse(body: string, status = 200) {
  return new NextResponse(body, {
    status,
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      Vary: "Accept",
      "Cache-Control": status === 200 ? "public, max-age=60" : "no-store",
    },
  });
}

async function resolveShopMarkdown(): Promise<string> {
  try {
    const res = await fetch(`${apiBaseUrl()}/products?limit=20`, { signal: AbortSignal.timeout(3000) });
    if (res.ok) {
      const json = (await res.json()) as {
        data?: { title: string; slug: string; shortDescription: string; variants?: { capacityMl: number; color: string; pricePaise: number; availableQuantity: number }[] }[];
      };
      if (Array.isArray(json.data) && json.data.length > 0) {
        const lines = json.data.map((p) => {
          const v = p.variants?.[0];
          const price = v ? `₹${Math.round(v.pricePaise / 100)}` : "";
          const stock = v ? (v.availableQuantity > 0 ? "In stock" : "Out of stock") : "";
          return `- **${p.title}** (${v ? `${v.capacityMl} mL · ${v.color} · ${price} · ${stock}` : ""}): ${p.shortDescription} — ${SITE}/products/${p.slug}`;
        });
        return `# PureCap Shop Collection\n\n${lines.join("\n")}\n\n- Checkout: ${SITE}/checkout\n- Guide: ${SITE}/llms.txt\n`;
      }
    }
  } catch {
    // Fallback below
  }
  return `# PureCap Shop Collection\n\nBrowse PureCap Mini (₹2,299), PureCap Go (₹2,699), PureCap One (₹2,999), and PureCap Pro (₹3,499) at ${SITE}/shop.\n`;
}

async function resolveProductMarkdown(slug: string): Promise<string | null> {
  try {
    const res = await fetch(`${apiBaseUrl()}/products/${encodeURIComponent(slug)}`, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      data?: {
        title: string;
        shortDescription: string;
        description: string;
        specs?: Record<string, string>;
        variants?: { sku: string; capacityMl: number; color: string; pricePaise: number; availableQuantity: number }[];
      };
    };
    const p = json.data;
    if (!p) return null;
    const variants = (p.variants || [])
      .map((v) => `- **${v.color} (${v.capacityMl} mL, SKU \`${v.sku}\`):** ₹${Math.round(v.pricePaise / 100)} (${v.availableQuantity > 0 ? `${v.availableQuantity} in stock` : "Out of stock"})`)
      .join("\n");
    const specs = Object.entries(p.specs || {})
      .map(([k, v]) => `- **${k}:** ${v}`)
      .join("\n");
    return `# ${p.title}\n\n${p.shortDescription}\n\n${p.description}\n\n## Variants\n\n${variants}\n\n## Specifications\n\n${specs}\n\n- URL: ${SITE}/products/${slug}\n- Guide: ${SITE}/llms.txt\n`;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const accept = (request.headers.get("accept") || "").toLowerCase();
  const pathname = request.nextUrl.pathname.replace(/\/+$/, "") || "/";

  if (accept.includes("text/markdown")) {
    if (STATIC_MARKDOWN[pathname]) {
      return markdownResponse(STATIC_MARKDOWN[pathname], 200);
    }
    if (pathname === "/shop") {
      return markdownResponse(await resolveShopMarkdown(), 200);
    }
    if (pathname.startsWith("/products/")) {
      const slug = pathname.slice("/products/".length);
      if (slug && !slug.includes("/")) {
        const md = await resolveProductMarkdown(slug);
        if (md) return markdownResponse(md, 200);
      }
    }
    if (KNOWN_INTERACTIVE_PATHS.has(pathname)) {
      return markdownResponse(
        `# PureCap (${pathname})\n\nThis is an interactive storefront route. Open ${SITE}${pathname} in a browser, or review ${SITE}/llms.txt and ${SITE}/sitemap.xml.\n`,
        200,
      );
    }
    return markdownResponse(
      `# 404 — Page Not Found\n\nThe path \`${pathname}\` was not found on PureCap.\n\n- Storefront: ${SITE}/shop\n- Agent Guide: ${SITE}/llms.txt\n- Sitemap: ${SITE}/sitemap.xml\n`,
      404,
    );
  }

  // The analytics document uses its own restricted script and framing policy.
  if (pathname === "/metrics.html") return NextResponse.next();
  const nonce = Buffer.from(crypto.getRandomValues(new Uint8Array(18))).toString("base64");
  const policy = pagePolicy(nonce);
  const headers = new Headers(request.headers);
  headers.set("Content-Security-Policy", policy);
  headers.set("x-nonce", nonce);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.append("Vary", "Accept");
  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|llms.txt|manifest.webmanifest|sw.js|metrics\\.js|icons/|images/).*)",
  ],
};
