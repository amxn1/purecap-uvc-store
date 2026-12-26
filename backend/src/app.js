import mongoose from "mongoose";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Router } from "express";
import { sharedLimit } from "./auth-limits.js";
import { verifyWebhookSignature } from "./razorpay.js";
import helmet from "helmet";
import { z } from "zod";
import { accountRouter, customerAuth, ensureBootstrapSuperAdmin, permit, requireOrigin, requireRole, staffAuth } from "./auth.js";
import { adminCrudHandlers } from "./admin-crud.js";
import { analyticsHandlers } from "./analytics.js";
import { countApiFailures, listFeedback, recordTraffic, submitFeedback } from "./insights.js";
import { catalogHandlers } from "./catalog.js";
import { getConfig } from "./config.js";
import { customerCommerce } from "./customer.js";
import { ensureDbConnection } from "./db.js";
import { ApiError, handleError, objectId, requestId, requestLogger, send, slug } from "./http.js";
import { orderHandlers } from "./orders.js";
import { optionalCustomer, paymentHandlers } from "./payments.js";
import { publicExtrasHandlers } from "./public-extras.js";
import { vendorInventory, reportVendorStock } from "./vendor.js";



function validatePathParams(req, _res, next) {
  for (const [name, value] of Object.entries(req.params)) {
    if (["id", "variantId"].includes(name)) z.object({ [name]: objectId }).parse({ [name]: value });
    if (name === "slug") z.object({ slug }).parse({ slug: value });
  }
  next();
}

