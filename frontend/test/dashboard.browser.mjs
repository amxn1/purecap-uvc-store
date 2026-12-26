import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { chromium, devices, webkit } from "playwright-core";
import { getConfig } from "../../backend/src/config.js";
import { Inventory, Product, User, Variant } from "../../backend/src/models/index.js";
import { startStore } from "./local-store.mjs";

const backend = createRequire(new URL("../../backend/package.json", import.meta.url));
const mongoose = backend("mongoose");
const { MongoMemoryReplSet } = backend("mongodb-memory-server");
const secret = () => randomBytes(24).toString("hex");
const roles = ["customer", "vendor", "staff", "super_admin"];

test("dashboard browser checks on a disposable store", { timeout: 360000 }, async t => {
  const db = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  t.after(async () => { await mongoose.disconnect(); await db.stop(); });
  const uri = db.getUri("dashboard_check");
  await mongoose.connect(uri);
  const product = await Product.create({ title: "PureCap One", description: "Test bottle", slug: "purecap-one", status: "published" });
  const variant = await Variant.create({ productId: product._id, sku: "TEST-ONE", capacityMl: 500, color: "Forest",
    colorCode: "#89977d", pricePaise: 299900, status: "active" });
  await Inventory.create(["DEMO-LOT", "UNASSIGNED"].map(lotCode => ({ variantId: variant._id, lotCode, onHand: 15 })));
  const password = secret();
  const passwordHash = await backend("bcryptjs").hash(password, 10);
  for (const role of roles) {
    const user = await User.create({ role, accountType: role === "customer" ? "customer" : "staff",
      name: "Test " + role, email: role + "@purecap.test", passwordHash, verifiedAt: new Date(),
      permissions: role === "staff" ? ["dashboard:read", "orders:read"] : [] });
    if (role === "vendor") await Inventory.updateOne({ lotCode: "DEMO-LOT" }, { vendorId: user._id });
  }
  let otp;
  t.mock.method(console, "info", (event, payload) => {
    if (event === "Development authentication code") otp = payload.code;
  });
  const { site, apiUrl, stop } = await startStore(t, getConfig({ MONGODB_URI: uri, JWT_ACCESS_SECRET: secret(),
    JWT_REFRESH_SECRET: secret(), AUTH_CHALLENGE_SECRET: secret(), AUTH_DELIVERY: "console" }));
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || "chrome", headless: true });
  t.after(() => browser.close());

  for (const role of roles) await t.test(role, async t => {
    const context = await browser.newContext({ reducedMotion: "reduce", serviceWorkers: "block" });
    t.after(() => context.close());
    const page = await context.newPage();
    const errors = [];
    page.setDefaultTimeout(10000);
    page.on("pageerror", e => errors.push(e.message.slice(0, 100)));
    page.on("response", r => {
      if (r.url().startsWith(apiUrl) && r.status() >= 400) errors.push([new URL(r.url()).pathname, r.status()]);
    });
    await page.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === site || url.origin === new URL(apiUrl).origin ? route.continue() : route.abort();
    });
    const customer = role === "customer", vendor = role === "vendor";
    const start = customer ? "/login" : vendor ? "/vendor" : "/admin/login";
    const ready = customer ? ".account-content-heading" : vendor ? "input[name=quantity]" : ".admin-kpis";
    const button = name => page.getByRole("button", { name, exact: true });
    const login = page.locator(".security-form");
    await page.goto(site + start);
    await login.locator("input[name=email]").fill(role + "@purecap.test");
    await login.locator("input[name=password]").fill(password);
    await login.locator("button[type=submit]").click();
    if (customer) {
      await login.locator("input[name=otp]").waitFor();
      assert.ok(otp);
      await login.locator("input[name=otp]").fill(otp);
      await login.locator("button[type=submit]").click();
    }
    await page.locator(ready).waitFor();
    await page.reload();
    await page.locator(ready).waitFor();
    const pages = vendor ? ["/vendor"] : await page.locator(customer ? ".account-nav a" : "nav[aria-label='Staff tools'] a")
      .evaluateAll(links => links.map(a => a.pathname));
    assert.equal(pages.length, customer ? 5 : vendor ? 1 : role === "staff" ? 3 : 13);
    if (role === "staff") {
      assert.ok(!pages.includes("/admin/staff"));
      await page.goto(site + "/admin/staff");
      await page.getByText(/additional staff permissions/).waitFor();
    }
    for (const path of pages) {
      if (!vendor) {
        await page.goto(site + path);
        await page.locator("nav a[aria-current=page][href='" + path + "']").first().waitFor();
      }
      // Background prefetches can continue long after a dashboard is ready.
      // Wait for the visible section, its data and the fonts used for layout.
      if (path === "/admin") await page.locator(".admin-kpis").waitFor();
      if (path === "/admin/analytics") await page.locator(".activity-report").first().waitFor();
      await page.getByRole("status").filter({ hasText: /^Loading/ }).first().waitFor({ state: "hidden" });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      });
      assert.deepEqual(await page.locator(".admin-main > .notice[role=status], .account-content > .notice[role=status]").allTextContents(), [], path);
      if (path === "/admin") assert.equal(await page.getByText("Store configuration").count(), role === "super_admin" ? 1 : 0);
      if (path === "/account/feedback") {
        await page.locator("select[name=rating]").selectOption("5");
        await page.locator("textarea[name=comment]").fill("Dashboard feedback check");
        await button("Send feedback").click();
        await page.getByText("Thanks for sharing your feedback.").waitFor();
      }
      if (path === "/admin/feedback") await page.getByText("Dashboard feedback check").waitFor();
      if (path === "/admin/analytics") {
        const file = page.waitForEvent("download");
        await button("Export acquisition CSV").click();
        assert.equal((await file).suggestedFilename(), "purecap-acquisition.csv");
      }
      if (vendor) {
        assert.equal(await page.locator("input[name=quantity]").count(), 1);
        await page.locator("input[name=quantity]").fill("7");
        await button("Save stock report").click();
        await page.getByText("Stock report saved.").waitFor();
      }
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (overflow > 1) errors.push([path, width, overflow]);
      }
    }
    await button("Sign out").click();
    await login.waitFor();
    await page.goto(site + (customer ? "/account" : vendor ? "/vendor" : "/admin"));
    await page.getByRole(vendor ? "heading" : "link", { name: vendor ? "Vendor sign-in" : customer ? "Sign in" : "Staff sign-in", exact: true }).first().waitFor();
    assert.equal(await page.locator(ready).count(), 0);
    assert.deepEqual(errors, []);
  });

  await t.test("isolated checkout only opens the mock Razorpay script for a matching test session", async t => {
    const context = await browser.newContext({ serviceWorkers: "block" });
    t.after(() => context.close());
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    const session = { reference: "TEST-example", isolated: true, currency: "INR", amountPaise: 299900,
      keyId: "rzp_live_example", orderId: "example", razorpayOrderId: "order_example" };
    let verified = 0;
    await context.route("**/*", route => {
      const url = route.request().url();
      if (url === "https://checkout.razorpay.com/v1/checkout.js") {
        return route.fulfill({ contentType: "application/javascript", body: `
          window.Razorpay = class {
            constructor(options) { this.options = options; }
            on() {}
            open() {
              window.testKeyUsed = this.options.key;
              this.options.handler({ razorpay_order_id: this.options.order_id,
                razorpay_payment_id: "pay_example", razorpay_signature: "stub" });
            }
          };` });
      }
      if (url.startsWith(apiUrl + "/checkout/")) {
        const headers = { "Access-Control-Allow-Origin": site, "Access-Control-Allow-Credentials": "true",
          "Access-Control-Allow-Headers": "Content-Type", "Access-Control-Allow-Methods": "POST" };
        if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        const reply = data => route.fulfill({ headers, json: { data } });
        if (url.endsWith("/quote")) return reply({ serviceable: true, paymentsEnabled: true, testMode: true,
          isolated: true, currency: "INR", subtotalPaise: 299900, shippingPaise: 0, totalPaise: 299900 });
        if (url.endsWith("/session")) return reply(session);
        if (url.endsWith("/verify")) {
          verified++;
          return reply({ reference: session.reference, paymentStatus: "paid", isolated: true });
        }
      }
      return [site, new URL(apiUrl).origin].includes(new URL(url).origin) ? route.continue() : route.abort();
    });
    await page.goto(site + "/products/purecap-one");
    await page.getByRole("button", { name: "Decline", exact: true }).click();
    await page.getByRole("button", { name: "Add to cart", exact: true }).first().click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem("purecap.guest-cart.v1") || "[]").length);
    await page.goto(site + "/checkout");
    await page.getByRole("textbox", { name: "Delivery PIN code" }).fill("560001");
    const pay = page.getByRole("button", { name: /Test payment/ });
    await pay.click();
    await page.getByText(/Test checkout is unavailable/).waitFor();
    assert.equal(await page.evaluate(() => window.testKeyUsed), undefined);
    assert.equal(verified, 0);
    session.keyId = "rzp_test_example";
    await pay.click();
    await page.getByRole("heading", { name: "Test payment successful" }).waitFor();
    assert.equal(await page.evaluate(() => window.testKeyUsed), session.keyId);
    assert.equal(verified, 1);
  });

  await t.test("recovery links stay out of browser history and page requests", async t => {
    const context = await browser.newContext({ serviceWorkers: "block" });
    t.after(() => context.close());
    const page = await context.newPage();
    const path = site + "/reset-password";
    const token = secret() + secret().slice(0, 16);
    const args = "challengeId=" + "a".repeat(24) + "&token=" + token;
    const requests = [];
    page.on("request", request => requests.push(request.url()));
    await page.goto(path + "#" + args);
    const password = page.locator('form[method="post"] input[autocomplete="new-password"]');
    await password.waitFor();
    assert.equal(page.url(), path);
    assert.ok(!requests.some(url => url.includes(token)));
    await page.reload();
    await page.getByRole("heading", { name: "Request a new reset link" }).waitFor();
    await page.goto(path + "?" + args);
    await password.waitFor();
    assert.equal(page.url(), path);
  });

  await t.test("Google tag needs consent, omits query strings and stops on opt-out", async t => {
    const context = await browser.newContext({ serviceWorkers: "block" });
    t.after(() => context.close());
    const page = await context.newPage();
    const tags = [];
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if ([site, new URL(apiUrl).origin].includes(url.origin)) return route.continue();
      if (url.hostname !== "www.googletagmanager.com") return route.abort();
      tags.push(url.href);
      return route.fulfill({ contentType: "application/javascript", body: "/* local tag stub */" });
    });
    await page.goto(site + "/privacy?source=private-example");
    const allow = page.getByRole("button", { name: "Allow analytics" });
    await allow.waitFor();
    const frame = page.locator('iframe[title="Optional analytics"]');
    assert.equal(await frame.count(), 0);
    assert.deepEqual(tags, []);
    const loaded = page.waitForRequest("https://www.googletagmanager.com/gtag/js?id=G-TEST1234");
    await allow.click();
    await loaded;
    const events = await frame.evaluate(node => node.contentWindow.dataLayer.map(entry => Array.from(entry)));
    assert.equal(events[0][0], "set");
    assert.equal(events[0][1].send_page_view, false);
    assert.equal(events.find(([name]) => name === "config")[2].send_page_view, false);
    assert.deepEqual(events.filter(([name]) => name === "event"), [
      ["event", "page_view", { page_title: "info", page_location: site + "/info", page_referrer: "", send_to: "G-TEST1234" }],
    ]);
    await context.addCookies(["_ga", "_ga_TEST1234", "unrelated"].map(name => ({ name, url: site, value: "test" })));
    await page.getByRole("button", { name: "Turn off" }).click();
    await frame.waitFor({ state: "detached" });
    const names = (await context.cookies(site)).map(cookie => cookie.name);
    assert.ok(names.includes("unrelated") && !names.includes("_ga") && !names.includes("_ga_TEST1234"));
    await page.reload();
    await page.getByText("Analytics off", { exact: true }).waitFor();
    assert.equal(await frame.count(), 0);
    assert.equal(tags.length, 1);
  });

  for (const device of ["Pixel 5", "iPhone 13"]) await t.test(device + " install guidance", async t => {
    const ios = device === "iPhone 13";
    const engine = ios && process.env.TEST_WEBKIT === "1" ? await webkit.launch() : browser;
    if (engine !== browser) t.after(() => engine.close());
    const context = await engine.newContext({ ...devices[device], reducedMotion: "reduce", serviceWorkers: "block" });
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(10000);
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "clipboard", { value: { writeText: async url => { window.copied = url; } } });
      });
      await page.goto(site + "/shop?source=private-example#details");
      await page.getByRole("button", { name: "Decline" }).click();
      await page.locator(".pwa-mobile-cta").click();
      const dialog = page.getByRole("dialog");
      assert.match(await dialog.getByRole("tab", { selected: true }).innerText(), ios ? /iPhone/i : /Android/i);
      assert.ok(await dialog.evaluate(node => node.scrollWidth <= node.clientWidth + 1));
      const selected = dialog.getByRole("tab", { selected: true });
      const first = await selected.getAttribute("id");
      await selected.press("ArrowRight");
      assert.notEqual(await selected.getAttribute("id"), first);
      assert.equal(await dialog.getByRole("tabpanel").getAttribute("aria-labelledby"), await selected.getAttribute("id"));
      await selected.press("ArrowLeft");
      assert.equal(await selected.getAttribute("id"), first);
      if (ios) {
        await dialog.getByText("Add to Home Screen", { exact: true }).waitFor();
        await dialog.getByRole("button", { name: "Copy URL to open in Safari" }).click();
        await dialog.getByText("Link copied for Safari").waitFor();
        assert.equal(await page.evaluate(() => window.copied), site + "/");
      } else {
        await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), {
          prompt: async () => {}, userChoice: Promise.resolve({ outcome: "dismissed" }),
        })));
        const install = dialog.getByRole("button", { name: "Install PureCap on Android" });
        await install.click();
        await dialog.getByText(/Installation dismissed/).waitFor();
        assert.equal(await install.count(), 0);
      }
      await page.goto(site + "/login");
      await page.locator(".security-form").waitFor();
      assert.equal(await page.locator(".pwa-mobile-bar").count(), 0);
    } finally { await context.close(); }
  });

  await t.test("homepage interaction, install assets and offline fallback", async t => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
    t.after(() => context.close());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(site);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15000 });
    const asset = await page.evaluate(async () => {
      const response = await fetch("/icons/icon-192.png?private-example=1");
      return { ok: response.ok, cached: Boolean(await caches.match(response.url)) };
    });
    assert.deepEqual(asset, { ok: true, cached: false });
    await page.goto(site + "/login");
    const email = page.locator(".security-form input[name=email]");
    await email.fill("local@purecap.test");
    await page.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event("controllerchange")));
    const update = page.locator(".pwa-update-toast");
    await update.waitFor();
    await update.waitFor({ state: "detached" });
    assert.equal(await email.inputValue(), "local@purecap.test");
    await page.goto(site);
    const manifest = await (await context.request.get(site + "/manifest.webmanifest")).json();
    assert.equal(manifest.display, "standalone");
    for (const icon of manifest.icons) {
      const image = await context.request.get(site + icon.src);
      assert.equal(image.status(), 200);
      assert.equal(image.headers()["content-type"], "image/png");
    }
    const initial = await page.evaluate(() => performance.getEntriesByType("resource").map(r => r.name));
    assert.ok(initial.some(url => url.endsWith("avocado-mobile.webp")));
    assert.ok(!initial.some(url => /(?:blueberry|lemon|strawberry)-mobile\.webp/.test(url)));
    await page.getByRole("button", { name: "Close Cap", exact: true }).click();
    await page.getByRole("button", { name: "Open Cap", exact: true }).waitFor();
    const bottle = page.getByRole("button", { name: "Bottle cap", exact: true });
    await bottle.press("Enter");
    await page.getByRole("button", { name: "Close Cap", exact: true }).waitFor();
    assert.equal(await bottle.getAttribute("aria-pressed"), "true");
    await bottle.press("Space");
    await page.getByRole("button", { name: "Open Cap", exact: true }).waitFor();
    assert.equal(await bottle.getAttribute("aria-pressed"), "false");
    for (const fruit of ["blueberry", "lemon", "strawberry", "avocado"]) {
      await page.getByRole("button", { name: "Next model", exact: true }).click();
      await page.locator(`.pc-orchard[data-fruit="${fruit}"][data-active=true]`).waitFor();
    }
    await page.locator(".pc-details").scrollIntoViewIfNeeded();
    await page.locator(".pc-details .pc-photo[data-active=true]").waitFor();
    assert.deepEqual(errors, []);
    // Offline emulation alone can leave service worker network access enabled.
    await stop();
    const offline = await page.goto(site + "/shipping-returns");
    assert.ok(offline.fromServiceWorker());
    assert.equal(offline.status(), 503);
    await page.getByText("You're offline").waitFor();
  });
});
