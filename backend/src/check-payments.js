import { authConfigured, gatewayConfigured, getConfig, paymentsEnabled, webhookConfigured } from "./config.js";
import { createRazorpayClient } from "./razorpay.js";

const config = getConfig();
console.log("Razorpay mode:", config.razorpayKeyId.startsWith("rzp_test_") ? "test" :
  config.razorpayKeyId.startsWith("rzp_live_") ? "live" : "unknown");
const webhookOptional = config.production && !config.razorpayWebhookSecret;
if (!webhookConfigured(config)) console.log("Webhooks disabled." + (webhookOptional ? " Optional for isolated test sessions." : " Check the webhook secret."));
const checks = [
  ["Razorpay API keys", gatewayConfigured(config)],
  ...(webhookOptional ? [] : [["Separate webhook secret", webhookConfigured(config)]]),
  ["MongoDB URI", Boolean(config.mongoUri)],
  ["Distinct authentication and tracking secrets", authConfigured(config)],
  ["Serviceable PIN prefixes", config.pinPrefixes.length > 0],
  ["HTTPS storefront in production", !config.production || config.frontendOrigins.every((origin) => origin.startsWith("https://"))],
];

for (const [label, ready] of checks) console.log(ready ? "OK" : "CHECK", label);
const enabled = paymentsEnabled(config);
console.log(enabled ? "Required checkout settings present." : "New checkout sessions disabled. Check missing or reused settings.");
if (!enabled) process.exitCode = 1;
if (!process.argv.includes("--verify")) {
  console.log("Configuration only. Use --verify to check test credentials with Razorpay.");
} else if (gatewayConfigured(config)) {
  try {
    await createRazorpayClient(config).checkCredentials();
    console.log("OK Razorpay accepted the test credentials. No order created.");
  } catch (error) {
    console.error(error.code === "PAYMENT_PROVIDER_AUTH_FAILED"
      ? "FAIL Razorpay rejected the test credentials (401). Check the active test key ID and secret."
      : "FAIL Could not verify test credentials with Razorpay. Check network and gateway availability.");
    process.exitCode = 1;
  }
}
