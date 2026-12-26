const testKey = /^rzp_test_[A-Za-z0-9]+$/;

function integer(value, fallback) {
  return value === undefined || value === "" ? fallback : Number(value);
}

export function getConfig(env = process.env) {
  const production = env.NODE_ENV === "production";
  if (env.RAZORPAY_TEST_ONLY === "true" && !testKey.test((env.RAZORPAY_KEY_ID || "").trim())) {
    throw new Error("Test checkout requires a Razorpay test key.");
  }
  const rawOrigins = (env.FRONTEND_ORIGIN || env.CLIENT_URL || "http://localhost:3000")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const frontendOrigins = [...new Set(rawOrigins.map((item) => new URL(item).origin))];
  const frontendOrigin = frontendOrigins[0] || "http://localhost:3000";
  const shippingFeePaise = integer(env.SHIPPING_FEE_PAISE, 0);
  const pinPrefixes = (env.SERVICEABLE_PIN_PREFIXES || "").split(",")
    .map((prefix) => prefix.trim()).filter(Boolean);
  const port = integer(env.PORT, 5000);
  const trustProxyHops = integer(env.TRUST_PROXY_HOPS, env.VERCEL ? 1 : 0);
  const reservationTtlMinutes = integer(env.RESERVATION_TTL_MINUTES, 15);
  if (!Number.isSafeInteger(shippingFeePaise) || shippingFeePaise < 0 ||
      pinPrefixes.some((prefix) => !/^\d{1,6}$/.test(prefix)) ||
      !Number.isInteger(port) || port < 1 || port > 65535 ||
      !Number.isInteger(trustProxyHops) || trustProxyHops < 0 ||
      !Number.isInteger(reservationTtlMinutes) || reservationTtlMinutes < 1 || reservationTtlMinutes > 120) {
    throw new Error("Invalid port, proxy hops, reservation TTL, shipping fee or PIN-code prefixes.");
  }
  return {
    production,
    port,
    trustProxyHops,
    frontendOrigin,
    frontendOrigins,
    mongoUri: env.MONGODB_URI || env.MONGO_URI || "",
    allowDemoCatalog: !production && env.ALLOW_DEMO_CATALOG !== "false",
    accessSecret: env.JWT_ACCESS_SECRET || "",
    refreshSecret: env.JWT_REFRESH_SECRET || "",
    challengeSecret: env.AUTH_CHALLENGE_SECRET || "",
    authDelivery: env.AUTH_DELIVERY || "disabled",
    consoleAuthDelivery: !production && env.AUTH_DELIVERY === "console",
    emailApiKey: env.EMAIL_SERVICE_API_KEY || "",
    emailFrom: env.EMAIL_FROM || "PureCap <noreply@purecap.store>",
    cloudinaryCloudName: env.CLOUDINARY_CLOUD_NAME || "",
    cloudinaryApiKey: env.CLOUDINARY_API_KEY || "",
    cloudinaryApiSecret: env.CLOUDINARY_API_SECRET || "",
    pinPrefixes,
    shippingFeePaise,
    razorpayKeyId: (env.RAZORPAY_KEY_ID || "").trim(),
    razorpayKeySecret: (env.RAZORPAY_KEY_SECRET || "").trim(),
    razorpayWebhookSecret: (env.RAZORPAY_WEBHOOK_SECRET || "").trim(),
    reservationTtlMinutes,
    seedAdminEmail: (env.SEED_ADMIN_EMAIL || "").trim().toLowerCase(),
    seedAdminPassword: env.SEED_ADMIN_PASSWORD || "",
  };
}

export function gatewayConfigured(config) {
  return testKey.test(config.razorpayKeyId) && Boolean(config.razorpayKeySecret.trim()) &&
    ![config.accessSecret, config.refreshSecret, config.challengeSecret].includes(config.razorpayKeySecret);
}

export function webhookConfigured(config) {
  return Boolean(testKey.test(config.razorpayKeyId) && config.razorpayWebhookSecret.trim() &&
    ![config.razorpayKeySecret, config.accessSecret, config.refreshSecret, config.challengeSecret]
      .includes(config.razorpayWebhookSecret));
}

// Reconciliation is independent of checkout availability, but also test-only.
export function isolatedTestCheckout(config) {
  return config.production && testKey.test(config.razorpayKeyId);
}

export function paymentsEnabled(config) {
  // PureCap is pre-launch. Never start a payment using a live key.
  if (!gatewayConfigured(config)) return false;
  const ready = config.production
    ? isolatedTestCheckout(config) && (!config.razorpayWebhookSecret || webhookConfigured(config))
    : webhookConfigured(config);
  return Boolean(config.mongoUri && config.pinPrefixes.length && authConfigured(config) &&
    ready &&
    (!config.production || config.frontendOrigins.every((origin) => origin.startsWith("https://"))));
}

export function authConfigured(config) {
  const secrets = [config.accessSecret, config.refreshSecret, config.challengeSecret];
  return secrets.every((secret) => secret.length >= 32) && new Set(secrets).size === secrets.length;
}
