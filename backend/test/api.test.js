import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import { adminCrudHandlers } from "../src/admin-crud.js";
import { escapeCsvCell } from "../src/analytics.js";
import { createApp } from "../src/app.js";
import { catalogHandlers, demoVariantId } from "../src/catalog.js";
import { gatewayConfigured, getConfig, paymentsEnabled, webhookConfigured } from "../src/config.js";
import { ApiError, requestLogger } from "../src/http.js";
import { AuditEvent, Coupon, Inventory, NotificationJob } from "../src/models/index.js";
import { dispatchAbandonedCartReminders, dispatchOrderNotification } from "../src/notifications.js";
import { createRazorpayClient, verifyWebhookSignature } from "../src/razorpay.js";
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
  const multiReq = await testApi(context, { FRONTEND_ORIGIN: "https://purecap.cv,https://purecap-uvc-store.vercel.app" });
  const allowedPrimary = await multiReq("/auth/refresh", jsonPost({}, { Origin: "https://purecap.cv" }));
  assert.notEqual(allowedPrimary.status, 403);
  const allowedFallback = await multiReq("/auth/refresh", jsonPost({}, { Origin: "https://purecap-uvc-store.vercel.app" }));
  assert.notEqual(allowedFallback.status, 403);
  const rejectedForeign = await multiReq("/auth/refresh", jsonPost({}, { Origin: "https://evil.example" }));
  assert.equal(rejectedForeign.status, 403);
  const malformedLogin = await request("/auth/login", jsonPost({ email: "invalid", password: "x" }));
  assert.equal(malformedLogin.status, 400);
  const noSession = await request("/auth/logout", jsonPost({}));
  assert.equal(noSession.status, 204);
});

test("production without a database keeps liveness available and omits demo content", async (context) => {
  const request = await testApi(context, { NODE_ENV: "production", AUTH_DELIVERY: "console" });
  assert.equal((await request("/health")).status, 200);
  const responseReady = await request("/health/ready");
  assert.equal(responseReady.status, 503);
  const ready = await responseReady.json();
  assert.equal(ready.data.status, "unavailable");
  assert.equal(ready.data.catalogMode, "unavailable");
  const response = await request("/products");
  assert.equal(response.status, 503);
  assert.equal((await response.json()).error.code, "CATALOG_UNAVAILABLE");
});

test("a configured but unavailable database fails readiness without failing liveness", async (context) => {
  const request = await testApi(context, { MONGODB_URI: "invalid://local-test" });
  assert.equal((await request("/health")).status, 200);
  const ready = await request("/health/ready");
  assert.equal(ready.status, 503);
  assert.equal((await ready.json()).data.catalogMode, "unavailable");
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
  const badTrack = await request("/orders/track", jsonPost({ token: "invalid-token" }));
  assert.equal(badTrack.status, 503);
});

