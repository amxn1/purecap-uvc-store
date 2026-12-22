const id = process.env.NEXT_PUBLIC_GA_MEASUREMENT_ID?.trim();
export const hasGoogleTag = Boolean(id && /^G-[A-Z0-9]{4,20}$/.test(id));
// Enabling or changing a Google property must not reuse a first-party-only choice.
export const preference = "purecap.analytics.v1." + (hasGoogleTag ? id : "local");
const visitKey = "purecap.visit.v1";
const pages = ["/", "/shop", "/cart", "/checkout", "/how-it-works", "/about", "/contact", "/help", "/privacy", "/shipping-returns", "/care"];

export function pageGroup(path: string) {
  if (/^\/products\/[a-z0-9-]+$/.test(path)) return "product";
  if (!pages.includes(path)) return null;
  if (path === "/") return "home";
  return ["/shop", "/cart", "/checkout"].includes(path) ? path.slice(1) : "info";
}

export function choice() {
  try { return localStorage.getItem(preference); } catch { return "no"; }
}

export function startVisit() {
  try {
    const last = Number(sessionStorage.getItem(visitKey));
    const now = Date.now();
    sessionStorage.setItem(visitKey, String(now));
    return !last || now - last >= 30 * 60 * 1000;
  } catch { return false; }
}

type EventName = "page_view" | "sign_up" | "begin_checkout" | "purchase";
type Line = { variantId: string; quantity: number; pricePaise: number };
let frame: HTMLIFrameElement | null = null;
let loaded = false;
let pending: object[] = [];

export function stopMeasurement() {
  frame?.remove();
  frame = null;
  pending = [];
  loaded = false;
  try { sessionStorage.removeItem(visitKey); } catch { /* storage is unavailable */ }
  if (hasGoogleTag && id && choice() === "no") {
    // Remove only GA's visitor cookie and the configured stream's session cookie.
    try {
      for (const name of ["_ga", "_ga_" + id.slice(2)]) {
        const expired = name + "=; Max-Age=0; Path=/";
        document.cookie = expired;
        document.cookie = expired + "; Domain=" + location.hostname;
      }
    } catch { /* cookies may already be blocked */ }
  }
}

function send(event: EventName, params: object) {
  if (!hasGoogleTag || choice() !== "yes") return;
  const message = { id, event, params };
  if (!frame) {
    const node = document.createElement("iframe");
    node.hidden = true;
    node.title = "Optional analytics";
    node.referrerPolicy = "no-referrer";
    node.src = "/metrics.html";
    node.onload = () => {
      if (node !== frame || choice() !== "yes") return;
      loaded = true;
      for (const item of pending) node.contentWindow?.postMessage(item, location.origin);
      pending = [];
    };
    frame = node;
    document.body.append(node);
  }
  if (loaded) frame.contentWindow?.postMessage(message, location.origin);
  else if (pending.length < 30) pending.push(message);
}

export function trackPage(group: string) {
  const path = group === "home" ? "/" : "/" + group;
  send("page_view", { page_title: group, page_location: location.origin + path, page_referrer: "" });
}

export function trackRegistration() {
  try { send("sign_up", { method: "email" }); } catch { /* never block account access */ }
}

export function trackOrder(event: "begin_checkout" | "purchase", orderId: string, currency: string,
  amountPaise: number, shippingPaise: number, lines: Line[]) {
  if (choice() !== "yes" || !hasGoogleTag) return;
  try {
    const key = "purecap." + event + "." + orderId;
    if (sessionStorage.getItem(key)) return;
    send(event, {
      ...(event === "purchase" ? { transaction_id: orderId, shipping: shippingPaise / 100 } : {}),
      value: (amountPaise - shippingPaise) / 100, currency,
      items: lines.map(line => ({ item_id: line.variantId, quantity: line.quantity, price: line.pricePaise / 100 })),
    });
    sessionStorage.setItem(key, "1");
  } catch { /* analytics must never interrupt a payment */ }
}
