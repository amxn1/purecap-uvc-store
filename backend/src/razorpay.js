import { createHmac, timingSafeEqual } from "node:crypto";
import { ApiError } from "./http.js";

const RAZORPAY_API = "https://api.razorpay.com/v1";

function safeEqualHex(aHex, bHex) {
  if (!aHex || !bHex) return false;
  const a = Buffer.from(String(aHex).toLowerCase(), "utf8");
  const b = Buffer.from(String(bHex).toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

export function createRazorpayClient(config) {
  if (config.razorpayClient) return config.razorpayClient;

  const authHeader = `Basic ${Buffer.from(`${config.razorpayKeyId}:${config.razorpayKeySecret}`).toString("base64")}`;

  async function call(path, method, body) {
    let response;
    try {
      response = await fetch(`${RAZORPAY_API}${path}`, {
        method,
        headers: {
          Authorization: authHeader,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch {
      throw new ApiError(502, "PAYMENT_PROVIDER_ERROR", "Could not reach Razorpay.");
    }
    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      const desc = payload?.error?.description || "Payment provider rejected the request.";
      throw new ApiError(502, "PAYMENT_PROVIDER_ERROR", desc);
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
    createRefund({ paymentId, amountPaise, notes }) {
      return call(`/payments/${encodeURIComponent(paymentId)}/refund`, "POST", {
        amount: amountPaise,
        ...(notes ? { notes } : {}),
      });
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
  const secret = config.razorpayWebhookSecret || config.razorpayKeySecret;
  if (!secret || !rawBody || !signatureHeader) return false;
  const expected = createHmac("sha256", secret).update(rawBody).digest("hex");
  return safeEqualHex(expected, signatureHeader);
}