test("newsletter schemas accept consent/tokens and model invariants validate", async (context) => {
  const secret = "0123456789abcdef0123456789abcdef";
  const request = await testApi(context, { AUTH_CHALLENGE_SECRET: secret });

  // Subscribe with consent: true passes validation and hits DB check (503 in no-DB mode), not 400.
  const subscribeWithConsent = await request("/newsletter/subscribe", jsonPost({ email: "buyer@example.com", consent: true }));
  assert.equal(subscribeWithConsent.status, 503);
  assert.equal((await request("/newsletter/subscribe", jsonPost({ email: "buyer@example.com" }))).status, 400);
  assert.equal((await request("/newsletter/unsubscribe", jsonPost({ email: "buyer@example.com" }))).status, 401);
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

test("CSV escaping neutralizes formulas and new models/handlers enforce boundaries", async (context) => {
  assert.equal(escapeCsvCell("2026-12-04"), "2026-12-04");
  assert.equal(escapeCsvCell("=CMD()"), "'=CMD()");
  assert.equal(escapeCsvCell("+1+1"), "'+1+1");
  assert.equal(escapeCsvCell("-10"), "'-10");
  assert.equal(escapeCsvCell("@SUM(A1)"), "'@SUM(A1)");
  assert.equal(escapeCsvCell("  +1"), "'  +1");
  assert.equal(escapeCsvCell("＝1"), "'＝1");
  assert.equal(escapeCsvCell('a,"b"'), '"a,""b"""');

  // Spare inventory, AuditEvent, and NotificationJob model validation
  const spareLot = new Inventory({ variantId: demoVariantId, kind: "spare", lotCode: "CAP-SPARE-1", onHand: 10 });
  await assert.doesNotReject(() => spareLot.validate());

  const audit = new AuditEvent({ actorId: demoVariantId, action: "inventory.hold", targetType: "Inventory", targetId: demoVariantId });
  await assert.doesNotReject(() => audit.validate());

  const notif = new NotificationJob({ dedupeKey: "order_shipped:1:2", kind: "order_shipped", recipientEmail: "buyer@example.com" });
  await assert.doesNotReject(() => notif.validate());

  // Admin variant/audit/notification routes require staff auth
  const request = await testApi(context);
  for (const path of [
    `/admin/products/000000000000000000000001`,
    `/admin/products/000000000000000000000001/variants`,
    "/admin/audit",
  ]) {
    assert.equal((await request(path)).status, 401);
  }

  // Catalog handler demo reads & disconnected-DB guards
  const catalog = catalogHandlers(getConfig());
  let captured;
  const mockRes = { status() { return this; }, json(payload) { captured = payload; return payload; } };
  await catalog.adminGet({ params: { id: "000000000000000000000001" } }, mockRes);
  assert.equal(captured.data.slug, "purecap-one");
  await catalog.adminListVariants({ params: { id: "000000000000000000000001" } }, mockRes);
  assert.equal(captured.data.length, 1);

  await assert.rejects(
    () => catalog.adminCreateVariant({ params: { id: "000000000000000000000001" }, body: {}, user: { _id: demoVariantId } }, mockRes),
    (error) => error instanceof ApiError && error.status === 503 && error.code === "CATALOG_UNAVAILABLE",
  );

  // Bulk media sign validates file types and sizes per file
  const crud = adminCrudHandlers(getConfig({
    CLOUDINARY_CLOUD_NAME: "demo-cloud",
    CLOUDINARY_API_KEY: "demo-key",
    CLOUDINARY_API_SECRET: "demo-secret",
  }));
  await crud.signMedia({
    body: {
      folder: "purecap",
      files: [
        { filename: "bottle.webp", contentType: "image/webp", sizeBytes: 512_000 },
        { filename: "script.svg", contentType: "image/svg+xml", sizeBytes: 4096 },
        { filename: "huge.png", contentType: "image/png", sizeBytes: 15_000_000 },
      ],
    },
  }, mockRes);
  assert.equal(captured.data.files.length, 3);
  assert.equal(captured.data.files[0].ok, true);
  assert.equal(captured.data.files[1].ok, false);
  assert.equal(captured.data.files[2].ok, false);

  // Disconnected DB guards for new admin CRUD & notification helpers
  await assert.rejects(
    () => crud.listAudit({}, mockRes),
    (error) => error instanceof ApiError && error.status === 503 && error.code === "SERVICE_UNAVAILABLE",
  );
  assert.deepEqual(
    await dispatchOrderNotification(getConfig(), { kind: "order_shipped", order: { _id: demoVariantId } }),
    { status: "skipped", reason: "db_unavailable" },
  );
  assert.deepEqual(
    await dispatchAbandonedCartReminders(getConfig()),
    { processed: 0, sent: 0, skipped: 0 },
  );

  // Public write routes enforce rate limits (newsletter subscribe allows 20 requests/15m)
  for (let i = 0; i < 20; i += 1) {
    const res = await request("/newsletter/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
    assert.notEqual(res.status, 429);
  }
  const rateLimited = await request("/newsletter/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  assert.equal(rateLimited.status, 429);

  // NoSQL operator injection & regex injection payloads are rejected at validation layer
  assert.equal(
    (await request("/auth/login", jsonPost({ email: { $ne: null }, password: { $ne: null } }))).status,
    400,
  );
  assert.equal(
    (await request("/orders/track/request", jsonPost({ reference: { $gt: "" }, email: "buyer@example.com" }))).status,
    400,
  );
  assert.equal((await request("/products?q[$ne]=x")).status, 400);
});

test("hosted checkout only permits test keys and rejects reused webhook credentials", () => {
  const environment = {
    NODE_ENV: "production", FRONTEND_ORIGIN: "https://shop.example.test",
    RAZORPAY_KEY_ID: "rzp_test_example", RAZORPAY_KEY_SECRET: "test-api-secret",
    RAZORPAY_WEBHOOK_SECRET: "test-hook-secret", SERVICEABLE_PIN_PREFIXES: "560",
    MONGODB_URI: "mongodb://localhost/store-test", JWT_ACCESS_SECRET: "a".repeat(32),
    JWT_REFRESH_SECRET: "b".repeat(32), AUTH_CHALLENGE_SECRET: "c".repeat(32),
  };
  assert.equal(paymentsEnabled(getConfig(environment)), true);
  const testEnv = { ...environment, RAZORPAY_TEST_ONLY: "true" };
  assert.equal(paymentsEnabled(getConfig(testEnv)), true);
  assert.throws(() => getConfig({ ...testEnv, RAZORPAY_KEY_ID: "rzp_live_example" }), /test key/);
  for (const name of Object.keys(environment).filter((k) => k !== "NODE_ENV")) {
    assert.equal(paymentsEnabled(getConfig({ ...environment, [name]: "" })), name === "RAZORPAY_WEBHOOK_SECRET", name);
  }
  assert.equal(paymentsEnabled(getConfig({ ...environment, RAZORPAY_KEY_ID: "rzp_live_example" })), false);
  const config = getConfig(environment);
  const raw = Buffer.from('{ "event": "order.paid" }');
  const signature = createHmac("sha256", config.razorpayWebhookSecret).update(raw).digest("hex");
  assert.equal(verifyWebhookSignature(config, raw, signature), true);
  assert.equal(verifyWebhookSignature(config, Buffer.from(JSON.stringify(JSON.parse(raw))), signature), false);
  for (const secret of ["", config.razorpayKeySecret]) {
    const incomplete = { ...config, razorpayWebhookSecret: secret };
    assert.equal(paymentsEnabled(incomplete), secret === "");
    assert.equal(verifyWebhookSignature(incomplete, raw, signature), false);
  }
});

test("every Razorpay provider operation requires a test key even without the optional flag", () => {
  for (const key of ["", "rzp_test_", "rzp_live_example", "rzp_test_invalid key"]) {
    const config = getConfig({ RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: "example", RAZORPAY_WEBHOOK_SECRET: "separate" });
    assert.equal(gatewayConfigured(config), false);
    assert.equal(webhookConfigured(config), false);
    assert.throws(() => createRazorpayClient(config), { code: "PAYMENTS_DISABLED" });
  }
});

test("the Razorpay credential check only reads a random receipt and rejects unexpected responses", async t => {
  const client = createRazorpayClient(getConfig({ RAZORPAY_KEY_ID: "rzp_test_example", RAZORPAY_KEY_SECRET: "example" }));
  const calls = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.match(url, /^https:\/\/api\.razorpay\.com\/v1\/orders\?count=1&receipt=PC-[0-9a-f-]{36}$/);
    assert.equal(options.method, "GET");
    assert.equal(options.body, undefined);
    assert.equal(options.redirect, "error");
    return Response.json({ entity: "collection", items: [] });
  });
  await client.checkCredentials();
  assert.equal(calls.mock.callCount(), 1);
  calls.mock.mockImplementation(async () => new Response("unexpected HTML"));
  await assert.rejects(client.checkCredentials(), { code: "INVALID_PROVIDER_RESPONSE" });
});

test("provider authentication failures are distinct from customer errors and hide provider details", async t => {
  const client = createRazorpayClient(getConfig({ RAZORPAY_KEY_ID: "rzp_test_example", RAZORPAY_KEY_SECRET: "example" }));
  let status = 401;
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({ error: { description: "sensitive provider detail" } }, { status }));
  for (const call of [() => client.checkCredentials(), () => client.createOrder({ amountPaise: 539800, receipt: "test" })]) {
    await assert.rejects(call(), error => {
      assert.equal(error.status, 503);
      assert.equal(error.code, "PAYMENT_PROVIDER_AUTH_FAILED");
      assert.equal(error.rejected, true);
      assert.doesNotMatch(error.message, /sensitive provider detail/);
      return true;
    });
  }
  status = 429;
  await assert.rejects(client.checkCredentials(), { status: 502, code: "PAYMENT_PROVIDER_ERROR", rejected: false });
});

test("the API logger records route templates without URL parameters or query values", t => {
  const log = t.mock.method(console, "info", () => {});
  const env = process.env.NODE_TEST_CONTEXT;
  try {
    delete process.env.NODE_TEST_CONTEXT;
    const req = { method: "GET", route: { path: "/orders/track/:token" }, originalUrl: "/orders/track/private-value?x=private-value" };
    requestLogger(req, { statusCode: 200, on: (_, finish) => finish() }, () => {});
    const line = log.mock.calls[0].arguments[0];
    assert.doesNotMatch(line, /private-value/);
    assert.equal(JSON.parse(line).route, req.route.path);
  } finally {
    if (env !== undefined) process.env.NODE_TEST_CONTEXT = env;
  }
});

test("production cookie actions check origins and API replies prohibit storage", async (context) => {
  const request = await testApi(context, { NODE_ENV: "production", FRONTEND_ORIGIN: "https://shop.example.test" });
  assert.equal((await request("/auth/logout", jsonPost({}))).status, 403);
  const allowed = await request("/auth/logout", jsonPost({}, { Origin: "https://shop.example.test" }));
  assert.equal(allowed.status, 204);
  assert.match(allowed.headers.get("cache-control"), /no-store/);
  const denied = await request("/checkout/session", jsonPost({}, { Origin: "https://elsewhere.example.test" }));
  assert.equal(denied.status, 403);
});
