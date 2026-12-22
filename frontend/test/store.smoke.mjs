import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import test from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { createApp } from "../../backend/src/app.js";
import { getConfig } from "../../backend/src/config.js";

test("built storefront and Markdown routes use the isolated demo API", { timeout: 180000 }, async (t) => {
  const host = "127.0.0.1";
  const api = createApp(getConfig({ SERVICEABLE_PIN_PREFIXES: "560" })).listen(0, host);
  await once(api, "listening");
  t.after(() => api.close());
  const apiUrl = "http://" + host + ":" + api.address().port + "/api";
  const socket = createServer().listen(0, host);
  await once(socket, "listening");
  const port = String(socket.address().port);
  const site = "http://" + host + ":" + port;
  const launch = (...args) => spawn(process.execPath, ["node_modules/next/dist/bin/next", ...args], {
    windowsHide: true, stdio: "inherit",
    env: {
      ...process.env, NEXT_TELEMETRY_DISABLED: "1", NEXT_PUBLIC_API_BASE_URL: apiUrl,
      NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION: "purecap-smoke-verification",
      NEXT_PUBLIC_GA_MEASUREMENT_ID: "",
      NEXT_PUBLIC_SITE_URL: site, BACKEND_API_URL: apiUrl, NEXT_PUBLIC_DEMO_CATALOG: "false",
    },
  });
  try {
    const build = launch("build");
    t.after(() => { if (build.exitCode === null) build.kill(); });
    assert.equal((await once(build, "exit"))[0], 0);
  } finally {
    socket.close();
  }
  const server = launch("start", "-H", host, "-p", port);
  t.after(() => server.kill());
  for (let i = 0; i < 80 && server.exitCode === null; i++) {
    if ((await fetch(site + "/robots.txt").catch(() => null))?.ok) break;
    await sleep(250);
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
      if (path === "/reset-password") {
        assert.match(text, /Request a new reset link/);
        assert.doesNotMatch(text, /name="password"/);
      }
      if (path.startsWith("/reset-password?")) assert.match(text, /autocomplete="new-password"/i);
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
      assert.equal((text.match(/<img [^>]*class="pc-photo"/g) ?? []).length, 2);
      assert.match(text, /Close Cap/);
      assert.match(text, /href="\/products\/purecap-one"/);
      assert.match(text, /aria-label="Bottle colors"/);
      const assets = ["avocado-bottle"];
      for (const fruit of ["avocado", "blueberry", "lemon", "strawberry"]) {
        for (const scene of ["orchard", "mobile", "pedestal", "care"]) {
          const asset = fruit + "-" + scene;
          const initiallyRendered = fruit === "avocado" || scene === "orchard" || scene === "mobile";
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
