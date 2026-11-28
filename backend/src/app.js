import cookieParser from "cookie-parser";
import cors from "cors";
import express, { Router } from "express";
import helmet from "helmet";
import { z } from "zod";
import { accountRouter, customerAuth, permit, requireRole, staffAuth } from "./auth.js";
import { analyticsHandlers } from "./analytics.js";
import { catalogHandlers } from "./catalog.js";
import { getConfig } from "./config.js";
import { customerCommerce } from "./customer.js";
import { ApiError, handleError, objectId, paymentsDisabled, productIdParam, requestId, requestLogger, send, slug, unavailable } from "./http.js";
import { orderHandlers } from "./orders.js";
import { createPgProduct, deletePgProduct, listPgProducts, updatePgProduct } from "./pg-products.js";

const staffPlaceholders = [
  ["get", "/products/:id", "catalog:read"],
  ["get", "/products/:id/variants", "catalog:read"],
  ["post", "/products/:id/variants", "catalog:write"], ["patch", "/variants/:id", "catalog:write"],
  ["delete", "/variants/:id", "catalog:write"], ["post", "/media/sign", "media:write"],
  ["get", "/inventory", "inventory:read"], ["patch", "/inventory/:id", "inventory:write"],
  ["post", "/inventory/:id/hold", "inventory:quality"], ["post", "/inventory/:id/release", "inventory:quality"],
  ["get", "/orders/:id/invoice", "orders:read"],
  ["get", "/customers", "customers:read"], ["get", "/customers/:id/orders", "customers:read"],
  ["get", "/coupons", "coupons:read"], ["post", "/coupons", "coupons:write"],
  ["patch", "/coupons/:id", "coupons:write"], ["get", "/reviews", "reviews:moderate"],
  ["patch", "/reviews/:id", "reviews:moderate"], ["delete", "/reviews/:id", "reviews:moderate"],
  ["get", "/content/home", "content:read"], ["put", "/content/home", "content:write"],
  ["post", "/content/home/publish", "content:publish"],
  ["get", "/support", "support:read"], ["post", "/support", "support:write"], ["patch", "/support/:id", "support:write"]
];

const superAdminOnly = [
  ["get", "/staff"], ["post", "/staff"], ["patch", "/staff/:id"], ["patch", "/customers/:id/status"]
];

function validatePathParams(req, _res, next) {
  for (const [name, value] of Object.entries(req.params)) {
    if (["id", "variantId"].includes(name)) z.object({ [name]: objectId }).parse({ [name]: value });
    if (name === "slug") z.object({ slug }).parse({ slug: value });
  }
  next();
}

function adminRouter(config) {
  const router = Router();
  const orders = orderHandlers(config);
  const analytics = analyticsHandlers(config);
  router.use("/auth", staffAuth(config));
  router.use(requireRole(config, "staff"));
  router.get("/dashboard", permit("dashboard:read"), analytics.view);
  router.get("/analytics", permit("analytics:read"), analytics.view);
  router.get("/analytics/export", permit("analytics:export"), analytics.export);
  router.get("/orders", permit("orders:read"), orders.adminOrders);
  router.get("/orders/:id", permit("orders:read"), validatePathParams, orders.adminOrder);
  router.patch("/orders/:id/status", permit("orders:write"), validatePathParams, orders.processing);
  router.post("/orders/:id/shipments", permit("shipments:write"), validatePathParams, orders.ship);
  router.patch("/shipments/:id", permit("shipments:write"), validatePathParams, orders.deliver);
  router.post("/orders/:id/refunds", permit("refunds:write"), validatePathParams, paymentsDisabled);
  router.get("/products", permit("catalog:read"), async (_req, res) => {
    const { items, meta } = await listPgProducts(config.databaseUrl, { limit: 100 });
    return send(res, items, { meta });
  });
  router.post("/products", permit("catalog:write"), async (req, res) => {
    return send(res, await createPgProduct(config.databaseUrl, req.body), { status: 201 });
  });
  router.patch("/products/:id", permit("catalog:write"), async (req, res) => {
    const id = productIdParam.parse(req.params.id);
    return send(res, await updatePgProduct(config.databaseUrl, id, req.body));
  });
  router.delete("/products/:id", permit("catalog:write"), async (req, res) => {
    const id = productIdParam.parse(req.params.id);
    return send(res, await deletePgProduct(config.databaseUrl, id));
  });
  for (const [method, path, permission] of staffPlaceholders) {
    router[method](path, permit(permission), validatePathParams, unavailable);
  }
  for (const [method, path] of superAdminOnly) {
    router[method](path, (req, _res, next) => {
      if (req.user.role !== "super_admin") {
        return next(new ApiError(403, "FORBIDDEN", "Super admin permission is required."));
      }
      next();
    }, validatePathParams, unavailable);
  }
  return router;
}

export function createApp(config = getConfig()) {
  const app = express();
  app.disable("x-powered-by");
  if (config.trustProxyHops) app.set("trust proxy", config.trustProxyHops);
  app.use(requestId, requestLogger, helmet(), cors({
    origin: config.frontendOrigin,
    credentials: true
  }), express.json({ limit: "64kb" }), cookieParser());

  const router = Router();
  const catalog = catalogHandlers(config);
  const orders = orderHandlers(config);
  const customer = requireRole(config, "customer");
  router.get("/health", (_req, res) => send(res, { status: "ok" }));
  router.get("/health/ready", (_req, res) => send(res, {
    status: "ok",
    uptimeSeconds: Math.floor(process.uptime()),
    catalogMode: config.databaseUrl ? "postgresql" : config.mongoUri ? "mongodb" : config.allowDemoCatalog ? "demo" : "unavailable"
  }));
  router.get("/products", catalog.products);
  router.get("/products/:slug", catalog.product);
  router.get("/products/:slug/reviews", catalog.reviews);
  router.get("/content/home", catalog.home);
  router.post("/checkout/quote", catalog.quote);
  router.post("/checkout/session", paymentsDisabled);
  router.post("/webhooks/payments/:provider", paymentsDisabled);
  router.post("/orders/track/request", unavailable);
  router.get("/orders/track/:token", unavailable);
  router.post("/newsletter/subscribe", unavailable);
  router.post("/newsletter/unsubscribe", unavailable);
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
