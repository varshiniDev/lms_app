// In-memory rate limits (one Node process on Hostinger, so memory counters are accurate; no Redis needed).
import { rateLimit, ipKeyGenerator } from "express-rate-limit";
import { env } from "../config/env.js";

const message = (text) => ({ error: { code: "TOO_MANY_REQUESTS", message: text } });

export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: env.isTest ? 10_000 : 300,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: message("Too many requests. Please slow down and try again in a minute."),
});

// Per IP + username, so one attacker cannot lock out everyone and one user cannot be brute-forced.
export const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.isTest ? 1_000 : 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip || "")}:${String(req.body?.username || "").toLowerCase().slice(0, 60)}`,
  message: message("Too many sign-in attempts. Please wait 15 minutes and try again."),
});
