import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { createApp } from "../src/app.js";
import { demoVariantId } from "../src/catalog.js";
import { getConfig } from "../src/config.js";
import { ApiError } from "../src/http.js";
import { Coupon, Inventory } from "../src/models/index.js";
import { orderHandlers } from "../src/orders.js";

async function testApi(context, environment = {}) {
  const server = createApp(getConfig(environment)).listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  return function request(path, options) {
    return fetch(`http://127.0.0.1:${server.address().port}/api${path}`, options);
  };
}

function jsonPost(body, headers = {}) {
  return { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) };
}

test("development API serves the demo catalog and validates filters", async (context) => {
  const request = await testApi(context);
  const health = await request("/health");
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { data: { status: "ok" } });

  const listing = await (await request("/products?capacityMl=500&color=forest")).json();
  assert.equal(listing.meta.total, 1);
  assert.equal(listing.data[0].slug, "purecap-one");
  assert.equal(listing.data[0].variants[0].id, demoVariantId);
  assert.equal(listing.data[0].isDemo, true);
  const detail = await request("/products/purecap-one");
  assert.equal((await detail.json()).data.title, "PureCap One");
  const empty = await (await request("/products?capacityMl=1000")).json();
  assert.deepEqual(empty.data, []);
  assert.equal((await request("/products?sort=invalid")).status, 400);
});

test("server prices quote lines and leaves payment explicitly disabled", async (context) => {
  const request = await testApi(context, { SERVICEABLE_PIN_PREFIXES: "560", SHIPPING_FEE_PAISE: "6000" });
  const items = [{ variantId: demoVariantId, quantity: 2 }];
  const response = await request("/checkout/quote", jsonPost({ items, pinCode: "560001" }));
  const { data } = await response.json();
  assert.equal(response.status, 200);
  assert.equal(data.items[0].unitPricePaise, 299900);
  assert.equal(data.totalPaise, 605800);
  assert.equal(data.serviceable, true);
  assert.equal(data.paymentsEnabled, false);
  const discounted = await request("/checkout/quote", jsonPost({ items, pinCode: "560001", couponCode: "demo10" }));
  assert.equal((await discounted.json()).data.discountPaise, 59_980);
  assert.equal((await request("/checkout/quote", jsonPost({ items, couponCode: "UNKNOWN" }))).status, 422);
  const invalid = await request("/checkout/quote", jsonPost({ items: [{ variantId: "${unexpected}", quantity: 2 }] }));
  assert.equal(invalid.status, 400);
  assert.match(invalid.headers.get("X-Request-Id"), /^[a-f0-9-]+$/);
  const disabled = await request("/checkout/session", jsonPost({ items }));
  assert.equal(disabled.status, 503);
  assert.equal((await disabled.json()).error.code, "PAYMENTS_DISABLED");
});

test("protected APIs enforce sign-in and cookie actions reject foreign origins", async (context) => {
  const request = await testApi(context);
  for (const path of ["/account", "/orders", "/admin/dashboard", "/admin/orders"]) {
    const response = await request(path);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, "AUTH_REQUIRED");
  }
  const crossSite = await request("/auth/refresh", jsonPost({}, { Origin: "https://other.example" }));
  assert.equal(crossSite.status, 403);
  const malformedLogin = await request("/auth/login", jsonPost({ email: "invalid", password: "x" }));
  assert.equal(malformedLogin.status, 400);
  const noSession = await request("/auth/logout", jsonPost({}));
  assert.equal(noSession.status, 204);
});

test("production without a database keeps liveness available and omits demo content", async (context) => {
  const request = await testApi(context, { NODE_ENV: "production", AUTH_DELIVERY: "console" });
  assert.equal((await request("/health")).status, 200);
  const ready = await (await request("/health/ready")).json();
  assert.equal(ready.data.catalogMode, "unavailable");
  const response = await request("/products");
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "CATALOG_UNAVAILABLE");
});

test("admin product routes enforce staff auth and readiness reports catalog mode", async (context) => {
  const request = await testApi(context);
  const ready = await (await request("/health/ready")).json();
  assert.equal(ready.data.catalogMode, "demo");

  for (const path of ["/admin/products", "/admin/inventory", "/admin/coupons", "/admin/reviews", "/admin/customers", "/admin/staff"]) {
    const unauth = await request(path);
    assert.equal(unauth.status, 401);
    assert.equal((await unauth.json()).error.code, "AUTH_REQUIRED");
  }

  const badSubscribe = await request("/newsletter/subscribe", jsonPost({ email: "not-an-email" }));
  assert.equal(badSubscribe.status, 400);
  const badTrack = await request("/orders/track/invalid-token");
  assert.equal(badTrack.status, 503);
});

test("newsletter schemas accept consent/tokens and model invariants validate", async (context) => {
  const secret = "0123456789abcdef0123456789abcdef";
  const request = await testApi(context, { AUTH_CHALLENGE_SECRET: secret });

  // Subscribe with consent: true passes validation and hits DB check (503 in no-DB mode), not 400.
  const subscribeWithConsent = await request("/newsletter/subscribe", jsonPost({ email: "buyer@example.com", consent: true }));
  assert.equal(subscribeWithConsent.status, 503);
  const subscribeFalseConsent = await request("/newsletter/subscribe", jsonPost({ email: "buyer@example.com", consent: false }));
  assert.equal(subscribeFalseConsent.status, 400);

  // Unsubscribe rejects empty payload (400) and bad token (401), accepts valid HMAC token (503 without DB).
  assert.equal((await request("/newsletter/unsubscribe", jsonPost({}))).status, 400);
  assert.equal((await request("/newsletter/unsubscribe", jsonPost({ token: "bad.token" }))).status, 401);
  const payload = Buffer.from(JSON.stringify({
    purpose: "newsletter-unsubscribe",
    email: "buyer@example.com",
    exp: Date.now() + 60_000,
  })).toString("base64url");
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  const validTokenUnsub = await request("/newsletter/unsubscribe", jsonPost({ token: `${payload}.${sig}` }));
  assert.equal(validTokenUnsub.status, 503);

  // Coupon & Inventory model validation checks.
  const validCoupon = new Coupon({ code: "SAVE10", type: "fixed", value: 5000, minSubtotalPaise: 10000 });
  await assert.doesNotReject(() => validCoupon.validate());
  const badCoupon = new Coupon({ code: "OVER100", type: "percent", value: 120 });
  await assert.rejects(() => badCoupon.validate());

  const validLot = new Inventory({ variantId: demoVariantId, onHand: 5, reserved: 3, held: 2 });
  await assert.doesNotReject(() => validLot.validate());
  const badLot = new Inventory({ variantId: demoVariantId, onHand: 4, reserved: 3, held: 2 });
  await assert.rejects(() => badLot.validate());

  // Order handlers return 503 SERVICE_UNAVAILABLE cleanly when MongoDB is disconnected.
  const orders = orderHandlers(getConfig());
  await assert.rejects(
    () => orders.adminOrders({ query: {} }, {}),
    (error) => error instanceof ApiError && error.status === 503 && error.code === "SERVICE_UNAVAILABLE",
  );
  await assert.rejects(
    () => orders.ship({ params: { id: demoVariantId }, body: { carrier: "Delhivery", trackingId: "TRK1" }, user: { _id: demoVariantId } }, {}),
    (error) => error instanceof ApiError && error.status === 503 && error.code === "SERVICE_UNAVAILABLE",
  );
});
