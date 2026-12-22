const CACHE_VERSION = "purecap-pwa-v3";
const PRECACHE_URLS = [
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/images/purecap-hero.webp",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => Promise.allSettled(PRECACHE_URLS.map(async (path) => {
        const response = await fetch(path);
        if (cacheable(response)) await cache.put(path, response);
      })))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith("purecap-pwa-") && key !== CACHE_VERSION).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function cacheable(response) {
  return response.status === 200 && !response.redirected &&
    !/private|no-store/i.test(response.headers.get("Cache-Control") || "");
}

function isStaticAsset(pathname) {
  return (
    pathname.startsWith("/_next/static/") ||
    pathname.startsWith("/icons/") ||
    pathname.startsWith("/images/") ||
    pathname === "/manifest.webmanifest"
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || request.headers.has("Authorization") || request.headers.has("Range")) return;
  // Only allow Vercel's deployment identifier on versioned build files.
  if (url.search && !(url.pathname.startsWith("/_next/static/") && /^\?dpl=dpl_[\w-]+$/.test(url.search))) return;

  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(CACHE_VERSION).then(async (cache) => {
        const cached = await cache.match(request);
        // Next build assets have content-hashed URLs. A new build requests new URLs.
        if (cached && url.pathname.startsWith("/_next/static/")) return cached;
        const networkFetch = fetch(request)
          .then((response) => {
            if (cacheable(response)) {
              cache.put(request, response.clone()).catch(() => {});
            }
            return response;
          })
          .catch(() => cached || Response.error());
        return cached || networkFetch;
      }),
    );
    return;
  }

  // Only public, query-free pages are eligible for offline navigation.
  // Tracking links, reset tokens and checkout must never enter CacheStorage.
  const publicPage = !url.search && (
    ["/", "/shop", "/care", "/about", "/contact", "/help", "/shipping-returns", "/how-it-works", "/privacy"].includes(url.pathname)
    || /^\/products\/[a-z0-9-]+$/.test(url.pathname)
  );
  if (request.mode === "navigate" && publicPage) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (cacheable(response)) {
            const copy = response.clone();
            caches.open(CACHE_VERSION).then((cache) => cache.put(request, copy)).catch(() => {});
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request, { cacheName: CACHE_VERSION });
          if (cached) return cached;
          return new Response(
            `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>PureCap · Offline</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#eef3f0;color:#172a22;font-family:system-ui,sans-serif;padding:24px;text-align:center}.card{max-width:420px;background:#fff;padding:28px;border-radius:20px;box-shadow:0 12px 32px rgba(21,43,35,.08)}a{display:inline-block;margin-top:16px;padding:10px 20px;border-radius:999px;background:#1f3c2f;color:#fff;text-decoration:none;font-weight:600}</style></head><body><div class="card"><h1>You're offline</h1><p>PureCap needs an internet connection to refresh live inventory and pricing. Reconnect and try again.</p><a href="/">Retry</a></div></body></html>`,
            { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } },
          );
        }),
    );
  }
});
