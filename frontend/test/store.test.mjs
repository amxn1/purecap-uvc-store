import assert from "node:assert/strict";
import test from "node:test";
import { checkoutResult, canFulfill } from "../lib/order-status.ts";
import { apiBaseUrl } from "../lib/api-base.ts";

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
