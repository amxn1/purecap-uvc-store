import { NextResponse, type NextRequest } from "next/server";

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://purecap.cv";

const STATIC_MARKDOWN: Record<string, string> = {
  "/": `# PureCap — Vacuum-Insulated UV-C Water Bottle (India)

Everyday clean hydration with a one-touch, closed-cap **265–275 nm UV-C** cycle, optical closure interlock safety lockout, double-wall stainless steel keeping water cold for 12+ hours, a hand-removable silicone gasket, and affordable modular spare caps.

- **Canonical URL:** ${SITE}
- **Shop Collection:** ${SITE}/shop
- **Agent Guide:** ${SITE}/llms.txt
- **Sitemap:** ${SITE}/sitemap.xml

## Product Lineup (INR)

| Bottle | Capacity | Color | Price | URL |
| --- | --- | --- | --- | --- |
| PureCap Mini | 350 mL | Yellow | ₹2,299 | ${SITE}/products/purecap-mini |
| PureCap Go | 500 mL | Rose | ₹2,699 | ${SITE}/products/purecap-go |
| PureCap One | 500 mL | Forest | ₹2,999 | ${SITE}/products/purecap-one |
| PureCap Pro | 750 mL | Slate | ₹3,499 | ${SITE}/products/purecap-pro |

## Frequently Asked Questions

- **How does PureCap work?** Fill with already potable plain water, close the UV-C cap completely, and press once to start the closed-cap cycle.
- **Is it safe?** An optical closure interlock ensures the 265–275 nm emitter only turns on when fully sealed onto the steel body.
- **Are spare parts available?** Yes — removable food-grade silicone gaskets (₹199) and spare UV-C caps (~₹899) are modular and replaceable.
`,
  "/about": `# About PureCap

PureCap is an India-first hydration brand based in Bengaluru pairing vacuum-insulated 304/316 stainless steel with a serviceable, closed-cap UV-C lid.

- **Closed-cap safety:** Recessed 265–275 nm UV-C LED with optical closure interlock.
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
2. **Close and start:** Thread the UV-C cap completely closed and press once; the optical interlock verifies closure before running the 265–275 nm cycle.
3. **Carry and wash:** Keeps water cold for 12+ hours; pop out the removable food-grade silicone gasket to hand-wash regularly.
`,
  "/care": `# Care and Cleaning

- Hand-wash the stainless-steel body and removable silicone gasket regularly with mild soap and warm water.
- Wipe the UV-C cap exterior cleanly and dry the USB-C charging port completely before connecting a cable.
- Check your bottle SKU and capacity before ordering a replacement cap or gasket.
`,
  "/help": `# Help & Frequently Asked Questions

- **Water compatibility:** Designed for already potable plain drinking water; continue regular washing.
- **UV-C safety:** Closed-cap optical interlock prevents emission unless sealed onto the bottle.
- **Order tracking:** Visit ${SITE}/track with your order reference and checkout email.
- **Spares:** Removable silicone gaskets and modular UV-C caps keep bottles in service for years.
`,
  "/shipping-returns": `# Shipping and Returns

Enter your six-digit Indian PIN code at ${SITE}/checkout to verify delivery serviceability and view live totals before paying securely via Razorpay (UPI, cards, and netbanking). Contact support@purecap.store with your order reference for returns or warranty support.
`,
  "/privacy": `# Privacy Policy

Guest carts are stored locally in the browser. Authenticated accounts store profile, saved addresses, wishlist, and order records over HTTPS with HttpOnly refresh cookies. Payments run through Razorpay; PureCap never stores raw card or UPI PIN credentials. Email updates require explicit opt-in and can be unsubscribed at ${SITE}/unsubscribe.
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

async function resolveShopMarkdown(request: NextRequest): Promise<string> {
  try {
    const res = await fetch(new URL("/api/products?limit=20", request.url), { signal: AbortSignal.timeout(3000) });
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

async function resolveProductMarkdown(request: NextRequest, slug: string): Promise<string | null> {
  try {
    const res = await fetch(new URL(`/api/products/${encodeURIComponent(slug)}`, request.url), { signal: AbortSignal.timeout(3000) });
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
      return markdownResponse(await resolveShopMarkdown(request), 200);
    }
    if (pathname.startsWith("/products/")) {
      const slug = pathname.slice("/products/".length);
      if (slug && !slug.includes("/")) {
        const md = await resolveProductMarkdown(request, slug);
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

  const response = NextResponse.next();
  response.headers.append("Vary", "Accept");
  return response;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|llms.txt|manifest.webmanifest|sw.js|icons/|images/).*)",
  ],
};
