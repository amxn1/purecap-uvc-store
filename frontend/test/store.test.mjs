import assert from "node:assert/strict";
import test from "node:test";
import { checkoutResult, canFulfill } from "../lib/order-status.ts";
import { apiBaseUrl, siteUrl } from "../lib/api-base.ts";

test("consent gates analytics, excludes sensitive routes and deduplicates checkout events", async t => {
  const saved = process.env;
  process.env = { ...saved, NEXT_PUBLIC_GA_MEASUREMENT_ID: "G-TEST1234" };
  t.after(() => { process.env = saved; });
  const metrics = await import("../lib/measurement.ts");
  for (const path of ["/admin", "/account", "/vendor", "/track/token", "/reset-password", "/orders/123", "/signup"]) {
    assert.equal(metrics.pageGroup(path), null);
  }
  assert.equal(metrics.pageGroup("/products/purecap-one"), "product");
  const values = new Map();
  const messages = [];
  let appended = 0;
  const frame = { remove() {}, contentWindow: { postMessage(message) { messages.push(message); } } };
  const storage = { getItem: k => values.get(k), setItem: (k, v) => values.set(k, v), removeItem: k => values.delete(k) };
  const mocks = {
    localStorage: storage, sessionStorage: storage, location: { origin: "https://example.test" },
    document: { createElement: () => frame, body: { append(node) { appended++; node.onload(); } } },
  };
  for (const [key, value] of Object.entries(mocks)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => previous ? Object.defineProperty(globalThis, key, previous) : Reflect.deleteProperty(globalThis, key));
  }
  metrics.trackPage("shop");
  assert.equal(appended, 0);
  values.set(metrics.preference, "yes");
  assert.equal(metrics.startVisit(), true);
  assert.equal(metrics.startVisit(), false);
  metrics.trackPage("shop");
  metrics.trackRegistration();
  const items = [{ quantity: 1, variantId: "red", pricePaise: 299900, email: "private@example.test", phone: "55555555" }];
  for (const event of ["begin_checkout", "purchase", "purchase"]) metrics.trackOrder(event, "order-1", "INR", 305900, 6000, items);
  assert.equal(appended, 1);
  assert.deepEqual(messages.map(m => m.event), ["page_view", "sign_up", "begin_checkout", "purchase"]);
  assert.equal(messages.at(-1).params.value, 2999);
  assert.equal(messages.at(-1).params.shipping, 60);
  assert.doesNotMatch(JSON.stringify(messages), /private@|55555555/);
  values.set(metrics.preference, "no");
  metrics.stopMeasurement();
  metrics.trackRegistration();
  assert.equal(messages.length, 4);
});

test("pending, failed and refunded payments never show a successful checkout", () => {
  for (const paymentStatus of ["pending", "failed", "refunded", "unpaid"]) {
    const order = { paymentStatus, fulfillmentStatus: "pending" };
    assert.equal(checkoutResult(order).paid, false);
    assert.equal(canFulfill(order), false);
  }
  assert.equal(canFulfill({ paymentStatus: "unpaid", fulfillmentStatus: "processing", isDevelopmentFixture: true }), true);
});

test("captured orders distinguish stock holds and outstanding refunds", () => {
  const paid = { paymentStatus: "paid", fulfillmentStatus: "pending" };
  assert.equal(checkoutResult(paid).paid, true);
  assert.match(checkoutResult({ ...paid, fulfillmentStatus: "on_hold" }).detail, /stock/);
  assert.equal(canFulfill(paid), true);
  assert.equal(canFulfill({ ...paid, refunds: [{ status: "pending" }] }), false);
  assert.equal(canFulfill({ ...paid, paymentStatus: "partially_refunded" }), true);
});

test("server requests resolve the separate API and normalize service bindings", (t) => {
  const saved = process.env;
  process.env = { NEXT_PUBLIC_SITE_URL: "http://localhost:3000", NEXT_PUBLIC_API_BASE_URL: "http://localhost:5000/api/" };
  t.after(() => { process.env = saved; });
  assert.equal(apiBaseUrl(), "http://localhost:5000/api");
  process.env.BACKEND_API_URL = "https://api.example.test/";
  assert.equal(apiBaseUrl(), "https://api.example.test/api");
  process.env.BACKEND_API_URL = "https://api.example.test/api";
  assert.equal(apiBaseUrl(), "https://api.example.test/api");
  delete process.env.BACKEND_API_URL;
  process.env.NEXT_PUBLIC_API_BASE_URL = "/api";
  assert.equal(apiBaseUrl(), "http://localhost:3000/api");
});

test("blank site settings and browser API paths are normalized without exposing the server binding", t => {
  const saved = process.env;
  process.env = { NEXT_PUBLIC_SITE_URL: " ", NEXT_PUBLIC_API_BASE_URL: " " };
  t.after(() => { process.env = saved; delete globalThis.window; });
  assert.equal(siteUrl(), "https://purecap.cv");
  assert.equal(apiBaseUrl(), "http://localhost:5000/api");
  process.env.NEXT_PUBLIC_API_BASE_URL = " https://api.example.test/// ";
  assert.equal(apiBaseUrl(), "https://api.example.test/api");
  process.env.BACKEND_API_URL = "http://private-service/";
  globalThis.window = {};
  assert.equal(apiBaseUrl(), "https://api.example.test/api");
  process.env.NEXT_PUBLIC_API_BASE_URL = "/proxy/api///";
  assert.equal(apiBaseUrl(), "/proxy/api");
  process.env.NEXT_PUBLIC_API_BASE_URL = "";
  assert.equal(apiBaseUrl(), "/api");
});
