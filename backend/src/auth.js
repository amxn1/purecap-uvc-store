import { createHash, createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { Router } from "express";
import { z } from "zod";
import { authConfigured } from "./config.js";
import { limitIdentity, limitLogin, sharedLimit } from "./auth-limits.js";
import { ApiError, objectId, send } from "./http.js";
import { assertDeliveryReady, sendMail } from "./mail.js";
import { AuthChallenge, NewsletterSubscriber, RefreshSession, User } from "./models/index.js";

const issuer = "uv-c-store-api";
const otpSeconds = 600;
const resetSeconds = 900;
const refreshMs = 7 * 24 * 60 * 60 * 1000;
const maximumAttempts = 5;
const passwordCost = 12;
const dummyHash = bcrypt.hash(randomBytes(32).toString("hex"), passwordCost);
const email = z.string().trim().toLowerCase().email().max(254);
const password = z.string().min(8).max(72)
  .refine((value) => Buffer.byteLength(value, "utf8") <= 72, "Use at most 72 password bytes.");
const credentials = z.object({ email, password }).strict();
const signup = credentials.extend({
  name: z.string().trim().min(1).max(100),
  marketingOptIn: z.boolean().default(false),
});
const otpSchema = z.object({ challengeId: objectId, otp: z.string().regex(/^\d{6}$/) }).strict();
const resendSchema = z.object({ challengeId: objectId }).strict();
const resetSchema = z.object({ challengeId: objectId, token: z.string().regex(/^[a-f0-9]{64}$/), password }).strict();
const profileSchema = z.object({
  name: z.string().trim().min(1).max(100),
  marketingOptIn: z.boolean().optional(),
}).strict();



/**
 * Idempotently ensure a bootstrap super_admin exists when SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are set.
 */
export async function ensureBootstrapSuperAdmin(config) {
  const emailValue = (config.seedAdminEmail || "").trim().toLowerCase();
  const passValue = config.seedAdminPassword || "";
  if (!emailValue || !passValue) return false;
  if (!z.string().email().max(254).safeParse(emailValue).success) return false;
  if (passValue.length < 8 || Buffer.byteLength(passValue, "utf8") > 72) return false;
  if (mongoose.connection.readyState !== 1) return false;

  const existing = await User.findOne({ email: emailValue }).lean();
  if (existing) return existing.accountType === "staff" && existing.role === "super_admin";

  const passwordHash = await bcrypt.hash(passValue, passwordCost);
  await User.findOneAndUpdate(
    { email: emailValue },
    {
      $setOnInsert: {
        name: "Store Super Admin",
        accountType: "staff",
        role: "super_admin",
        passwordHash,
        verifiedAt: new Date(),
      },
    },
    { upsert: true, runValidators: true },
  );
  return true;
}

function authError(message = "Sign in to continue.") {
  return new ApiError(401, "AUTH_REQUIRED", message);
}

function assertAuthReady(config) {
  if (!authConfigured(config) || mongoose.connection.readyState !== 1) {
    throw new ApiError(503, "AUTH_UNAVAILABLE", "Authentication is unavailable.");
  }
}

export function requireOrigin(config) {
  const allowed = config.frontendOrigins?.length ? config.frontendOrigins : [config.frontendOrigin];
  return function checkOrigin(req, _res, next) {
    const origin = req.get("Origin");
    if ((config.production && !origin) || (origin && !allowed.includes(origin))) {
      return next(new ApiError(403, "ORIGIN_NOT_ALLOWED", "Request origin is not allowed."));
    }
    next();
  };
}

async function sendCode(config, challenge, secret, toEmail) {
  assertDeliveryReady(config);
  if (config.consoleAuthDelivery) {
    console.info("Development authentication code", {
      purpose: challenge.purpose, challengeId: String(challenge.id), code: secret
    });
    return;
  }
  const isReset = challenge.purpose === "reset-password";
  const subject = isReset ? "Reset your PureCap password" : "Your PureCap verification code";
  if (isReset) {
    // Fragments stay in the browser and out of HTTP request URLs and edge logs.
    const resetUrl = `${config.frontendOrigin}/reset-password#challengeId=${encodeURIComponent(String(challenge.id))}&token=${encodeURIComponent(secret)}`;
    const text = `Reset your PureCap password (link expires in 15 minutes):\n${resetUrl}`;
    const html = `<div style="font-family:Poppins,system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#172a22;">
      <h2 style="margin:0 0 12px;">Reset your PureCap password</h2>
      <p style="margin:0 0 20px;line-height:1.6;color:#4b6157;">Click here to <a href="${resetUrl}" style="color:#1f3c2f;font-weight:600;text-decoration:underline;">reset your PureCap password</a>. This link expires in 15 minutes.</p>
      <p style="margin:0 0 20px;"><a href="${resetUrl}" style="display:inline-block;padding:12px 24px;border-radius:999px;background:#1f3c2f;color:#ffffff;text-decoration:none;font-weight:600;">Reset password</a></p>
      <p style="margin:0;font-size:12px;color:#4b6157;">If you did not request a password reset, you can ignore this email.</p>
    </div>`;
    await sendMail(config, { to: toEmail, subject, text, html });
    return;
  }
  const text = `Your PureCap verification code is ${secret}. It expires in 10 minutes.`;
  const html = `<div style="font-family:Poppins,system-ui,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#172a22;">
    <h2 style="margin:0 0 12px;">Your PureCap verification code</h2>
    <p style="margin:0 0 16px;color:#4b6157;">Enter this 6-digit code in the storefront. It expires in 10 minutes.</p>
    <p style="margin:0;font-size:28px;font-weight:700;letter-spacing:0.25em;color:#1f3c2f;">${secret}</p>
  </div>`;
  await sendMail(config, { to: toEmail, subject, text, html });
}

function challengeHash(config, id, secret) {
  return createHmac("sha256", config.challengeSecret).update(`${id}:${secret}`).digest("hex");
}

function tokenHash(token) {
  return createHash("sha256").update(token).digest("hex");
}

function accountView(user) {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    role: user.role,
    marketingOptIn: Boolean(user.marketingOptIn),
    permissions: user.permissions || [],
  };
}

