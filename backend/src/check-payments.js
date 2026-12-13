import { authConfigured, gatewayConfigured, getConfig, paymentsEnabled, webhookConfigured } from "./config.js";

const config = getConfig();
console.log("Razorpay mode:", config.razorpayKeyId.startsWith("rzp_test_") ? "test" :
  config.razorpayKeyId.startsWith("rzp_live_") ? "live" : "unknown");
const checks = [
  ["Razorpay API keys", gatewayConfigured(config)],
  ["Separate webhook secret", webhookConfigured(config)],
  ["MongoDB URI", Boolean(config.mongoUri)],
  ["Distinct authentication and tracking secrets", authConfigured(config)],
  ["Serviceable PIN prefixes", config.pinPrefixes.length > 0],
  ["HTTPS storefront in production", !config.production || config.frontendOrigins.every((origin) => origin.startsWith("https://"))],
];

for (const [label, ready] of checks) console.log(ready ? "OK" : "CHECK", label);
const enabled = paymentsEnabled(config);
console.log(enabled ? "Checkout configuration complete." : "New checkout sessions disabled. Check missing or reused settings.");
console.log("Configuration only. No credentials printed or requests made.");
if (!enabled) process.exitCode = 1;
