import { Router } from "express";
import { z } from "zod";
import { env } from "../config/env.js";
import { authenticate } from "../middleware/auth.js";
import { loginLimiter } from "../middleware/rateLimit.js";
import { ok, parseBody } from "../middleware/validate.js";
import { passwordRule } from "../utils/passwords.js";
import { profileOf } from "../services/actor.service.js";
import * as auth from "../services/auth.service.js";

// Web browsers keep the refresh token in an httpOnly cookie (JavaScript cannot read it).
// The Android app sends "X-Client-Type: native" and receives it in the body instead (stored in secure storage).
const COOKIE = "foundix_rt";
const cookieOptions = () => ({ httpOnly: true, secure: env.COOKIE_SECURE, sameSite: "strict", path: "/api/auth", maxAge: env.REFRESH_TOKEN_TTL_DAYS * 86400 * 1000 });
const isNative = (req) => req.get("x-client-type") === "native";
const meta = (req) => ({ ip: req.ip, userAgent: req.get("user-agent") });
const tokenFrom = (req) => req.cookies?.[COOKIE] || (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : null);

function sendSession(req, res, s) {
  const body = { accessToken: s.accessToken, expiresIn: s.expiresIn, user: s.user };
  if (isNative(req)) body.refreshToken = s.refreshToken;
  else res.cookie(COOKIE, s.refreshToken, cookieOptions());
  return ok(res, body);
}

const router = Router();

router.post("/login", loginLimiter, async (req, res) => {
  auth.assertLoginInput(req.body);
  sendSession(req, res, await auth.login(req.body, meta(req)));
});

router.post("/refresh", async (req, res) => {
  // No saved session at all (first visit / signed out) is a normal answer, not an error.
  if (!tokenFrom(req)) return ok(res, null);
  try {
    sendSession(req, res, await auth.refresh(tokenFrom(req), meta(req)));
  } catch (err) {
    res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined });
    throw err;
  }
});

router.post("/logout", async (req, res) => {
  await auth.logout(tokenFrom(req));
  res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined });
  ok(res, { signedOut: true });
});

router.post("/logout-all", authenticate, async (req, res) => {
  await auth.revokeAllSessions(req.actor.id);
  res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined });
  ok(res, { signedOut: true });
});

router.get("/me", authenticate, (req, res) => ok(res, profileOf(req.actor)));

const changeSchema = z.object({ currentPassword: z.string().min(1, "Enter your current password"), newPassword: passwordRule });
router.post("/change-password", authenticate, async (req, res) => {
  await auth.changePassword(req.actor, parseBody(changeSchema, req), tokenFrom(req));
  ok(res, { changed: true });
});

export default router;