function readToken(token, config, audience, type) {
  if (!token) throw authError();
  try {
    const secret = type === "access" ? config.accessSecret : config.refreshSecret;
    const payload = jwt.verify(token, secret, { algorithms: ["HS256"], audience, issuer });
    if (payload.type !== type || !Number.isSafeInteger(payload.exp) || !objectId.safeParse(payload.sub).success ||
        !objectId.safeParse(payload.sid).success) {
      throw authError();
    }
    return payload;
  } catch {
    throw authError();
  }
}

function accessToken(config, user, audience, sessionId) {
  return jwt.sign({ sid: String(sessionId), type: "access", role: user.role }, config.accessSecret, {
    algorithm: "HS256", issuer, audience, subject: String(user._id), expiresIn: "15m"
  });
}

function refreshToken(config, userId, audience, sessionId, expiresAt) {
  return jwt.sign({ sid: String(sessionId), type: "refresh", exp: Math.floor(expiresAt.getTime() / 1000) },
    config.refreshSecret, {
      algorithm: "HS256", issuer, audience, subject: String(userId), jwtid: randomUUID()
    });
}

function refreshCookie(config, audience) {
  return { name: audience === "staff" ? "staff_refresh" : "customer_refresh", options: {
    httpOnly: true,
    secure: config.production,
    sameSite: "lax",
    path: audience === "staff" ? "/api/admin/auth" : "/api/auth"
  } };
}

function sessionResponse(config, res, user, audience, session, refresh, registered = false) {
  const cookie = refreshCookie(config, audience);
  res.cookie(cookie.name, refresh, { ...cookie.options, expires: session.expiresAt });
  return send(res, { accessToken: accessToken(config, user, audience, session._id), user: accountView(user),
    ...(registered ? { registered: true } : {}) });
}

