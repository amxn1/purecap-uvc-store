import { gatewayConfigured, webhookConfigured } from "./config.js";
import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "./http.js";

const RAZORPAY_API = "https://api.razorpay.com/v1";

function safeEqualHex(aHex, bHex) {
  if (typeof bHex !== "string" || !/^[0-9a-f]{64}$/i.test(bHex)) return false;
  const a = Buffer.from(String(aHex).toLowerCase(), "utf8");
  const b = Buffer.from(String(bHex).toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createRazorpayClient(config) {
  if (!gatewayConfigured(config)) {
    throw new ApiError(503, "PAYMENTS_DISABLED", "Razorpay test mode is unavailable.");
  }
  if (config.razorpayClient) return config.razorpayClient;

  const authHeader = `Basic ${Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString("base64")}`;

  async function call(path, method, body, headers = {}) {
    let response;
    try {
      response = await fetch(`${RAZORPAY_API}${path}`, {
        method,
        redirect: "error",
        signal: AbortSignal.timeout(15000),
        headers: {
          Authorization: authHeader,
          ...headers,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(502, "PAYMENT_PROVIDER_ERROR", "Could not reach Razorpay.");
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const desc = "Payment provider rejected the request.";
      const error = new ApiError(502, "PAYMENT_PROVIDER_ERROR", desc);
      error.rejected = response.status >= 400 && response.status < 500 && ![408, 409, 429].includes(response.status);
      throw error;
    }
    return payload;
  }

  return {
    createOrder({ amountPaise, currency = "INR", receipt, notes }) {
      return call("/orders", "POST", {
        amount: amountPaise,
        currency,
        receipt,
        notes,
      });
    },
    fetchPayment(paymentId) {
      return call(`/payments/${encodeURIComponent(paymentId)}`, "GET");
    },
    createRefund({ paymentId, amountPaise, notes, idempotencyKey }) {
      return call(`/payments/${encodeURIComponent(paymentId)}/refund`, "POST", {
        amount: amountPaise,
        ...(notes ? { notes } : {}),
      }, { "X-Refund-Idempotency": idempotencyKey });
    },
  };
}

export function verifyCheckoutSignature(config, { razorpayOrderId, razorpayPaymentId, razorpaySignature }) {
  const expected = createHmac("sha256", config.razorpayKeySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest("hex");
  return safeEqualHex(expected, razorpaySignature);
}

export function verifyWebhookSignature(config, rawBody, signatureHeader) {
  if (!webhookConfigured(config) || !Buffer.isBuffer(rawBody) || !rawBody.length) return false;
  const secret = config.razorpayWebhookSecret;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signatureHeader);
}
