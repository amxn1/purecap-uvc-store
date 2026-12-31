import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { mkdtemp, readFile, unlink, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runDatabaseCommand } from "../scripts/database.js";
import { once } from "node:events";
import test from "node:test";
import bcrypt from "bcryptjs";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
import { limitIdentity } from "../src/auth-limits.js";
import { getConfig } from "../src/config.js";
import { Coupon, Inventory, NewsletterSubscriber, NotificationJob, Order, PaymentAttempt, Reservation, User } from "../src/models/index.js";
import { dispatchAbandonedCartReminders } from "../src/notifications.js";
import { releaseExpiredReservations } from "../src/payments.js";

const TEST_ENV_BASE = {
  JWT_ACCESS_SECRET: "11111111111111111111111111111111",
  JWT_REFRESH_SECRET: "22222222222222222222222222222222",
  AUTH_CHALLENGE_SECRET: "33333333333333333333333333333333",
  AUTH_DELIVERY: "console",
  SERVICEABLE_PIN_PREFIXES: "560",
  SHIPPING_FEE_PAISE: "6000",
};

function jsonReq(method, body, headers = {}) {
  return {
    method,
    headers: { "Content-Type": "application/json", ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
}

function extractCookie(response, name) {
  const cookies = typeof response.headers.getSetCookie === "function"
    ? response.headers.getSetCookie()
    : [response.headers.get("set-cookie")].filter(Boolean);
  for (const header of cookies) {
    const match = new RegExp(`(?:^|,\\s*)${name}=([^;]+)`).exec(header);
    if (match) return `${name}=${match[1]}`;
  }
  return "";
}

test("live MongoDB replica-set integration suite", { timeout: 180_000 }, async (t) => {
  const replset = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const mongoUri = replset.getUri();
  const config = getConfig({ ...TEST_ENV_BASE, MONGODB_URI: mongoUri });
  await mongoose.connect(mongoUri);

  const app = createApp(config);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const baseUrl = `http://127.0.0.1:${server.address().port}/api`;

  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await replset.stop();
  });

  const apiFetch = (path, options) => fetch(`${baseUrl}${path}`, options);

  const ready = await apiFetch("/health/ready");
  assert.equal(ready.status, 200);
  assert.equal((await ready.json()).data.catalogMode, "mongodb");

  await t.test("shared authentication counters respect identity, purpose, expiry and concurrent requests", async t => {
    const now = (Math.floor(Date.now() / 900000) + 1) * 900000;
    t.mock.method(Date, "now", () => now);
    const headers = new Headers();
    const email = "counter@purecap.test";
    const reserve = (scope = "staff-login") => limitIdentity(config, scope, email, 2, headers);
    const attempts = await Promise.allSettled([reserve(), reserve(), reserve()]);
    assert.equal(attempts.filter(r => r.status === "fulfilled").length, 2);
    assert.equal(attempts.find(r => r.status === "rejected").reason.status, 429);
    assert.equal(headers.get("retry-after"), "900");
    await reserve("recovery");
    await limitIdentity(config, "staff-login", "other@purecap.test", 2, headers);
    const rows = await mongoose.model("AuthWindow").find({ expiresAt: new Date(now + 900000) }).lean();
    assert.equal(rows.length, 3);
    assert.ok(rows.every(row => row.expiresAt.getTime() === now + 900000));
    assert.doesNotMatch(JSON.stringify(rows), /@purecap/);
    Date.now.mock.mockImplementation(() => now + 900001);
    await reserve();
  });

  // Capture development OTP codes logged via console.info
  const capturedOtps = [];
  const origInfo = console.info;
  console.info = (...args) => {
    if (args[0] === "Development authentication code" && args[1]?.code) {
      capturedOtps.push(args[1].code);
      return;
    }
    origInfo(...args);
  };
  t.after(() => { console.info = origInfo; });

  await t.test("customer signup, OTP verification, refresh rotation, profile and blocking", async () => {
    const signup = await apiFetch("/auth/signup", jsonReq("POST", {
      name: "Test Buyer",
      email: "buyer@purecap.test",
      password: "Password123!",
    }));
    assert.equal(signup.status, 202);
    const { data: challenge } = await signup.json();
    const otp = capturedOtps.at(-1);
    assert.match(otp, /^\d{6}$/);

    const badOtp = await apiFetch("/auth/verify-otp", jsonReq("POST", {
      challengeId: challenge.challengeId,
      otp: otp === "000000" ? "111111" : "000000",
    }));
    assert.equal(badOtp.status, 401);

    const verified = await apiFetch("/auth/verify-otp", jsonReq("POST", {
      challengeId: challenge.challengeId,
      otp,
    }));
    assert.equal(verified.status, 200);
    const session = (await verified.json()).data;
    assert.equal(session.registered, true);
    const feedback = { rating: 4, comment: "  The size guide helped.  " };
    const buyer = { Authorization: `Bearer ${session.accessToken}` };
    assert.equal((await apiFetch("/account/feedback", jsonReq("POST", feedback))).status, 401);
    assert.equal((await apiFetch("/account/feedback", jsonReq("POST", { ...feedback, rating: 6 }, buyer))).status, 400);
    assert.equal((await apiFetch("/account/feedback", jsonReq("POST", feedback, buyer))).status, 201);
    assert.ok(session.accessToken);
    const cookie1 = extractCookie(verified, "customer_refresh");
    assert.ok(cookie1.startsWith("customer_refresh="));

    // Profile read & update
    const me = await apiFetch("/account", { headers: { Authorization: `Bearer ${session.accessToken}` } });
    assert.equal(me.status, 200);
    const updated = await apiFetch("/account", jsonReq("PATCH", { name: "Updated Buyer" }, {
      Authorization: `Bearer ${session.accessToken}`,
    }));
    assert.equal((await updated.json()).data.name, "Updated Buyer");

    // Refresh token rotation and replay detection
    const rotated = await apiFetch("/auth/refresh", jsonReq("POST", {}, { Cookie: cookie1 }));
    assert.equal(rotated.status, 200);
    const cookie2 = extractCookie(rotated, "customer_refresh");
    assert.notEqual(cookie2, cookie1);

    const replay = await apiFetch("/auth/refresh", jsonReq("POST", {}, { Cookie: cookie1 }));
    assert.equal(replay.status, 401);

    // Customer cannot access staff routes
    const adminDenied = await apiFetch("/admin/dashboard", {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    });
    assert.equal(adminDenied.status, 401);
  });

  // Seed super admin directly to drive staff & catalog flows
  const adminPasswordHash = await bcrypt.hash("AdminPass123!", 10);
  const rootAdmin = await User.create({
    name: "Root Admin",
    email: "admin@purecap.test",
    accountType: "staff",
    role: "super_admin",
    passwordHash: adminPasswordHash,
    verifiedAt: new Date(),
  });

  const adminLogin = await apiFetch("/admin/auth/login", jsonReq("POST", {
    email: "admin@purecap.test",
    password: "AdminPass123!",
  }));
  assert.equal(adminLogin.status, 200);
  const adminToken = (await adminLogin.json()).data.accessToken;
  const adminHeaders = { Authorization: `Bearer ${adminToken}` };

  await t.test("private feedback, anonymous traffic and verified customer reports", async () => {
    const headers = { Origin: "http://localhost:3000" };
    const count = data => apiFetch("/traffic", jsonReq("POST", data, headers));
    const view = { event: "view", page: "shop", visit: true };
    assert.equal((await count({ ...view, email: "no@example.test" })).status, 400);
    assert.equal((await count({ ...view, page: "/track/secret" })).status, 400);
    assert.equal((await count({ event: "purchase", page: "checkout" })).status, 400);
    assert.equal((await count(view)).status, 204);
    assert.equal((await count({ ...view, visit: false })).status, 204);
    assert.equal((await count({ event: "browserError", page: "cart" })).status, 204);
    const inbox = await (await apiFetch("/admin/feedback", { headers: adminHeaders })).json();
    assert.equal(inbox.data[0].comment, "The size guide helped.");
    assert.equal(inbox.data[0].rating, 4);
    assert.ok(!("email" in inbox.data[0]));
    const { data } = await (await apiFetch("/admin/analytics", { headers: adminHeaders })).json();
    assert.equal(data.activity.daily.length, 30);
    assert.equal(data.activity.pageViews.shop, 2);
    const total = key => data.activity.daily.reduce((n, row) => n + row[key], 0);
    assert.equal(total("visits"), 1);
    assert.equal(total("browserErrors"), 1);
    assert.equal(total("registrations"), 1);
    assert.equal(total("buyers"), 0);
    const csv = await apiFetch("/admin/analytics/acquisition", { headers: adminHeaders });
    assert.equal(csv.status, 200);
    assert.equal((await csv.text()).split("\r\n").length, 31);
    assert.equal((await apiFetch("/admin/analytics/acquisition?from=2025-12-31&to=2025-01-01", { headers: adminHeaders })).status, 400);
  });

  let productId;
  let primaryVariantId;
  let secondaryVariantId;
  let sellableLotId;

  await t.test("staff RBAC, multi-variant catalog, spare inventory isolation, and quote coupons", async () => {
    const overview = await apiFetch("/admin/dashboard", { headers: adminHeaders });
    assert.deepEqual((await overview.json()).data.services, {
      checkout: false, gateway: "Missing keys", webhook: false, authentication: true,
      email: "Local console", delivery: true, https: false,
    });
    const createStaff = await apiFetch("/admin/staff", jsonReq("POST", {
      name: "Ops Viewer",
      email: "ops@purecap.test",
      password: "OpsPassword123!",
      role: "staff",
      permissions: ["orders:read", "catalog:read", "dashboard:read"],
    }, adminHeaders));
    assert.equal(createStaff.status, 201);

    const opsLogin = await apiFetch("/admin/auth/login", jsonReq("POST", {
      email: "ops@purecap.test",
      password: "OpsPassword123!",
    }));
    const opsToken = (await opsLogin.json()).data.accessToken;
    const opsDashboard = await apiFetch("/admin/dashboard", { headers: { Authorization: `Bearer ${opsToken}` } });
    assert.equal(opsDashboard.status, 200);
    const opsOverview = (await opsDashboard.json()).data;
    assert.ok(!("services" in opsOverview));
    assert.deepEqual(opsOverview.actionNeeded, { refunds: 0 });
    for (const path of ["/admin/analytics", "/admin/analytics/acquisition", "/admin/feedback"]) {
      assert.equal((await apiFetch(path, { headers: { Authorization: `Bearer ${opsToken}` } })).status, 403);
    }

    assert.equal((await apiFetch("/admin/products", { headers: { Authorization: `Bearer ${opsToken}` } })).status, 200);
    assert.equal((await apiFetch("/admin/products", jsonReq("POST", { title: "Blocked", pricePaise: 1000 }, {
      Authorization: `Bearer ${opsToken}`,
    }))).status, 403);
    assert.equal((await apiFetch("/admin/staff", { headers: { Authorization: `Bearer ${opsToken}` } })).status, 403);

    const opsId = (await createStaff.json()).data.id;
    const change = await apiFetch("/admin/staff/" + opsId, jsonReq("PATCH", { permissions: ["dashboard:read"] }, adminHeaders));
    assert.equal(change.status, 200);
    assert.equal((await apiFetch("/admin/dashboard", { headers: { Authorization: "Bearer " + opsToken } })).status, 401);
    const stale = extractCookie(opsLogin, "staff_refresh");
    assert.ok(stale);
    assert.equal((await apiFetch("/admin/auth/refresh", jsonReq("POST", {}, { Cookie: stale }))).status, 401);
    const invalidStaff = await apiFetch("/admin/staff", jsonReq("POST", {
      name: "Test", email: "unused@purecap.test", password: "水".repeat(25)
    }, adminHeaders));
    assert.equal(invalidStaff.status, 400);

    // Super admin cannot block or demote themselves
    const selfBlock = await apiFetch(`/admin/staff/${rootAdmin._id}`, jsonReq("PATCH", { blocked: true }, adminHeaders));
    assert.equal(selfBlock.status, 409);
    const selfDemote = await apiFetch(`/admin/staff/${rootAdmin._id}`, jsonReq("PATCH", { role: "staff" }, adminHeaders));
    assert.equal(selfDemote.status, 409);
    assert.equal((await apiFetch("/admin/staff/" + rootAdmin.id.toUpperCase(),
      jsonReq("PATCH", { blocked: true }, adminHeaders))).status, 409);

    // Unsafe product imageUrl schemes/CSS-breaking characters are rejected
    for (const unsafeUrl of ["javascript:alert(1)", 'https://example.com/bottle.webp")', "http://insecure.example/a.jpg"]) {
      const badImage = await apiFetch("/admin/products", jsonReq("POST", {
        title: "Unsafe Product",
        pricePaise: 299900,
        imageUrl: unsafeUrl,
      }, adminHeaders));
      assert.equal(badImage.status, 400);
    }

    // Super admin creates product + adds second variant + updates variant
    const createdProd = await apiFetch("/admin/products", jsonReq("POST", {
      title: "PureCap Terra",
      slug: "purecap-terra",
      pricePaise: 299900,
      capacityMl: 500,
      color: "Forest",
      colorCode: "#2d4c37",
      availableQuantity: 4,
    }, adminHeaders));
    assert.equal(createdProd.status, 201);
    const prodData = (await createdProd.json()).data;
    productId = prodData.id;
    primaryVariantId = prodData.variants[0].id;

    const addedVar = await apiFetch(`/admin/products/${productId}/variants`, jsonReq("POST", {
      capacityMl: 750,
      color: "Slate",
      colorCode: "#39566e",
      pricePaise: 349900,
      availableQuantity: 6,
    }, adminHeaders));
    assert.equal(addedVar.status, 201);
    secondaryVariantId = (await addedVar.json()).data.id;

    const patchedVar = await apiFetch(`/admin/variants/${secondaryVariantId}`, jsonReq("PATCH", {
      pricePaise: 359900,
    }, adminHeaders));
    assert.equal(patchedVar.status, 200);
    assert.equal((await patchedVar.json()).data.pricePaise, 359900);

    // Receive a SPARE inventory lot and confirm it does NOT count toward sellable storefront availability
    const spareRes = await apiFetch("/admin/inventory", jsonReq("POST", {
      variantId: primaryVariantId,
      kind: "spare",
      lotCode: "SPARE-CAP-01",
      onHand: 50,
      lowStockThreshold: 5,
    }, adminHeaders));
    assert.equal(spareRes.status, 201);

    await Inventory.collection.updateOne({ variantId: new mongoose.Types.ObjectId(primaryVariantId), kind: "sellable" }, { $unset: { kind: "" } });
    const invList = await (await apiFetch("/admin/inventory?kind=sellable", { headers: adminHeaders })).json();
    const sellableLot = invList.data.find((l) => l.variantId === primaryVariantId);
    assert.ok(sellableLot);
    sellableLotId = sellableLot.id;

    const publicProd = await (await apiFetch("/products/purecap-terra")).json();
    assert.equal(publicProd.data.variants.length, 2);
    assert.equal(publicProd.data.variants[0].availableQuantity, 4);

    // Coupon + quote check
    const couponRes = await apiFetch("/admin/coupons", jsonReq("POST", {
      code: "PURE10",
      type: "percent",
      value: 10,
      minSubtotalPaise: 100000,
      usageLimit: 5,
    }, adminHeaders));
    assert.equal(couponRes.status, 201);

    const quoteRes = await apiFetch("/checkout/quote", jsonReq("POST", {
      items: [{ variantId: primaryVariantId, quantity: 2 }],
      pinCode: "560001",
      couponCode: "PURE10",
    }));
    assert.equal(quoteRes.status, 200);
    const quote = (await quoteRes.json()).data;
    assert.equal(quote.subtotalPaise, 599800);
    assert.equal(quote.discountPaise, 59980);
    assert.equal(quote.shippingPaise, 6000);
    assert.equal(quote.totalPaise, 545820);
  });

  await t.test("vendors can report stock only for their assigned inventory lots", async () => {
    const inventoryPath = "/admin/vendor/inventory";
    const assignmentPath = `/admin/inventory/${sellableLotId}/vendor`;
    const lotPath = `${inventoryPath}/${sellableLotId}`;
    async function createVendor(name) {
      const email = `${name}@purecap.test`;
      const password = "StockReport123!";
      const response = await apiFetch("/admin/staff", jsonReq("POST", {
        name, email, password, role: "vendor", permissions: ["inventory:write"],
      }, adminHeaders));
      assert.equal(response.status, 201);
      const { data: vendor } = await response.json();
      assert.deepEqual(vendor.permissions, []);
      const login = await apiFetch("/admin/auth/login", jsonReq("POST", { email, password }));
      assert.equal(login.status, 200);
      const { data: session } = await login.json();
      return { id: vendor.id, headers: { Authorization: `Bearer ${session.accessToken}` } };
    }
    const first = await createVendor("first-vendor");
    const second = await createVendor("second-vendor");
    const get = (path, headers) => apiFetch(path, { headers });
    const put = (path, data, headers) => apiFetch(path, jsonReq("PUT", data, headers));
    assert.equal((await get(inventoryPath)).status, 401);
    assert.equal((await get(inventoryPath, adminHeaders)).status, 403);
    assert.equal((await get("/admin/orders", first.headers)).status, 403);
    assert.equal((await get("/admin/inventory", first.headers)).status, 403);
    assert.equal((await put(assignmentPath, { vendorId: first.id }, first.headers)).status, 403);
    assert.equal((await put(assignmentPath, { vendorId: first.id }, adminHeaders)).status, 200);
    const assigned = (await (await get(inventoryPath, first.headers)).json()).data.lots;
    assert.deepEqual(assigned.map(lot => lot.id), [sellableLotId]);
    assert.deepEqual((await (await get(inventoryPath, second.headers)).json()).data.lots, []);
    assert.equal((await put(lotPath, { quantity: 12 }, second.headers)).status, 404);
    const before = await Inventory.findById(sellableLotId).lean();
    assert.equal((await put(lotPath, { quantity: 12 }, first.headers)).status, 200);
    const after = await Inventory.findById(sellableLotId).lean();
    assert.equal(after.vendorReport.quantity, 12);
    assert.equal(after.onHand, before.onHand);
    assert.equal((await put(assignmentPath, { vendorId: second.id }, adminHeaders)).status, 200);
    assert.equal((await put(lotPath, { quantity: 4 }, first.headers)).status, 404);
    assert.equal((await (await get(inventoryPath, second.headers)).json()).data.lots[0].report, null);
    assert.equal((await put(assignmentPath, { vendorId: null }, adminHeaders)).status, 200);
  });

  await t.test("cart merge, addresses, wishlist, batch holds, transactional fulfillment, reviews, soft-archive, and audit", async () => {
    // Re-login buyer
    const login = await apiFetch("/auth/login", jsonReq("POST", {
      email: "buyer@purecap.test",
      password: "Password123!",
    }));
    const { data: ch } = await login.json();
    const verify = await apiFetch("/auth/verify-otp", jsonReq("POST", {
      challengeId: ch.challengeId,
      otp: capturedOtps.at(-1),
    }));
    const buyerSession = (await verify.json()).data;
    assert.equal(buyerSession.registered, undefined);
    const buyerHeaders = { Authorization: `Bearer ${buyerSession.accessToken}` };

    // Cart PUT + merge caps excess stock
    await apiFetch("/cart", jsonReq("PUT", { items: [{ variantId: primaryVariantId, quantity: 3 }] }, buyerHeaders));
    const merged = await apiFetch("/cart/merge", jsonReq("POST", { items: [{ variantId: primaryVariantId, quantity: 5 }] }, buyerHeaders));
    assert.equal(merged.status, 200);
    const mergeData = (await merged.json()).data;
    assert.equal(mergeData.items[0].quantity, 4);
    assert.equal(mergeData.adjustments.length, 1);

    // Addresses & Wishlist CRUD
    const addr = await apiFetch("/account/addresses", jsonReq("POST", {
      name: "Buyer Home",
      phone: "9876543210",
      line1: "12 MG Road",
      city: "Bengaluru",
      state: "Karnataka",
      pincode: "560001",
    }, buyerHeaders));
    assert.equal(addr.status, 201);
    const addrId = (await addr.json()).data.id;
    assert.equal((await apiFetch(`/account/addresses/${addrId}`, jsonReq("PATCH", { city: "Bangalore" }, buyerHeaders))).status, 200);
    assert.equal((await apiFetch(`/account/addresses/${addrId}`, { method: "DELETE", headers: buyerHeaders })).status, 204);

    assert.equal((await apiFetch("/account/wishlist", jsonReq("POST", { variantId: primaryVariantId }, buyerHeaders))).status, 200);
    const wishList = await (await apiFetch("/account/wishlist", { headers: buyerHeaders })).json();
    assert.equal(wishList.data.length, 1);
    assert.equal((await apiFetch(`/account/wishlist/${primaryVariantId}`, { method: "DELETE", headers: buyerHeaders })).status, 204);

    const lineId = new mongoose.Types.ObjectId();
    await Inventory.updateOne({ _id: sellableLotId }, { $inc: { reserved: 1 } });
    // Create an allocated Order for the buyer
    const order = await Order.create({
      reference: "ORD-TEST-001",
      userId: buyerSession.user.id,
      shippingAddress: {
        name: "Updated Buyer",
        phone: "9876543210",
        line1: "12 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
        country: "IN",
      },
      items: [{
        _id: lineId,
        productId,
        variantId: primaryVariantId,
        sku: "PURECAP-TERRA-500",
        title: "PureCap Terra",
        capacityMl: 500,
        color: "Forest",
        quantity: 1,
        unitPricePaise: 299900,
        totalPaise: 299900,
      }],
      allocations: [{
        lineId,
        inventoryId: sellableLotId,
        quantity: 1,
      }],
      subtotalPaise: 299900,
      totalPaise: 299900,
      paymentStatus: "paid",
      paidAt: new Date(),
      fulfillmentStatus: "pending",
      isDevelopmentFixture: false,
    });

    // Review rejected before delivery
    const earlyReview = await apiFetch("/products/purecap-terra/reviews", jsonReq("POST", {
      rating: 5,
      text: "Great bottle!",
    }, buyerHeaders));
    assert.equal(earlyReview.status, 403);

    // Move to processing
    assert.equal((await apiFetch(`/admin/orders/${order._id}/status`, jsonReq("PATCH", { status: "processing" }, adminHeaders))).status, 200);

    // Quality hold blocks shipment and reports affected order
    const holdRes = await apiFetch(`/admin/inventory/${sellableLotId}/hold`, jsonReq("POST", { reason: "Seal check" }, adminHeaders));
    assert.equal(holdRes.status, 200);
    const holdData = (await holdRes.json()).data;
    assert.equal(holdData.affectedOrders.length, 1);
    assert.equal(holdData.affectedOrders[0].reference, "ORD-TEST-001");

    const blockedShip = await apiFetch(`/admin/orders/${order._id}/shipments`, jsonReq("POST", {
      carrier: "Delhivery",
      trackingId: "DLV-123",
    }, adminHeaders));
    assert.equal(blockedShip.status, 409);

    // Release hold -> ship -> deliver (transactional)
    assert.equal((await apiFetch(`/admin/inventory/${sellableLotId}/release`, jsonReq("POST", {}, adminHeaders))).status, 200);
    await Inventory.updateOne({ _id: sellableLotId }, { $set: { reserved: 0 } });
    const missingStock = await apiFetch(`/admin/orders/${order._id}/shipments`, jsonReq("POST", {
      carrier: "Delhivery", trackingId: "NO-STOCK",
    }, adminHeaders));
    assert.equal(missingStock.status, 409);
    assert.equal((await Order.findById(order._id)).fulfillmentStatus, "processing");
    await Inventory.updateOne({ _id: sellableLotId }, { $set: { reserved: 1 } });
    const shipped = await apiFetch(`/admin/orders/${order._id}/shipments`, jsonReq("POST", {
      carrier: "Delhivery",
      trackingId: "DLV-123",
      trackingUrl: "https://track.example.com/DLV-123",
    }, adminHeaders));
    assert.equal(shipped.status, 201);
    const shipmentId = (await shipped.json()).data.id;

    const delivered = await apiFetch(`/admin/shipments/${shipmentId}`, jsonReq("PATCH", { status: "delivered" }, adminHeaders));
    assert.equal(delivered.status, 200);

    // Deduplicated lifecycle notifications recorded
    const notifCount = await NotificationJob.countDocuments({ orderId: order._id });
    assert.equal(notifCount, 2);

    // Post-delivery review -> moderate -> verify rating summary
    const revRes = await apiFetch("/products/purecap-terra/reviews", jsonReq("POST", {
      rating: 5,
      title: "Clean & solid",
      text: "Easy to wash gasket and reliable cycle.",
    }, buyerHeaders));
    assert.equal(revRes.status, 201);
    const reviewId = (await revRes.json()).data.id;

    assert.equal((await apiFetch(`/admin/reviews/${reviewId}`, jsonReq("PATCH", { status: "published" }, adminHeaders))).status, 200);
    const pubReviews = await (await apiFetch("/products/purecap-terra/reviews")).json();
    assert.equal(pubReviews.data.length, 1);
    const refreshedProd = await (await apiFetch("/products/purecap-terra")).json();
    assert.equal(refreshedProd.data.ratingSummary.average, 5);
    assert.equal(refreshedProd.data.ratingSummary.count, 1);

    // Soft-archiving: ordered product/variant archives instead of deleting; unordered variant deletes
    const delUnorderedVar = await apiFetch(`/admin/variants/${secondaryVariantId}`, { method: "DELETE", headers: adminHeaders });
    assert.equal((await delUnorderedVar.json()).data.deleted, true);

    const delOrderedProd = await apiFetch(`/admin/products/${productId}`, { method: "DELETE", headers: adminHeaders });
    const delProdData = (await delOrderedProd.json()).data;
    assert.equal(delProdData.archived, true);
    assert.equal(delProdData.deleted, false);

    // Audit log & Analytics CSV export
    const auditData = await (await apiFetch("/admin/audit", { headers: adminHeaders })).json();
    assert.ok(auditData.data.length >= 5);
    const analyticsData = await (await apiFetch("/admin/analytics", { headers: adminHeaders })).json();
    assert.equal(analyticsData.data.paidOrders, 1);
    assert.equal(analyticsData.data.activity.daily.reduce((n, day) => n + day.buyers, 0), 1);
    assert.equal(analyticsData.data.revenuePaise, 299900);
    const csvRes = await apiFetch("/admin/analytics/export", { headers: adminHeaders });
    assert.equal(csvRes.status, 200);
    assert.match(await csvRes.text(), /date_utc,paid_orders,gross_collected_paise/);

    // Newsletter opt-in + abandoned cart reminder skipping recent purchaser
    await apiFetch("/newsletter/subscribe", jsonReq("POST", { email: "buyer@purecap.test", consent: true }));
    assert.equal(await NewsletterSubscriber.countDocuments({ email: "buyer@purecap.test", status: "subscribed" }), 1);
    const abSummary = await dispatchAbandonedCartReminders(config, { olderThanHours: 0 });
    assert.equal(abSummary.sent, 0);
  });

  await t.test("Razorpay checkout, last-unit contention, expired reservations, webhooks, and idempotent refunds", async (t) => {
    const rzpKeyId = "rzp_test_mockkey";
    const rzpKeySecret = "mock_razorpay_secret_key_12345";
    const rzpWebhookSecret = "mock_webhook_secret_12345";
    let rzpOrderSeq = 0;
    let rzpRefundCalls = 0;
    const mockOrders = new Map();
    let paymentState = "captured";
    let refundState = "processed";

    const rzpConfig = {
      ...getConfig({
        ...TEST_ENV_BASE,
        MONGODB_URI: mongoUri,
        RAZORPAY_KEY_ID: rzpKeyId,
        RAZORPAY_KEY_SECRET: rzpKeySecret,
        RAZORPAY_WEBHOOK_SECRET: rzpWebhookSecret,
      }),
      razorpayClient: {
        async createOrder({ amountPaise, currency, receipt }) {
          rzpOrderSeq += 1;
          const id = `order_mock_${rzpOrderSeq}`;
          mockOrders.set(id, { amount: amountPaise, currency, receipt });
          return { id, amount: amountPaise, currency, receipt, status: "created" };
        },
        async fetchPayment(paymentId) {
          const orderEntry = [...mockOrders.entries()].at(-1);
          return {
            id: paymentId,
            order_id: orderEntry?.[0],
            amount: orderEntry?.[1].amount,
            currency: orderEntry?.[1].currency,
            status: paymentState,
          };
        },
        async createRefund({ paymentId, amountPaise }) {
          rzpRefundCalls += 1;
          return { id: `rfnd_mock_${rzpRefundCalls}`, payment_id: paymentId, amount: amountPaise, status: refundState };
        },
      },
    };

    const payApp = createApp(rzpConfig);
    const payServer = payApp.listen(0, "127.0.0.1");
    await once(payServer, "listening");
    const payUrl = `http://127.0.0.1:${payServer.address().port}/api`;
    const payFetch = (path, options) => fetch(`${payUrl}${path}`, options);
    function webhook(eventId, event, payload) {
      const body = JSON.stringify({ event, payload });
      return payFetch("/webhooks/payments/razorpay", {
        method: "POST", body,
        headers: {
          "Content-Type": "application/json",
          "X-Razorpay-Event-Id": eventId,
          "X-Razorpay-Signature": createHmac("sha256", rzpWebhookSecret).update(body).digest("hex"),
        },
      });
    }

    try {
      // Create a 1-unit product to test last-unit concurrency
      const prodRes = await payFetch("/admin/products", jsonReq("POST", {
        title: "PureCap Limited",
        slug: "purecap-limited",
        pricePaise: 299900,
        capacityMl: 500,
        color: "Forest",
        colorCode: "#2d4c37",
        availableQuantity: 1,
      }, adminHeaders));
      assert.equal(prodRes.status, 201);
      const limitedVarId = (await prodRes.json()).data.variants[0].id;

      // Quote reports paymentsEnabled: true
      const quoteRes = await payFetch("/checkout/quote", jsonReq("POST", {
        items: [{ variantId: limitedVarId, quantity: 1 }],
        pinCode: "560001",
      }));
      assert.equal((await quoteRes.json()).data.paymentsEnabled, true);

      const address = {
        name: "Guest Buyer",
        phone: "9876543210",
        line1: "42 Indiranagar",
        city: "Bengaluru",
        state: "Karnataka",
        pincode: "560001",
      };

      await t.test("hosted test checkout verifies Razorpay without storing sales or touching inventory", async t => {
        const origin = "https://purecap.cv";
        const hosted = { ...rzpConfig, production: true, frontendOrigin: origin, frontendOrigins: [origin],
          razorpayKeyId: "rzp_test_example", razorpayWebhookSecret: rzpWebhookSecret };
        const web = createApp(hosted).listen(0, "127.0.0.1");
        await once(web, "listening");
        t.after(() => { paymentState = "captured"; web.close(); });
        const post = (path, body) => fetch(`http://127.0.0.1:${web.address().port}/api/checkout/${path}`,
          jsonReq("POST", body, { Origin: origin }));
        const input = { items: [{ variantId: limitedVarId, quantity: 1 }], pinCode: "560001" };
        const quote = (await (await post("quote", input)).json()).data;
        assert.ok(quote.isolated && quote.testMode && quote.paymentsEnabled);
        const body = { ...input, expectedTotalPaise: quote.totalPaise, idempotencyKey: "test-isolation" };
        const before = await Order.countDocuments();
        assert.equal((await post("session", { ...body, expectedTotalPaise: 100 })).status, 409);
        const session = await post("session", body);
        assert.equal(session.status, 201);
        const { data: { orderId, razorpayOrderId, keyId } } = await session.json();
        assert.equal(keyId, hosted.razorpayKeyId);
        assert.equal((await (await post("session", body)).json()).data.razorpayOrderId, razorpayOrderId);
        const razorpayPaymentId = "pay_test123";
        const verify = { orderId, razorpayOrderId, razorpayPaymentId,
          razorpaySignature: createHmac("sha256", rzpKeySecret).update(razorpayOrderId + "|" + razorpayPaymentId).digest("hex") };
        assert.equal((await post("verify", { ...verify, razorpaySignature: "invalid" })).status, 400);
        paymentState = "authorized";
        assert.equal((await post("verify", verify)).status, 202);
        paymentState = "captured";
        const original = mockOrders.get(razorpayOrderId);
        original.amount += 1;
        assert.equal((await post("verify", verify)).status, 422);
        original.amount -= 1;
        const signedCapture = amount => {
          const raw = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: {
            order_id: razorpayOrderId, id: razorpayPaymentId, amount, currency: "INR", status: "captured",
          } } } });
          return fetch("http://127.0.0.1:" + web.address().port + "/api/webhooks/payments/razorpay", {
            method: "POST", body: raw, headers: {
              "Content-Type": "application/json", "X-Razorpay-Event-Id": "hosted-" + amount,
              "X-Razorpay-Signature": createHmac("sha256", rzpWebhookSecret).update(raw).digest("hex"),
            },
          });
        };
        assert.equal((await signedCapture(original.amount + 1)).status, 422);
        assert.equal((await signedCapture(original.amount)).status, 200);
        assert.equal((await (await signedCapture(original.amount)).json()).data.duplicate, true);
        paymentState = "authorized"; // The signed webhook already confirmed this test payment.
        const result = (await (await post("verify", verify)).json()).data;
        assert.ok(result.isolated && result.paymentStatus === "paid");
        assert.equal((await post("verify", verify)).status, 200);
        assert.equal((await post("session", body)).status, 409);
        assert.equal(await Order.countDocuments(), before);
        assert.equal((await Inventory.findOne({ variantId: limitedVarId })).reserved, 0);
      });

      await t.test("a stale quoted total cannot reserve inventory", async () => {
        const response = await payFetch("/checkout/session", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 1 }], shippingAddress: address,
          guestEmail: "quote@purecap.test", idempotencyKey: "quote-mismatch", expectedTotalPaise: 101,
        }));
        assert.equal(response.status, 409);
        assert.equal((await response.json()).error.code, "QUOTE_CHANGED");
        assert.equal((await Inventory.findOne({ variantId: limitedVarId })).reserved, 0);
      });

      await t.test("inconsistent provider order responses cancel checkout and restore inventory", async () => {
        const original = rzpConfig.razorpayClient.createOrder;
        rzpConfig.razorpayClient.createOrder = async (input) => ({ ...await original(input), amount: 1 });
        try {
          const response = await payFetch("/checkout/session", jsonReq("POST", {
            items: [{ variantId: limitedVarId, quantity: 1 }], shippingAddress: address,
            guestEmail: "verify@purecap.test", idempotencyKey: "provider-response",
          }));
          assert.equal(response.status, 502);
          assert.equal((await Inventory.findOne({ variantId: limitedVarId })).reserved, 0);
        } finally {
          rzpConfig.razorpayClient.createOrder = original;
        }
      });

      await t.test("a failed attempt insert releases reserved stock", async t => {
        t.mock.method(PaymentAttempt, "create", async () => { throw new Error("Simulated insert failure"); });
        const response = await payFetch("/checkout/session", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 1 }], shippingAddress: address,
          guestEmail: "insert@purecap.test", idempotencyKey: "attempt-insert-failure",
        }));
        assert.equal(response.status, 500);
        assert.equal((await Inventory.findOne({ variantId: limitedVarId })).reserved, 0);
      });

      // Concurrent last-unit checkout contention: exactly 1 succeeds, 1 gets 409
      const [c1, c2] = await Promise.all([
        payFetch("/checkout/session", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 1 }],
          shippingAddress: address,
          guestEmail: "guest1@purecap.test",
          idempotencyKey: "idem-race-1",
        })),
        payFetch("/checkout/session", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 1 }],
          shippingAddress: address,
          guestEmail: "guest2@purecap.test",
          idempotencyKey: "idem-race-2",
        })),
      ]);
      const statuses = [c1.status, c2.status].sort((a, b) => a - b);
      assert.deepEqual(statuses, [201, 409]);

      const winnerRes = c1.status === 201 ? c1 : c2;
      const winner = (await winnerRes.json()).data;
      const winnerKey = c1.status === 201 ? "idem-race-1" : "idem-race-2";

      // Idempotent replay returns same razorpayOrderId without creating another order
      const ordersBeforeReplay = rzpOrderSeq;
      const replayRes = await payFetch("/checkout/session", jsonReq("POST", {
        items: [{ variantId: limitedVarId, quantity: 1 }],
        shippingAddress: address,
        guestEmail: c1.status === 201 ? "guest1@purecap.test" : "guest2@purecap.test",
        idempotencyKey: winnerKey,
      }));
      assert.equal(replayRes.status, 200);
      assert.equal((await replayRes.json()).data.razorpayOrderId, winner.razorpayOrderId);
      assert.equal(rzpOrderSeq, ordersBeforeReplay);

      // Guest idempotencyKey cannot be hijacked by another guestEmail
      const hijackRes = await payFetch("/checkout/session", jsonReq("POST", {
        items: [{ variantId: limitedVarId, quantity: 1 }],
        shippingAddress: address,
        guestEmail: "attacker@purecap.test",
        idempotencyKey: winnerKey,
      }));
      assert.equal(hijackRes.status, 409);

      // Invalid signature rejected
      const badVerify = await payFetch("/checkout/verify", jsonReq("POST", {
        orderId: winner.orderId,
        razorpayOrderId: winner.razorpayOrderId,
        razorpayPaymentId: "pay_mock_1",
        razorpaySignature: "0".repeat(64),
      }));
      assert.equal(badVerify.status, 400);

      // Valid signature reconciles order, commits reservation, sends confirmation & returns trackingToken
      const validSig = createHmac("sha256", rzpKeySecret)
        .update(`${winner.razorpayOrderId}|pay_mock_1`)
        .digest("hex");
      const capturePayload = { payment: { entity: {
        order_id: winner.razorpayOrderId, id: "pay_mock_1", amount: winner.amountPaise, currency: "INR", status: "captured",
      } } };
      await t.test("authorization alone cannot confirm, process or ship an order", async () => {
        paymentState = "authorized";
        const response = await payFetch("/checkout/verify", jsonReq("POST", {
          orderId: winner.orderId, razorpayOrderId: winner.razorpayOrderId,
          razorpayPaymentId: "pay_mock_1", razorpaySignature: validSig,
        }));
        paymentState = "captured";
        assert.equal(response.status, 202);
        assert.equal((await response.json()).data.paymentStatus, "pending");
        assert.equal((await PaymentAttempt.findOne({ orderId: winner.orderId })).status, "authorized");
        assert.equal(await NotificationJob.countDocuments({ orderId: winner.orderId }), 0);
        const route = "/admin/orders/" + winner.orderId;
        const process = await payFetch(route + "/status", jsonReq("PATCH", { status: "processing" }, adminHeaders));
        assert.equal(process.status, 409);
        // Simulate a legacy order already moved into processing.
        await Order.updateOne({ _id: winner.orderId }, { fulfillmentStatus: "processing" });
        const shipment = await payFetch(route + "/shipments", jsonReq("POST", {
          carrier: "Test", trackingId: "UNPAID",
        }, adminHeaders));
        assert.equal(shipment.status, 409);
        await Order.updateOne({ _id: winner.orderId }, { fulfillmentStatus: "pending" });
      });

      await t.test("a failed event can be retried, a committed one is deduplicated", async () => {
        const attempt = await PaymentAttempt.findOne({ orderId: winner.orderId });
        await PaymentAttempt.updateOne({ _id: attempt._id }, { providerOrderId: "delayed" });
        const send = () => webhook("capture-retry", "payment.captured", capturePayload);
        assert.equal((await send()).status, 503);
        assert.equal((await Order.findById(winner.orderId)).paymentStatus, "pending");
        await PaymentAttempt.updateOne({ _id: attempt._id }, { providerOrderId: winner.razorpayOrderId });
        assert.equal((await (await send()).json()).data.duplicate, false);
        assert.equal((await Order.findById(winner.orderId)).paymentStatus, "paid");
        assert.equal((await (await send()).json()).data.duplicate, true);
        assert.equal((await webhook("capture-retry", "order.paid", capturePayload)).status, 409);
        assert.equal(await NotificationJob.countDocuments({ orderId: winner.orderId }), 1);
      });
      const verified = await payFetch("/checkout/verify", jsonReq("POST", {
        orderId: winner.orderId,
        razorpayOrderId: winner.razorpayOrderId,
        razorpayPaymentId: "pay_mock_1",
        razorpaySignature: validSig,
      }));
      assert.equal(verified.status, 200);
      const verifiedData = (await verified.json()).data;
      assert.equal(verifiedData.paymentStatus, "paid");
      assert.ok(verifiedData.trackingToken);

      const tracked = await payFetch("/orders/track", jsonReq("POST", { token: verifiedData.trackingToken }));
      assert.equal(tracked.status, 200);
      assert.equal((await tracked.json()).data.reference, winner.reference);

      // Idempotent partial + full refunds
      const partialRefund = await payFetch(`/admin/orders/${winner.orderId}/refunds`, jsonReq("POST", {
        amountPaise: 100000,
        reason: "Partial goodwill refund",
        idempotencyKey: "refund-idem-1",
      }, adminHeaders));
      assert.equal(partialRefund.status, 201);
      assert.equal((await partialRefund.json()).data.paymentStatus, "partially_refunded");

      const replayRefund = await payFetch(`/admin/orders/${winner.orderId}/refunds`, jsonReq("POST", {
        amountPaise: 100000,
        reason: "Partial goodwill refund",
        idempotencyKey: "refund-idem-1",
      }, adminHeaders));
      assert.equal(replayRefund.status, 200);
      assert.equal((await replayRefund.json()).data.idempotentReplay, true);
      assert.equal(rzpRefundCalls, 1);

      const overRefund = await payFetch(`/admin/orders/${winner.orderId}/refunds`, jsonReq("POST", {
        amountPaise: 999999,
        idempotencyKey: "refund-idem-over",
      }, adminHeaders));
      assert.equal(overRefund.status, 422);

      assert.equal((await webhook("capture-partial", "order.paid", capturePayload)).status, 200);
      assert.equal((await Order.findById(winner.orderId)).paymentStatus, "partially_refunded");
      const reservedLot = await Inventory.findOne({ variantId: limitedVarId });
      assert.equal(reservedLot.reserved, 1);
      const move = await payFetch("/admin/inventory/" + reservedLot.id, jsonReq("PATCH", { kind: "spare" }, adminHeaders));
      assert.equal(move.status, 409);
      assert.equal((await Inventory.findById(reservedLot._id)).kind, "sellable");
      const restRefund = await payFetch(`/admin/orders/${winner.orderId}/refunds`, jsonReq("POST", {
        amountPaise: winner.amountPaise - 100000,
        reason: "Remaining refund",
        idempotencyKey: "refund-idem-2",
      }, adminHeaders));
      assert.equal(restRefund.status, 201);
      assert.equal((await restRefund.json()).data.paymentStatus, "refunded");

      await t.test("full refund releases unshipped stock once and survives late events", async () => {
        assert.equal((await webhook("late-capture", "payment.captured", capturePayload)).status, 200);
        const order = await Order.findById(winner.orderId);
        assert.equal(order.paymentStatus, "refunded");
        assert.equal(order.fulfillmentStatus, "cancelled");
        assert.equal((await Inventory.findOne({ variantId: limitedVarId })).reserved, 0);
        assert.equal((await Reservation.findOne({ orderId: winner.orderId })).status, "released");
        assert.equal((await PaymentAttempt.findOne({ orderId: winner.orderId })).status, "refunded");
      });

      // Test retention after one failed attempt + webhook deduplication + reservation expiration
      const lot = await Inventory.findOne({ variantId: limitedVarId });
      lot.onHand = 3;
      await lot.save();

      const failSessionRes = await payFetch("/checkout/session", jsonReq("POST", {
        items: [{ variantId: limitedVarId, quantity: 1 }],
        shippingAddress: address,
        guestEmail: "guest3@purecap.test",
        idempotencyKey: "idem-fail-1",
      }));
      assert.equal(failSessionRes.status, 201);
      const failSession = (await failSessionRes.json()).data;

      const failHookBody = JSON.stringify({
        event: "payment.failed",
        payload: { payment: { entity: { id: "pay_fail_1", order_id: failSession.razorpayOrderId, error_code: "BAD_REQUEST_ERROR", error_description: "Cancelled" } } },
      });
      const badHook = await payFetch("/webhooks/payments/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Razorpay-Signature": "bad", "X-Razorpay-Event-Id": "evt_1" },
        body: failHookBody,
      });
      assert.equal(badHook.status, 401);

      const hookSig = createHmac("sha256", rzpWebhookSecret).update(failHookBody).digest("hex");
      const okHook = await payFetch("/webhooks/payments/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Razorpay-Signature": hookSig, "X-Razorpay-Event-Id": "evt_1" },
        body: failHookBody,
      });
      assert.equal(okHook.status, 200);
      assert.equal((await okHook.json()).data.duplicate, false);

      const dupHook = await payFetch("/webhooks/payments/razorpay", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Razorpay-Signature": hookSig, "X-Razorpay-Event-Id": "evt_1" },
        body: failHookBody,
      });
      assert.equal((await dupHook.json()).data.duplicate, true);

      const updatedLotAfterFail = await Inventory.findById(lot._id);
      assert.equal(updatedLotAfterFail.reserved, 1);
      await Reservation.updateOne({ orderId: failSession.orderId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      assert.equal(await releaseExpiredReservations(), 1);

      // Reservation expiry cleanup
      const expSessionRes = await payFetch("/checkout/session", jsonReq("POST", {
        items: [{ variantId: limitedVarId, quantity: 1 }],
        shippingAddress: address,
        guestEmail: "guest4@purecap.test",
        idempotencyKey: "idem-exp-1",
      }));
      assert.equal(expSessionRes.status, 201);
      const expSession = (await expSessionRes.json()).data;
      await Reservation.updateOne({ orderId: expSession.orderId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      await t.test("quote recovers expired stock and checkout cannot reopen a stale session", async () => {
        const quote = await payFetch("/checkout/quote", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 3 }], pinCode: "560001",
        }));
        assert.equal(quote.status, 200);
        const replay = await payFetch("/checkout/session", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 1 }], shippingAddress: address,
          guestEmail: "guest4@purecap.test", idempotencyKey: "idem-exp-1",
        }));
        assert.equal(replay.status, 409);
        assert.equal(await releaseExpiredReservations(), 0);
      });
      const lotAfterExpiry = await Inventory.findById(lot._id);
      assert.equal(lotAfterExpiry.reserved, 0);
      const expAttempt = await PaymentAttempt.findOne({ orderId: expSession.orderId });
      assert.equal(expAttempt.status, "failed");

      // Coupon redemption is restored when checkout expires or fails
      await Coupon.create({
        code: "RACE500",
        type: "fixed",
        value: 50000,
        usageLimit: 1,
        active: true,
      });
      const couponFailRes = await payFetch("/checkout/session", jsonReq("POST", {
        items: [{ variantId: limitedVarId, quantity: 1 }],
        shippingAddress: address,
        guestEmail: "coupon-exp@purecap.test",
        couponCode: "RACE500",
        idempotencyKey: "idem-coupon-exp",
      }));
      assert.equal(couponFailRes.status, 201);
      const couponFailSession = (await couponFailRes.json()).data;
      assert.equal((await Coupon.findOne({ code: "RACE500" })).redeemedCount, 1);

      await Reservation.updateOne({ orderId: couponFailSession.orderId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
      assert.equal(await releaseExpiredReservations(), 1);
      const restoredCoupon = await Coupon.findOne({ code: "RACE500" });
      assert.equal(restoredCoupon.redeemedCount, 0);
      assert.equal(restoredCoupon.redemptions.length, 0);

      // Concurrent full refunds with distinct idempotencyKeys can only succeed once
      const concCheckoutRes = await payFetch("/checkout/session", jsonReq("POST", {
        items: [{ variantId: limitedVarId, quantity: 1 }],
        shippingAddress: address,
        guestEmail: "conc-refund@purecap.test",
        couponCode: "RACE500",
        idempotencyKey: "idem-conc-refund-order",
      }));
      assert.equal(concCheckoutRes.status, 201);
      const concOrder = (await concCheckoutRes.json()).data;
      const concSig = createHmac("sha256", rzpKeySecret)
        .update(`${concOrder.razorpayOrderId}|pay_conc_1`)
        .digest("hex");
      const concVerify = await payFetch("/checkout/verify", jsonReq("POST", {
        orderId: concOrder.orderId,
        razorpayOrderId: concOrder.razorpayOrderId,
        razorpayPaymentId: "pay_conc_1",
        razorpaySignature: concSig,
      }));
      assert.equal(concVerify.status, 200);

      const refundsBeforeRace = rzpRefundCalls;
      const [rf1, rf2] = await Promise.all([
        payFetch(`/admin/orders/${concOrder.orderId}/refunds`, jsonReq("POST", {
          reason: "Concurrent refund A",
          idempotencyKey: "conc-rfnd-a",
        }, adminHeaders)),
        payFetch(`/admin/orders/${concOrder.orderId}/refunds`, jsonReq("POST", {
          reason: "Concurrent refund B",
          idempotencyKey: "conc-rfnd-b",
        }, adminHeaders)),
      ]);
      assert.deepEqual([rf1.status, rf2.status].sort((a, b) => a - b), [201, 409]);
      assert.equal(rzpRefundCalls, refundsBeforeRace + 1);
      const concOrderDoc = await Order.findById(concOrder.orderId).lean();
      assert.equal(concOrderDoc.paymentStatus, "refunded");
      assert.equal(concOrderDoc.refundedPaise, concOrder.amountPaise);

      await t.test("pending refunds block shipment and a refund after dispatch never restores shipped stock", async () => {
        const session = (await (await payFetch("/checkout/session", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 1 }], shippingAddress: address,
          guestEmail: "dispatch@purecap.test", idempotencyKey: "dispatch-case",
        }))).json()).data;
        const route = "/admin/orders/" + session.orderId;
        const verified = await payFetch("/checkout/verify", jsonReq("POST", {
          orderId: session.orderId, razorpayOrderId: session.razorpayOrderId,
          razorpayPaymentId: "pay_dispatch",
          razorpaySignature: createHmac("sha256", rzpKeySecret).update(session.razorpayOrderId + "|pay_dispatch").digest("hex"),
        }));
        assert.equal(verified.status, 200);
        assert.equal((await payFetch(route + "/status", jsonReq("PATCH", { status: "processing" }, adminHeaders))).status, 200);
        const ship = () => payFetch(route + "/shipments", jsonReq("POST", { carrier: "Test", trackingId: "TEST1" }, adminHeaders));
        refundState = "pending";
        const pending = await payFetch(route + "/refunds", jsonReq("POST", { idempotencyKey: "pending-refund" }, adminHeaders));
        const data = (await pending.json()).data;
        assert.equal(data.status, "pending");
        assert.equal(data.refundedPaise, 0);
        assert.equal((await ship()).status, 409);
        const reconcile = () => payFetch("/admin/refunds/" + data.id + "/reconcile", jsonReq("POST", {}, adminHeaders));
        const remote = { id: data.providerRefundId, payment_id: "pay_dispatch", currency: "INR",
          amount: data.amountPaise + 1, status: "failed" };
        rzpConfig.razorpayClient.fetchRefund = async () => remote;
        assert.equal((await reconcile()).status, 409);
        remote.amount = data.amountPaise;
        assert.equal((await (await reconcile()).json()).data.status, "failed");
        assert.equal((await reconcile()).status, 200);
        assert.equal((await webhook("refund-failed", "refund.failed", { refund: { entity: { id: data.providerRefundId } } })).status, 200);
        assert.equal((await ship()).status, 201);
        const second = await payFetch(route + "/refunds", jsonReq("POST", { idempotencyKey: "second-refund" }, adminHeaders));
        const { providerRefundId } = (await second.json()).data;
        assert.equal((await webhook("refund-ok", "refund.processed", { refund: { entity: { id: providerRefundId } } })).status, 200);
        const final = await Order.findById(session.orderId);
        assert.equal(final.paymentStatus, "refunded");
        assert.equal(final.fulfillmentStatus, "shipped");
        const after = await Inventory.findById(lot._id);
        assert.equal(after.onHand, 2);
        assert.equal(after.reserved, 0);
        refundState = "processed";
      });

      await t.test("a lost refund response is retried with the same provider key", async () => {
        const session = (await (await payFetch("/checkout/session", jsonReq("POST", {
          items: [{ variantId: limitedVarId, quantity: 1 }], shippingAddress: address,
          guestEmail: "retry@purecap.test", idempotencyKey: "refund-retry-case",
        }))).json()).data;
        const capture = { payment: { entity: {
          order_id: session.razorpayOrderId, id: "pay_retry", amount: session.amountPaise,
          currency: "INR", status: "captured",
        } } };
        assert.equal((await webhook("retry-paid", "payment.captured", capture)).status, 200);
        const route = "/admin/orders/" + session.orderId;
        const original = rzpConfig.razorpayClient.createRefund;
        const keys = [];
        rzpConfig.razorpayClient.createRefund = async (params) => {
          keys.push(params.idempotencyKey);
          if (keys.length === 1) throw Object.assign(new Error("Simulated timeout"), { name: "TimeoutError" });
          return original(params);
        };
        try {
          const first = await payFetch(route + "/refunds", jsonReq("POST", { idempotencyKey: "retry-this" }, adminHeaders));
          assert.equal(first.status, 502);
          const detail = (await (await payFetch(route, { headers: adminHeaders })).json()).data;
          assert.equal(detail.refunds[0].status, "pending");
          const retry = await payFetch(route + "/refunds", jsonReq("POST", {
            idempotencyKey: detail.refunds[0].retryKey,
          }, adminHeaders));
          assert.equal(retry.status, 200);
          assert.equal((await retry.json()).data.paymentStatus, "refunded");
          assert.equal(keys.length, 2);
          assert.ok(keys[0] && keys[0] === keys[1]);
          assert.equal((await Inventory.findById(lot._id)).reserved, 0);
        } finally {
          rzpConfig.razorpayClient.createRefund = original;
        }
      });

      await t.test("a late capture reclaims an expired coupon once across distinct signed events", async () => {
        const payload = { payment: { entity: { order_id: couponFailSession.razorpayOrderId, id: "pay_late_coupon",
          amount: couponFailSession.amountPaise, currency: "INR", status: "captured" } } };
        assert.equal((await webhook("coupon-late", "payment.captured", payload)).status, 200);
        assert.equal((await webhook("coupon-replay", "order.paid", payload)).status, 200);
        const coupon = await Coupon.findOne({ code: "RACE500" });
        // A second shopper used the freed slot before the first capture arrived.
        assert.equal(coupon.redeemedCount, 2);
        assert.deepEqual(coupon.redemptions.map(row => String(row.orderId)).sort(),
          [concOrder.orderId, couponFailSession.orderId].sort());
      });

      // Seed admin bootstrap creates a super_admin idempotently and allows staff login
      const bootApp = createApp(getConfig({
        ...TEST_ENV_BASE,
        MONGODB_URI: mongoUri,
        SEED_ADMIN_EMAIL: "bootstrap@purecap.test",
        SEED_ADMIN_PASSWORD: "BootPassword123!",
      }));
      const bootServer = bootApp.listen(0, "127.0.0.1");
      await once(bootServer, "listening");
      try {
        const bootUrl = `http://127.0.0.1:${bootServer.address().port}/api`;
        const loginBoot = await fetch(`${bootUrl}/admin/auth/login`, jsonReq("POST", {
          email: "bootstrap@purecap.test",
          password: "BootPassword123!",
        }));
        assert.equal(loginBoot.status, 200);
      } finally {
        await new Promise((resolve) => bootServer.close(resolve));
      }

      // Signup marketingOptIn permission activates NewsletterSubscriber after OTP and powers admin product updates
      const optSignup = await apiFetch("/auth/signup", jsonReq("POST", {
        name: "Opted Subscriber",
        email: "opted@purecap.test",
        password: "Password123!",
        marketingOptIn: true,
      }));
      assert.equal(optSignup.status, 202);
      const optChallenge = (await optSignup.json()).data;
      const optOtp = capturedOtps.at(-1);

      // Unverified signup must NOT be subscribed yet
      assert.equal(await NewsletterSubscriber.findOne({ email: "opted@purecap.test" }), null);

      const optVerified = await apiFetch("/auth/verify-otp", jsonReq("POST", {
        challengeId: optChallenge.challengeId,
        otp: optOtp,
      }));
      assert.equal(optVerified.status, 200);
      const optSession = (await optVerified.json()).data;
      assert.equal(optSession.user.marketingOptIn, true);
      const subDoc = await NewsletterSubscriber.findOne({ email: "opted@purecap.test" }).lean();
      assert.equal(subDoc.status, "subscribed");
      assert.equal(subDoc.source, "signup");

      const subsList = await apiFetch("/admin/notifications/subscribers", { headers: adminHeaders });
      assert.equal(subsList.status, 200);
      const subsPayload = (await subsList.json()).data;
      assert.ok(subsPayload.subscribers.some((s) => s.email === "opted@purecap.test"));

      const launchRes = await apiFetch("/admin/notifications/product-updates", jsonReq("POST", {
        campaignId: "launch-v2",
        subject: "New PureCap Edition",
        headline: "Meet the new bottle",
        message: "New insulated finishes are now in stock.",
        productSlug: "purecap-one",
      }, adminHeaders));
      assert.equal(launchRes.status, 200);
      assert.equal((await launchRes.json()).data.sent, subsPayload.totalSubscribed);

      // Repeating same campaignId deduplicates cleanly
      const dupLaunch = await apiFetch("/admin/notifications/product-updates", jsonReq("POST", {
        campaignId: "launch-v2",
        subject: "New PureCap Edition",
        headline: "Meet the new bottle",
        message: "New insulated finishes are now in stock.",
      }, adminHeaders));
      assert.equal(dupLaunch.status, 200);
      assert.equal((await dupLaunch.json()).data.sent, 0);

      // Account preference PATCH withdraws permission cleanly
      const optOutRes = await apiFetch("/account", jsonReq("PATCH", {
        name: "Opted Subscriber",
        marketingOptIn: false,
      }, { Authorization: `Bearer ${optSession.accessToken}` }));
      assert.equal(optOutRes.status, 200);
      assert.equal((await optOutRes.json()).data.marketingOptIn, false);
      assert.equal((await NewsletterSubscriber.findOne({ email: "opted@purecap.test" }).lean()).status, "unsubscribed");
    } finally {
      await new Promise((resolve) => payServer.close(resolve));
    }
  });

  await t.test("one-time password reset invalidates prior sessions and requires a fresh login OTP", async t => {
    const email = "recovery@purecap.test";
    const originalConfig = { ...config };
    Object.assign(config, { consoleAuthDelivery: false, authDelivery: "resend", emailApiKey: "mock-only" });
    t.after(() => Object.assign(config, originalConfig));
    const messages = [];
    const localFetch = globalThis.fetch;
    t.mock.method(globalThis, "fetch", async (url, options) => {
      if (url.startsWith(baseUrl + "/")) return localFetch(url, options);
      assert.equal(url, "https://api.resend.com/emails");
      const message = JSON.parse(options.body);
      assert.deepEqual(message.to, [email]);
      messages.push(message);
      return Response.json({ id: "mock-email" });
    });
    const password = "OriginalPass123!";
    const post = (path, data) => apiFetch("/auth/" + path, jsonReq("POST", data));
    async function verify(response) {
      assert.equal(response.status, 202);
      const { data: { challengeId } } = await response.json();
      const otp = messages.at(-1).text.match(/\b\d{6}\b/)[0];
      const result = await post("verify-otp", { challengeId, otp });
      assert.equal(result.status, 200);
      return result;
    }
    const original = await verify(await post("signup", { name: "Recovery", email, password }));
    const cookie = extractCookie(original, "customer_refresh");
    const { data: { accessToken } } = await original.json();
    const forgot = await post("forgot-password", { email });
    assert.equal(forgot.status, 202);
    assert.deepEqual((await forgot.json()).data, { accepted: true });
    const link = new URL(messages.at(-1).text.split("\n").at(-1));
    assert.equal(link.origin, config.frontendOrigin);
    assert.equal(link.pathname, "/reset-password");
    assert.ok(messages.at(-1).html.includes(link.href));
    assert.equal(link.search, "");
    const resetLink = Object.fromEntries(new URLSearchParams(link.hash.slice(1)));
    assert.match(resetLink.token, /^[a-f0-9]{64}$/);
    const reset = { ...resetLink, password: "ChangedPass123!" };
    assert.equal((await post("reset-password", reset)).status, 204);
    assert.equal((await post("reset-password", reset)).status, 401);
    assert.equal((await apiFetch("/account", { headers: { Authorization: "Bearer " + accessToken } })).status, 401);
    assert.equal((await apiFetch("/auth/refresh", jsonReq("POST", {}, { Cookie: cookie }))).status, 401);
    assert.equal((await post("login", { email, password })).status, 401);
    await verify(await post("login", { email, password: reset.password }));
  });

  await t.test("encrypted snapshot restores data and indexes to a fresh database without login sessions", async t => {
    const dir = await mkdtemp(join(tmpdir(), "purecap-drill-"));
    const file = join(dir, "sample.pcbackup");
    t.after(async () => {
      await unlink(file);
      await rmdir(dir);
    });
    const env = {
      BACKUP_KEY_BASE64: randomBytes(32).toString("base64"),
      BACKUP_MONGODB_URI: mongoUri,
      RESTORE_MONGODB_URI: replset.getUri("purecap_restore_drill"),
    };
    const run = (cmd, overrides) => runDatabaseCommand(cmd, file, { ...env, ...overrides });
    const summary = await run("backup");
    assert.ok(summary.records > 0);
    assert.deepEqual(await run("verify"), summary);
    await assert.rejects(run("backup"), { code: "EEXIST" });
    await assert.rejects(run("restore", { RESTORE_MONGODB_URI: mongoUri }), /separate/);
    await assert.rejects(run("restore", { BACKUP_KEY_BASE64: randomBytes(32).toString("base64") }));
    const copy = mongoose.connection.getClient().db("purecap_restore_drill");
    assert.equal((await copy.listCollections().toArray()).length, 0);
    assert.deepEqual(await run("restore"), summary);
    const customer = await User.collection.findOne({ email: "recovery@purecap.test" });
    assert.deepEqual(await copy.collection("users").findOne({ _id: customer._id }), customer);
    assert.equal(await copy.collection("orders").countDocuments(), await Order.countDocuments());
    assert.equal(await copy.collection("refreshsessions").countDocuments(), 0);
    assert.equal(await copy.collection("authchallenges").countDocuments(), 0);
    assert.ok((await copy.collection("users").indexes()).some(i => i.unique && i.key.email));
    await assert.rejects(run("restore"), /empty/);
    const bytes = await readFile(file);
    bytes[bytes.length - 1] ^= 1;
    await writeFile(file, bytes);
    await assert.rejects(run("verify"));
  });
});