async function startSession(config, res, user, audience, registered = false) {
  const sessionId = new mongoose.Types.ObjectId();
  const expiresAt = new Date(Date.now() + refreshMs);
  const refresh = refreshToken(config, user._id, audience, sessionId, expiresAt);
  const session = await RefreshSession.create({ _id: sessionId, userId: user._id, audience,
    tokenHash: tokenHash(refresh), familyId: randomUUID(), expiresAt });
  return sessionResponse(config, res, user, audience, session, refresh, registered);
}

function activeSession(payload, audience) {
  return { _id: payload.sid, userId: payload.sub, audience, revokedAt: null, expiresAt: { $gt: new Date() } };
}

async function activeUser(id, audience) {
  const user = await User.findOne({ _id: id, accountType: audience, blockedAt: null, verifiedAt: { $ne: null } });
  if (!user || (audience === "staff" && !["staff", "super_admin", "vendor"].includes(user.role))) throw authError();
  return user;
}

export function requireRole(config, audience) {
  return async function authenticate(req, _res, next) {
    const token = /^Bearer (\S+)$/i.exec(req.get("Authorization") || "")?.[1];
    if (!token) throw authError();
    assertAuthReady(config);
    const payload = readToken(token, config, audience, "access");
    const [session, user] = await Promise.all([
      RefreshSession.exists(activeSession(payload, audience)),
      activeUser(payload.sub, audience)
    ]);
    if (!session || user.role !== payload.role) throw authError();
    req.user = user;
    next();
  };
}

export function permit(permission) {
  return function checkPermission(req, _res, next) {
    if (req.user.role !== "super_admin" && !req.user.permissions.includes(permission)) {
      return next(new ApiError(403, "FORBIDDEN", "You do not have permission for this action."));
    }
    next();
  };
}

function refreshHandlers(router, config, audience) {
  const cookie = refreshCookie(config, audience);
  router.post("/refresh", requireOrigin(config), sharedLimit(config, audience + "-refresh", 35), async (req, res) => {
    assertAuthReady(config);
    const suppliedToken = req.cookies[cookie.name];
    const payload = readToken(suppliedToken, config, audience, "refresh");
    const user = await activeUser(payload.sub, audience);
    const query = activeSession(payload, audience);
    const expiresAt = new Date(payload.exp * 1000);
    const nextToken = refreshToken(config, user._id, audience, payload.sid, expiresAt);
    const session = await RefreshSession.findOneAndUpdate({ ...query, tokenHash: tokenHash(suppliedToken) },
      { $set: { tokenHash: tokenHash(nextToken) } }, { returnDocument: "after" });
    if (!session) {
      await RefreshSession.updateOne(query, { $set: { revokedAt: new Date() } });
      res.clearCookie(cookie.name, cookie.options);
      throw authError("Your session expired. Sign in again.");
    }
    return sessionResponse(config, res, user, audience, session, nextToken);
  });
  router.post("/logout", requireOrigin(config), async (req, res) => {
    const token = req.cookies[cookie.name];
    res.clearCookie(cookie.name, cookie.options);
    if (!token) return res.sendStatus(204);
    assertAuthReady(config);
    let payload;
    try {
      payload = readToken(token, config, audience, "refresh");
    } catch {
      return res.sendStatus(204);
    }
    await RefreshSession.updateOne(activeSession(payload, audience), { $set: { revokedAt: new Date() } });
    return res.sendStatus(204);
  });
}

function makeChallenge(config, user, purpose) {
  const expiresInSeconds = purpose === "reset-password" ? resetSeconds : otpSeconds;
  const secret = purpose === "reset-password"
    ? randomBytes(32).toString("hex")
    : String(randomInt(0, 1_000_000)).padStart(6, "0");
  const challenge = new AuthChallenge({ userId: user?._id, purpose,
    expiresAt: new Date(Date.now() + expiresInSeconds * 1000) });
  challenge.secretHash = challengeHash(config, challenge.id, secret);
  return { challenge, secret, response: { challengeId: challenge.id, expiresInSeconds } };
}

async function deliver(config, created, toEmail) {
  await created.challenge.save();
  if (created.challenge.userId) await sendCode(config, created.challenge, created.secret, toEmail);
}

