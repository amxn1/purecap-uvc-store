import assert from "node:assert/strict";
import test from "node:test";
import { getConfig } from "../../backend/src/config.js";
import { startStore } from "./local-store.mjs";

test("built storefront and Markdown routes use the isolated demo API", { timeout: 180000 }, async (t) => {
  const { site, requestCounts } = await startStore(t, getConfig({ SERVICEABLE_PIN_PREFIXES: "560" }));
  requestCounts.clear();
  const nonces = new Set();
  for (let i = 0; i < 2; i++) {
    const home = await fetch(site + "/");
    assert.equal(home.status, 200);
    const nonce = home.headers.get("content-security-policy")?.match(/'nonce-([^']+)'/)?.[1];
    assert.ok(nonce);
    nonces.add(nonce);
    await home.text();
  }
  assert.equal(nonces.size, 2);
  for (const url of ["/api/products?sort=featured&limit=8", "/api/content/home"]) {
    assert.equal(requestCounts.get(url), 1, url);
  }
  const paths = ["/", "/shop", "/products/purecap-one", "/cart", "/checkout", "/account", "/admin/login",
    "/vendor", "/track", "/help", "/login", "/signup", "/about", "/contact", "/how-it-works", "/care",
    "/forgot-password", "/reset-password", `/reset-password?challengeId=${"a".repeat(24)}&token=${"b".repeat(64)}`,
    "/admin/analytics", "/account/feedback", "/admin/feedback", "/metrics.html",
    "/shipping-returns", "/privacy", "/unsubscribe", "/sitemap.xml", "/manifest.webmanifest", "/sw.js"];
  for (const path of paths) {
    const response = await fetch(site + path);
    assert.equal(response.status, 200, path);
    if (path === "/checkout") {
      const policy = response.headers.get("content-security-policy") ?? "";
      assert.match(policy, /frame-ancestors 'none'/);
      assert.match(policy, /https:\/\/checkout\.razorpay\.com/);
      assert.match(policy, /script-src-attr 'none'/);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer");
      assert.equal(response.headers.has("x-powered-by"), false);
    }
    const text = await response.text();
    if (response.headers.get("content-type")?.includes("text/html") && path !== "/metrics.html") {
      const csp = response.headers.get("content-security-policy") ?? "";
      const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
      assert.ok(nonce, path);
      assert.doesNotMatch(csp, /script-src [^;]*'unsafe-(inline|eval)'/);
      assert.match(response.headers.get("strict-transport-security") ?? "", /max-age=31536000/);
      for (const [script] of text.matchAll(/<script\b[^>]*>/g)) {
        if (!script.includes(" src=")) assert.ok(script.includes('nonce="' + nonce + '"'), path + " script nonce");
      }
    }
    if (/^\/(cart|checkout|admin|account|vendor|login|signup|forgot-password|reset-password|track|unsubscribe)\b/.test(path)) {
      assert.match(response.headers.get("cache-control") ?? "", /no-store/, path);
      assert.equal(response.headers.get("referrer-policy"), "no-referrer", path);
    }
    if (path === "/sitemap.xml") {
      assert.match(response.headers.get("content-type"), /application\/xml/);
      const urls = Array.from(text.matchAll(/<loc>([^<]+)<\/loc>/g), match => match[1]);
      assert.ok(urls.includes(site + "/") && urls.includes(site + "/shop"));
      assert.ok(urls.every(url => url.startsWith(site + "/") && !url.includes("?")));
      assert.equal(new Set(urls).size, urls.length);
      assert.doesNotMatch(text, /<lastmod>|\/(admin|vendor|checkout|account|login|reset-password)\b/);
    }
    if (path.startsWith("/reset-password")) {
      assert.match(text, /Checking reset link/);
      assert.doesNotMatch(text, /name="password"/);
    }
    if (path === "/") assert.match(text, /name="google-site-verification" content="purecap-smoke-verification"/);
    if (path === "/metrics.html") {
      assert.equal(response.headers.get("x-frame-options"), "SAMEORIGIN");
      assert.match(response.headers.get("content-security-policy"), /frame-ancestors 'self'/);
      assert.doesNotMatch(response.headers.get("content-security-policy"), /frame-ancestors 'none'/);
    }
    if (path === "/shop") {
      assert.match(text, /\/images\/avocado-care\.webp/);
      assert.match(text, /aria-label="Bottle capacity"/);
      assert.match(text, /aria-label="Sort bottles"/);
      assert.match(text, /href="\/products\/purecap-one\?variant=/);
      assert.doesNotMatch(text, /class="css-bottle"/);
    }
    if (path === "/cart" || path === "/checkout") {
      assert.match(text, /aria-label="Shopping steps"/);
      assert.equal(text.match(/<main\b/g)?.length, 1);
      assert.doesNotMatch(text, /aria-label="Main navigation"/);
    }
    assert.doesNotMatch(text, /NEXT_HTTP_ERROR_FALLBACK;404|12\+ hours|24-hour cold|25\+ cycles|eliminating accidental exposure/);
    if (path === "/") {
      assert.match(text, /aria-label="Bottle models"/);
      assert.doesNotMatch(text, /<img [^>]*class="pc-photo"/);
      assert.match(text, /Close Cap/);
      assert.match(text, /<section class="home-faq [^"]*"><h2>Frequently Asked Questions/);
      assert.match(text, /role="button" tabindex="0" aria-label="Bottle cap" aria-pressed=/i);
      assert.match(text, /href="\/products\/purecap-one"/);
      assert.match(text, /aria-label="Bottle colors"/);
      const assets = ["avocado-bottle"];
      for (const fruit of ["avocado", "blueberry", "lemon", "strawberry"]) {
        for (const scene of ["orchard", "mobile", "pedestal", "care"]) {
          const asset = fruit + "-" + scene;
          const initiallyRendered = fruit === "avocado" && (scene === "orchard" || scene === "mobile");
          assert.equal(text.includes("/images/" + asset + ".webp"), initiallyRendered, asset);
          assets.push(asset);
        }
      }
      for (const asset of assets) {
        const image = await fetch(site + "/images/" + asset + ".webp");
        assert.equal(image.status, 200, asset);
        assert.equal(image.headers.get("content-type"), "image/webp");
        await image.arrayBuffer();
      }
    }
    if (path === "/products/purecap-one") {
      assert.match(text, /PureCap One/);
      assert.match(text, /aria-label="Interactive bottle"/);
      assert.match(text, /aria-label="Forest"/);
      // The isolated catalog only offers one finish and capacity.
      assert.doesNotMatch(text, /aria-label="(Rose|Yellow|Slate|750 mL|350 mL)"/);
    }
  }
  const metrics = await fetch(site + "/metrics.js");
  assert.equal(metrics.status, 200);
  assert.doesNotMatch(metrics.headers.get("content-security-policy") ?? "", /nonce-/);
  for (const [path, copy] of [
    ["/privacy", /kept for up to 180 days/],
    ["/shipping-returns", /Test orders incur no charges and do not ship/],
  ]) {
    for (const Accept of ["text/html", "text/markdown"]) {
      const response = await fetch(site + path, { headers: { Accept } });
      assert.equal(response.status, 200);
      assert.ok(response.headers.get("content-type").startsWith(Accept));
      assert.match(await response.text(), copy);
    }
  }
  const headers = { Accept: "text/markdown" };
  for (const path of ["/shop", "/products/purecap-one"]) {
    const response = await fetch(site + path, { headers });
    assert.equal(response.status, 200);
    assert.match(response.headers.get("content-type"), /text\/markdown/);
    const body = await response.text();
    assert.match(body, /PureCap One/);
    assert.match(body, /in stock/i);
  }
  assert.equal((await fetch(site + "/products/unknown", { headers })).status, 404);
});
