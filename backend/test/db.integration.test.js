import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { once } from "node:events";
import test from "node:test";
import bcrypt from "bcryptjs";
import { MongoMemoryReplSet } from "mongodb-memory-server";
import mongoose from "mongoose";
import { createApp } from "../src/app.js";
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

  // Capture development OTP codes logged via console.info
  const capturedOtps = [];
  const origInfo = console.info;
  console.info = (...args) => {
    if (args[0] === "Development authentication code" && args[1]?.code) {
      capturedOtps.push(args[1].code);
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

  let productId;
  let primaryVariantId;
  let secondaryVariantId;
  let sellableLotId;

  await t.test("staff RBAC, multi-variant catalog, spare inventory isolation, and quote coupons", async () => {
    const createStaff = await apiFetch("/admin/staff", jsonReq("POST", {
      name: "Ops Viewer",
      email: "ops@purecap.test",
      password: "OpsPassword123!",
      role: "staff",
      permissions: ["orders:read", "catalog:read"],
    }, adminHeaders));
    assert.equal(createStaff.status, 201);

    const opsLogin = await apiFetch("/admin/auth/login", jsonReq("POST", {
      email: "ops@purecap.test",
      password: "OpsPassword123!",
    }));
    const opsToken = (await opsLogin.json()).data.accessToken;

    assert.equal((await apiFetch("/admin/products", { headers: { Authorization: `Bearer ${opsToken}` } })).status, 200);
    assert.equal((await apiFetch("/admin/products", jsonReq("POST", { title: "Blocked", pricePaise: 1000 }, {
      Authorization: `Bearer ${opsToken}`,
    }))).status, 403);
    assert.equal((await apiFetch("/admin/staff", { headers: { Authorization: `Bearer ${opsToken}` } })).status, 403);

    // Super admin cannot block or demote themselves
    const selfBlock = await apiFetch(`/admin/staff/${rootAdmin._id}`, jsonReq("PATCH", { blocked: true }, adminHeaders));
    assert.equal(selfBlock.status, 409);
    const selfDemote = await apiFetch(`/admin/staff/${rootAdmin._id}`, jsonReq("PATCH", { role: "staff" }, adminHeaders));
    assert.equal(selfDemote.status, 409);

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
        lineId: new mongoose.Types.ObjectId(),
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

  await t.test("Razorpay checkout, last-unit contention, expired reservations, webhooks, and idempotent refunds", async () => {
    const rzpKeyId = "rzp_test_mock_key";
    const rzpKeySecret = "mock_razorpay_secret_key_12345";
    const rzpWebhookSecret = "mock_webhook_secret_12345";
    let rzpOrderSeq = 0;
    let rzpRefundCalls = 0;
    const mockOrders = new Map();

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
            status: "captured",
          };
        },
        async createRefund({ paymentId, amountPaise }) {
          rzpRefundCalls += 1;
          return { id: `rfnd_mock_${rzpRefundCalls}`, payment_id: paymentId, amount: amountPaise, status: "processed" };
        },
      },
    };

    const payApp = createApp(rzpConfig);
    const payServer = payApp.listen(0, "127.0.0.1");
    await once(payServer, "listening");
    const payUrl = `http://127.0.0.1:${payServer.address().port}/api`;
    const payFetch = (path, options) => fetch(`${payUrl}${path}`, options);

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

      const tracked = await payFetch(`/orders/track/${encodeURIComponent(verifiedData.trackingToken)}`);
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

      const restRefund = await payFetch(`/admin/orders/${winner.orderId}/refunds`, jsonReq("POST", {
        amountPaise: winner.amountPaise - 100000,
        reason: "Remaining refund",
        idempotencyKey: "refund-idem-2",
      }, adminHeaders));
      assert.equal(restRefund.status, 201);
      assert.equal((await restRefund.json()).data.paymentStatus, "refunded");

      // Test failed webhook stock release + webhook deduplication + reservation expiration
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
      assert.equal(updatedLotAfterFail.reserved, 1); // Only winner's committed unit remains reserved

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
      const expiredCount = await releaseExpiredReservations();
      assert.equal(expiredCount, 1);
      const lotAfterExpiry = await Inventory.findById(lot._id);
      assert.equal(lotAfterExpiry.reserved, 1);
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
});