async function consume(config, id, secret, purposes) {
  const digest = challengeHash(config, id, secret);
  const active = { _id: id, purpose: { $in: purposes }, attempts: { $lt: maximumAttempts },
    consumedAt: null, expiresAt: { $gt: new Date() } };
  const counted = await AuthChallenge.findOneAndUpdate(active,
    { $inc: { attempts: 1 } }, { returnDocument: "after" });
  if (counted?.userId) {
    const challenge = await AuthChallenge.findOneAndUpdate({
      _id: counted._id, consumedAt: null, expiresAt: { $gt: new Date() }, secretHash: digest,
    }, { $set: { consumedAt: new Date() } }, { returnDocument: "after" });
    if (challenge) return challenge;
  }
  throw new ApiError(401, "INVALID_CHALLENGE", purposes.includes("reset-password")
    ? "This password reset link is invalid or expired. Request a new link."
    : "The verification code is invalid or expired.");
}

async function authenticatePassword(input, audience) {
  const user = await User.findOne({ email: input.email, accountType: audience }).select("+passwordHash");
  const valid = await bcrypt.compare(input.password, user?.passwordHash || await dummyHash);
  if (!valid || !user || user.blockedAt) throw authError("Email or password is incorrect.");
  return user;
}

export function customerAuth(config) {
  const router = Router();
  router.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  const limit = sharedLimit(config, "customer-auth", 35);
  router.post("/signup", limit, async (req, res) => {
    const input = signup.parse(req.body);
    assertAuthReady(config);
    assertDeliveryReady(config);
    await limitIdentity(config, "signup", input.email, 5, res);
    let user;
    const passwordHash = await bcrypt.hash(input.password, passwordCost);
    try {
      user = await User.create({
        email: input.email,
        name: input.name,
        accountType: "customer",
        role: "customer",
        passwordHash,
        marketingOptIn: input.marketingOptIn,
        marketingOptInAt: input.marketingOptIn ? new Date() : null,
      });
    } catch (error) {
      if (error.code !== 11000) throw error;
      const existing = await User.findOne({ email: input.email, accountType: "customer" });
      if (existing && !existing.verifiedAt && !existing.blockedAt) {
        existing.name = input.name;
        existing.passwordHash = passwordHash;
        existing.marketingOptIn = input.marketingOptIn;
        existing.marketingOptInAt = input.marketingOptIn ? new Date() : null;
        user = await existing.save();
      }
    }
    const challenge = makeChallenge(config, user, "signup");
    await deliver(config, challenge, user?.email);
    return send(res, challenge.response, { status: 202 });
  });
  router.post("/login", limit, async (req, res) => {
    const input = credentials.parse(req.body);
    assertAuthReady(config);
    assertDeliveryReady(config);
    await limitLogin(config, "customer-login", req, res, input.email);
    const user = await authenticatePassword(input, "customer");
    const challenge = makeChallenge(config, user, "login");
    await deliver(config, challenge, user.email);
    return send(res, challenge.response, { status: 202 });
  });
  router.post("/verify-otp", requireOrigin(config), limit, async (req, res) => {
    const input = otpSchema.parse(req.body);
    assertAuthReady(config);
    const challenge = await consume(config, input.challengeId, input.otp, ["signup", "login"]);
    const identity = { _id: challenge.userId, accountType: "customer", blockedAt: null };
    const verification = await User.updateOne({ ...identity, verifiedAt: null }, { $set: { verifiedAt: new Date() } });
    const user = await activeUser(challenge.userId, "customer");
    if (challenge.purpose === "signup" && user.marketingOptIn) {
      await NewsletterSubscriber.findOneAndUpdate(
        { email: user.email },
        {
          $set: {
            status: "subscribed",
            name: user.name,
            source: "signup",
            subscribedAt: new Date(),
            unsubscribedAt: null,
          },
        },
        { upsert: true },
      );
    }
    return startSession(config, res, user, "customer", verification.modifiedCount === 1);
  });
  router.post("/resend-otp", limit, async (req, res) => {
    const { challengeId } = resendSchema.parse(req.body);
    assertAuthReady(config);
    assertDeliveryReady(config);
    const now = new Date();
    const original = await AuthChallenge.findOne({
      _id: challengeId, purpose: { $in: ["signup", "login"] }, consumedAt: null,
      expiresAt: { $gt: now }, createdAt: { $lte: new Date(now.getTime() - 30_000) }
    });
    if (!original) {
      throw new ApiError(409, "CHALLENGE_NOT_AVAILABLE", "Wait 30 seconds before requesting a new code. Restart sign-in if the code expired.");
    }
    const user = original.userId
      ? await User.findOne({ _id: original.userId, accountType: "customer", blockedAt: null })
      : null;
    if (user) await limitIdentity(config, "resend", user.email, 5, res);
    const consumed = await AuthChallenge.updateOne({ _id: original._id, consumedAt: null, expiresAt: { $gt: new Date() } },
      { $set: { consumedAt: new Date() } });
    if (!consumed.modifiedCount) throw new ApiError(409, "CHALLENGE_NOT_AVAILABLE", "Request a new login code.");
    const challenge = makeChallenge(config, user, original.purpose);
    await deliver(config, challenge, user?.email);
    return send(res, challenge.response, { status: 202 });
  });
  router.post("/forgot-password", limit, async (req, res) => {
    const input = z.object({ email }).strict().parse(req.body);
    assertAuthReady(config);
    assertDeliveryReady(config);
    await limitIdentity(config, "recovery", input.email, 5, res);
    const user = await User.findOne({ email: input.email, accountType: "customer", blockedAt: null });
    const challenge = makeChallenge(config, user, "reset-password");
    await deliver(config, challenge, user?.email);
    return send(res, { accepted: true }, { status: 202 });
  });
  router.post("/reset-password", limit, async (req, res) => {
    const input = resetSchema.parse(req.body);
    assertAuthReady(config);
    const challenge = await consume(config, input.challengeId, input.token, ["reset-password"]);
    const updatedHash = await bcrypt.hash(input.password, passwordCost);
    const userId = challenge.userId;
    await mongoose.connection.transaction(async session => {
      const result = await User.updateOne({ _id: userId, accountType: "customer", blockedAt: null },
        { $set: { passwordHash: updatedHash } }, { session });
      if (!result.matchedCount) throw authError();
      const now = new Date();
      await RefreshSession.updateMany({ userId, revokedAt: null }, { $set: { revokedAt: now } }, { session });
      await AuthChallenge.updateMany({ userId, consumedAt: null }, { $set: { consumedAt: now } }, { session });
    });
    return res.sendStatus(204);
  });
  refreshHandlers(router, config, "customer");
  return router;
}

