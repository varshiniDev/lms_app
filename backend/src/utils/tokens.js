import crypto from "node:crypto";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

const ISSUER = "foundix-lms";

export function signAccessToken(userId) {
  return jwt.sign({ typ: "access" }, env.JWT_ACCESS_SECRET, { subject: String(userId), expiresIn: env.JWT_ACCESS_TTL, issuer: ISSUER, algorithm: "HS256" });
}

/** Returns the user id, or null if the token is missing, expired or forged. */
export function verifyAccessToken(token) {
  try {
    const p = jwt.verify(token, env.JWT_ACCESS_SECRET, { issuer: ISSUER, algorithms: ["HS256"] });
    return p.typ === "access" ? Number(p.sub) : null;
  } catch {
    return null;
  }
}

export const accessTokenSeconds = () => {
  const m = /^(\d+)\s*([smhd])$/.exec(env.JWT_ACCESS_TTL);
  if (!m) return 900;
  return Number(m[1]) * { s: 1, m: 60, h: 3600, d: 86400 }[m[2]];
};

/** Opaque refresh token: only its SHA-256 hash is stored in the database. */
export const newRefreshToken = () => crypto.randomBytes(32).toString("base64url");
export const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