function adminRouter(config) {
  const router = Router();
  const catalog = catalogHandlers(config);
  const crud = adminCrudHandlers(config);
  const orders = orderHandlers(config);
  const payments = paymentHandlers(config);
  const analytics = analyticsHandlers(config);
  const requireSuperAdmin = (req, _res, next) => {
    if (req.user.role !== "super_admin") {
      return next(new ApiError(403, "FORBIDDEN", "Super admin permission is required."));
    }
    next();
  };

  router.use("/auth", staffAuth(config));
  router.use(requireRole(config, "staff"));
  const requireVendor = (req, _res, next) => req.user.role === "vendor"
    ? next()
    : next(new ApiError(403, "FORBIDDEN", "Vendor access is required."));
  router.get("/vendor/inventory", requireVendor, vendorInventory);
  router.put("/vendor/inventory/:id", requireVendor, validatePathParams, reportVendorStock);
  router.use((req, _res, next) => req.user.role === "vendor"
    ? next(new ApiError(403, "FORBIDDEN", "Staff access is required."))
    : next());
  router.get("/dashboard", permit("dashboard:read"), analytics.view);
  router.get("/analytics", permit("analytics:read"), analytics.report);
  router.get("/analytics/acquisition", permit("analytics:export"), analytics.acquisition);
  router.get("/feedback", permit("feedback:read"), listFeedback);
  router.get("/analytics/export", permit("analytics:export"), analytics.export);
  router.get("/orders", permit("orders:read"), orders.adminOrders);
  router.get("/orders/:id", permit("orders:read"), validatePathParams, orders.adminOrder);
  router.get("/orders/:id/invoice", permit("orders:read"), validatePathParams, crud.orderInvoice);
  router.patch("/orders/:id/status", permit("orders:write"), validatePathParams, orders.processing);
  router.post("/orders/:id/shipments", permit("shipments:write"), validatePathParams, orders.ship);
  router.patch("/shipments/:id", permit("shipments:write"), validatePathParams, orders.deliver);
  router.post("/refunds/:id/reconcile", permit("refunds:write"), sharedLimit(config, "reconcile", 20), validatePathParams, payments.reconcileRefund);
  router.post("/orders/:id/refunds", permit("refunds:write"), sharedLimit(config, "refund", 20), validatePathParams, payments.refundOrder);
  router.get("/products", permit("catalog:read"), catalog.adminList);
  router.get("/products/:id", permit("catalog:read"), validatePathParams, catalog.adminGet);
  router.post("/products", permit("catalog:write"), catalog.adminCreate);
  router.patch("/products/:id", permit("catalog:write"), validatePathParams, catalog.adminUpdate);
  router.delete("/products/:id", permit("catalog:write"), validatePathParams, catalog.adminDelete);
  router.get("/products/:id/variants", permit("catalog:read"), validatePathParams, catalog.adminListVariants);
  router.post("/products/:id/variants", permit("catalog:write"), validatePathParams, catalog.adminCreateVariant);
  router.patch("/variants/:id", permit("catalog:write"), validatePathParams, catalog.adminUpdateVariant);
  router.delete("/variants/:id", permit("catalog:write"), validatePathParams, catalog.adminDeleteVariant);
  router.post("/media/sign", permit("media:write"), crud.signMedia);
  router.get("/inventory", permit("inventory:read"), crud.listInventory);
  router.post("/inventory", permit("inventory:write"), crud.createInventory);
  router.patch("/inventory/:id", permit("inventory:write"), validatePathParams, crud.patchInventory);
  router.put("/inventory/:id/vendor", requireSuperAdmin, validatePathParams, crud.assignInventoryVendor);
  router.post("/inventory/:id/hold", permit("inventory:quality"), validatePathParams, crud.holdInventory);
  router.post("/inventory/:id/release", permit("inventory:quality"), validatePathParams, crud.releaseInventory);
  router.get("/coupons", permit("coupons:read"), crud.listCoupons);
  router.post("/coupons", permit("coupons:write"), crud.createCoupon);
  router.patch("/coupons/:id", permit("coupons:write"), validatePathParams, crud.patchCoupon);
  router.get("/reviews", permit("reviews:moderate"), crud.listReviews);
  router.patch("/reviews/:id", permit("reviews:moderate"), validatePathParams, crud.patchReview);
  router.delete("/reviews/:id", permit("reviews:moderate"), validatePathParams, crud.deleteReview);
  router.get("/customers", permit("customers:read"), crud.listCustomers);
  router.get("/customers/:id/orders", permit("customers:read"), validatePathParams, crud.customerOrders);
  router.patch("/customers/:id/status", requireSuperAdmin, validatePathParams, crud.patchCustomerStatus);
  router.get("/content/home", permit("content:read"), crud.getHomeContent);
  router.put("/content/home", permit("content:write"), crud.putHomeContent);
  router.post("/content/home/publish", permit("content:publish"), crud.publishHomeContent);
  router.get("/support", permit("support:read"), crud.listSupport);
  router.post("/support", permit("support:write"), crud.createSupport);
  router.patch("/support/:id", permit("support:write"), validatePathParams, crud.patchSupport);
  router.get("/notifications/subscribers", requireSuperAdmin, crud.listSubscribers);
  router.post("/notifications/product-updates", requireSuperAdmin, crud.sendProductUpdate);
  router.post("/notifications/abandoned-carts", requireSuperAdmin, crud.triggerAbandonedCarts);
  router.get("/staff", requireSuperAdmin, crud.listStaff);
  router.post("/staff", requireSuperAdmin, crud.createStaff);
  router.patch("/staff/:id", requireSuperAdmin, validatePathParams, crud.patchStaff);
  router.get("/audit", requireSuperAdmin, crud.listAudit);
  return router;
}