export function staffAuth(config) {
  const router = Router();
  router.use((_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  router.post("/login", requireOrigin(config), sharedLimit(config, "staff-auth", 35), async (req, res) => {
    const input = credentials.parse(req.body);
    assertAuthReady(config);
    await limitLogin(config, "staff-login", req, res, input.email);
    const candidate = await authenticatePassword(input, "staff");
    const user = await activeUser(candidate._id, "staff");
    return startSession(config, res, user, "staff");
  });
  refreshHandlers(router, config, "staff");
  return router;
}

export function accountRouter(config) {
  const router = Router();
  router.use(requireRole(config, "customer"));
  router.get("/", (req, res) => send(res, accountView(req.user)));
  router.patch("/", async (req, res) => {
    const { name, marketingOptIn } = profileSchema.parse(req.body);
    req.user.name = name;
    if (marketingOptIn !== undefined) {
      req.user.marketingOptIn = marketingOptIn;
      req.user.marketingOptInAt = marketingOptIn ? new Date() : null;
      await NewsletterSubscriber.findOneAndUpdate(
        { email: req.user.email },
        marketingOptIn
          ? { $set: { status: "subscribed", name, source: "account", subscribedAt: new Date(), unsubscribedAt: null } }
          : { $set: { status: "unsubscribed", unsubscribedAt: new Date() } },
        { upsert: marketingOptIn },
      );
    }
    await req.user.save();
    return send(res, accountView(req.user));
  });
  return router;
}
