import { ApiError } from "./http.js";

export function deliveryReady(config) {
  if (config.consoleAuthDelivery) return true;
  return config.authDelivery === "resend" && Boolean(config.emailApiKey && config.emailFrom);
}

export function assertDeliveryReady(config) {
  if (!deliveryReady(config)) {
    throw new ApiError(503, "AUTH_DELIVERY_UNAVAILABLE", "Email delivery is not configured.");
  }
}

export async function sendMail(config, { to, subject, text, html }) {
  assertDeliveryReady(config);

  if (config.consoleAuthDelivery) {
    console.info("Development email", { to, subject, text });
    return { delivered: true, transport: "console" };
  }

  if (config.authDelivery === "resend") {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: `Bearer ${config.emailApiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: config.emailFrom,
        to: [to],
        subject,
        text,
        ...(html ? { html } : {}),
      }),
    });
    if (!response.ok) {
      console.error("Resend email error", { status: response.status });
      throw new ApiError(502, "EMAIL_DELIVERY_FAILED", "Could not send email.");
    }
    return { delivered: true, transport: "resend" };
  }

  throw new ApiError(503, "AUTH_DELIVERY_UNAVAILABLE", "Email delivery is not configured.");
}
