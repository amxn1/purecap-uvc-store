import { randomUUID } from "node:crypto";
import { ZodError, z } from "zod";

export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function requestId(req, res, next) {
  req.requestId = randomUUID();
  res.set("X-Request-Id", req.requestId);
  next();
}

export function requestLogger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    if (process.env.NODE_TEST_CONTEXT) return;
    console.info(JSON.stringify({
      level: res.statusCode >= 500 ? "error" : "info",
      requestId: req.requestId,
      method: req.method,
      // Never log raw request URLs, including tokens and unrecognized paths.
      route: req.route?.path ?? "[unmatched]",
      status: res.statusCode,
      durationMs: Date.now() - start
    }));
  });
  next();
}

/**
 * @param {any} res
 * @param {unknown} data
 * @param {{ status?: number; meta?: Record<string, unknown> }} [options]
 */
export function send(res, data, options = {}) {
  const { status = 200, meta } = options;
  return res.status(status).json(meta ? { data, meta } : { data });
}

export function rateLimitHandler(req, res) {
  return res.status(429).json({
    error: { code: "RATE_LIMITED", message: "Too many requests. Try again later." },
    requestId: req.requestId
  });
}

export function unavailable(_req, _res, next) {
  next(new ApiError(501, "NOT_IMPLEMENTED", "This operation is unavailable in the scaffold."));
}

export function paymentsDisabled(_req, _res, next) {
  next(new ApiError(503, "PAYMENTS_DISABLED", "Online payments are not enabled."));
}

export function handleError(error, req, res, next) {
  if (res.headersSent) return next(error);
  let status = 500;
  let result = { code: "INTERNAL_ERROR", message: "The request could not be completed." };

  if (error instanceof ApiError) {
    status = error.status;
    result = { code: error.code, message: error.message };
  } else if (error instanceof ZodError) {
    status = 400;
    result = {
      code: "INVALID_INPUT",
      message: "Check the fields and try again.",
      details: error.issues.map((issue) => ({ field: issue.path.join("."), message: issue.message }))
    };
  } else if (error.type === "entity.parse.failed" || error.type === "entity.too.large" ||
             error.type === "encoding.unsupported" || error.type === "charset.unsupported") {
    status = error.status;
    result = { code: "INVALID_BODY", message: "Provide a valid JSON request body within the size limit." };
  } else if (error.name === "ValidationError" || error.name === "CastError") {
    status = 400;
    result = { code: "INVALID_INPUT", message: error.name === "ValidationError" ? "Check the submitted values." : "Invalid identifier." };
  } else if (error.code === 11000) {
    status = 409;
    result = { code: "CONFLICT", message: "The record conflicts with an existing entry." };
  } else {
    console.error("Request failed", { requestId: req.requestId, errorType: error.name });
  }

  return res.status(status).json({ error: result, requestId: req.requestId });
}

export const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);
export const productIdParam = z.string().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/);
export const slug = z.string().min(1).max(100).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