export function createApp(config = getConfig()) {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxyHops) app.set("trust proxy", config.trustProxyHops);
  app.use(requestId, requestLogger, helmet(), (req, res, next) => {
    res.set("Cache-Control", "private, no-store");
    const origin = req.get("Origin");
    if (origin && !["GET", "HEAD", "OPTIONS"].includes(req.method) &&
        !config.frontendOrigins.includes(origin) && !req.path.startsWith("/api/webhooks/")) {
      return next(new ApiError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed."));
    }
    next();
  }, cors({
    origin: config.frontendOrigins?.length ? config.frontendOrigins : config.frontendOrigin,
    credentials: true
  }));
  app.use("/api", countApiFailures);
  app.use(express.json({
    limit: "64kb",
    inflate: false,
    verify: (req, _res, buf) => {
      if (req.originalUrl.toLowerCase().startsWith("/api/webhooks/")) req.rawBody = buf;
    }
  }), cookieParser());

  const router = Router();
  let adminBootstrapPromise = null;
  router.use(async (req, _res, next) => {
    if (req.path !== "/health" && config.mongoUri) {
      try {
        const connected = await ensureDbConnection(config.mongoUri);
        if (connected && config.seedAdminEmail && config.seedAdminPassword) {
          if (!adminBootstrapPromise) {
            adminBootstrapPromise = ensureBootstrapSuperAdmin(config).catch(() => {});
          }
          await adminBootstrapPromise;
        }
      } catch (error) {
        console.error("MongoDB did not connect. Database operations are unavailable.", { errorType: error.name });
      }
    }
    next();
  });
  const catalog = catalogHandlers(config);
  const globalLimit = sharedLimit(config, "api", 600, 60_000);
  router.use((req, res, next) => {
    if (req.method === "POST" && req.path === "/webhooks/payments/razorpay" &&
        verifyWebhookSignature(config, req.rawBody, req.get("x-razorpay-signature"))) return next();
    return globalLimit(req, res, next);
  });
  const extras = publicExtrasHandlers(config);
  const orders = orderHandlers(config);
  const payments = paymentHandlers(config);
  const customer = requireRole(config, "customer");
  const maybeCustomer = optionalCustomer(config);
  router.get("/health", (_req, res) => send(res, { status: "ok" }));
  router.get("/health/ready", async (_req, res) => {
    let catalogMode = config.allowDemoCatalog && !config.mongoUri ? "demo" : "unavailable";
    if (config.mongoUri && mongoose.connection.readyState === 1) {
      try {
        await mongoose.connection.db.command({ ping: 1 }, { timeoutMS: 2000 });
        catalogMode = "mongodb";
      } catch {
        // Liveness stays independent of database availability.
      }
    }
    const ready = catalogMode !== "unavailable";
    return send(res, {
      status: ready ? "ok" : "unavailable",
      uptimeSeconds: Math.floor(process.uptime()),
      catalogMode,
    }, { status: ready ? 200 : 503 });
  });
  const quoteLimiter = sharedLimit(config, "quote", 120);
  const checkoutLimiter = sharedLimit(config, "checkout", 40);
  const trackingLimiter = sharedLimit(config, "tracking", 30);
  const newsletterLimiter = sharedLimit(config, "newsletter", 20);
  router.get("/products", catalog.products);
  router.post("/traffic", sharedLimit(config, "traffic", 120, 60_000), requireOrigin(config), recordTraffic);
  router.post("/account/feedback", sharedLimit(config, "feedback", 10), customer, submitFeedback);
  router.get("/products/:slug", catalog.product);
  router.get("/products/:slug/reviews", catalog.reviews);
  router.get("/content/home", catalog.home);
  router.post("/checkout/quote", quoteLimiter, catalog.quote);
  router.post("/checkout/session", checkoutLimiter, maybeCustomer, payments.createSession);
  router.post("/checkout/verify", sharedLimit(config, "verify", 80), payments.verifyPayment);
  router.post("/webhooks/payments/:provider", payments.webhook);
  router.post("/orders/track/request", trackingLimiter, extras.requestTracking);
  router.post("/orders/track", trackingLimiter, extras.trackByToken);
  router.post("/newsletter/subscribe", newsletterLimiter, extras.subscribe);
  router.post("/newsletter/unsubscribe", newsletterLimiter, maybeCustomer, extras.unsubscribe);
  router.use("/auth", customerAuth(config));
  router.use("/account", accountRouter(config));
  router.get("/orders", customer, orders.customerOrders);
  router.get("/orders/:id", customer, validatePathParams, orders.customerOrder);
  router.use(customerCommerce(config));
  router.use("/admin", adminRouter(config));
  app.use("/api", router);
  app.use((_req, _res, next) => next(new ApiError(404, "NOT_FOUND", "Route not found.")));
  app.use(handleError);
  return app;
}
