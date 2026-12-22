import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";
import { chromium } from "playwright-core";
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
      await page.waitForLoadState("networkidle");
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

  await t.test("homepage interaction, install assets and offline fallback", async t => {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
    t.after(() => context.close());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(site);
    await page.waitForFunction(() => Boolean(navigator.serviceWorker.controller), null, { timeout: 15000 });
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
