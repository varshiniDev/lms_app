import crypto from "node:crypto";
import { query, queryOne, tx } from "../config/db.js";
import { env } from "../config/env.js";
import { hashPassword, verifyPassword, DUMMY_HASH } from "../utils/passwords.js";
import { signAccessToken, accessTokenSeconds, newRefreshToken, hashToken } from "../utils/tokens.js";
import { utcNowSql, utcSql } from "../utils/dates.js";
import { badRequest, locked, unauthorized, validationError } from "../utils/errors.js";
import { loadActor, profileOf } from "./actor.service.js";

async function issueRefreshToken(userId, familyId, meta, conn) {
  const token = newRefreshToken();
  const expires = new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 86400 * 1000);
  await query(
    "INSERT INTO refresh_tokens (user_id, token_hash, family_id, expires_at, user_agent, ip_address) VALUES (?, ?, ?, ?, ?, ?)",
    [userId, hashToken(token), familyId, utcSql(expires), (meta.userAgent || "").slice(0, 255) || null, meta.ip || null],
    conn,
  );
  return { refreshToken: token, refreshExpiresAt: expires };
}

async function session(actor, familyId, meta, conn) {
  const refresh = await issueRefreshToken(actor.id, familyId, meta, conn);
  return { accessToken: signAccessToken(actor.id), expiresIn: accessTokenSeconds(), ...refresh, user: profileOf(actor) };
}

export async function login({ username, password }, meta) {
  const user = await queryOne("SELECT id, password_hash, is_active, failed_logins, locked_until FROM users WHERE username = ?", [username.trim()]);
  const now = new Date();
  if (user?.locked_until && new Date(user.locked_until) > now) {
    const mins = Math.ceil((new Date(user.locked_until) - now) / 60000);
    throw locked(`Too many wrong passwords. This account is locked for ${mins} more minute${mins === 1 ? "" : "s"}.`);
  }
  const valid = await verifyPassword(password, user?.password_hash || DUMMY_HASH);
  if (!user || !valid) {
    if (user) {
      const failed = user.failed_logins + 1;
      const lock = failed >= env.LOGIN_MAX_ATTEMPTS ? utcSql(new Date(Date.now() + env.LOGIN_LOCK_MINUTES * 60000)) : null;
      await query("UPDATE users SET failed_logins = ?, locked_until = ? WHERE id = ?", [lock ? 0 : failed, lock, user.id]);
    }
    throw unauthorized("Wrong username or password.");
  }
  if (!user.is_active) throw unauthorized("This login has been disabled. Please contact the academy.");
  await query("UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = ? WHERE id = ?", [utcNowSql(), user.id]);
  const actor = await loadActor(user.id);
  return session(actor, crypto.randomUUID(), meta);
}

/** Rotation: each refresh token works once. Re-using an old one means it was stolen -> the whole sign-in is revoked. */
export async function refresh(token, meta) {
  if (!token) throw unauthorized();
  const result = await tx(async (conn) => {
    const row = await queryOne("SELECT id, user_id, family_id, expires_at, revoked_at FROM refresh_tokens WHERE token_hash = ? FOR UPDATE", [hashToken(token)], conn);
    if (!row) return { error: unauthorized() };
    if (row.revoked_at) {
      // Committed before the error is returned, so the revocation sticks.
      await query("UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, ?) WHERE family_id = ?", [utcNowSql(), row.family_id], conn);
      return { error: unauthorized("Your session was ended for security reasons. Please sign in again.") };
    }
    if (new Date(row.expires_at) <= new Date()) return { error: unauthorized("Your session has expired. Please sign in again.") };
    const actor = await loadActor(row.user_id);
    if (!actor) return { error: unauthorized("Your login is no longer active.") };
    await query("UPDATE refresh_tokens SET revoked_at = ? WHERE id = ?", [utcNowSql(), row.id], conn);
    return { session: await session(actor, row.family_id, meta, conn) };
  });
  if (result.error) throw result.error;
  return result.session;
}

export async function logout(token) {
  if (!token) return;
  const row = await queryOne("SELECT family_id FROM refresh_tokens WHERE token_hash = ?", [hashToken(token)]);
  if (row) await query("UPDATE refresh_tokens SET revoked_at = COALESCE(revoked_at, ?) WHERE family_id = ?", [utcNowSql(), row.family_id]);
}

/** Sign the user out on every device (optionally keeping the device that asked). */
export async function revokeAllSessions(userId, keepToken) {
  const keep = keepToken ? await queryOne("SELECT family_id FROM refresh_tokens WHERE token_hash = ? AND user_id = ?", [hashToken(keepToken), userId]) : null;
  await query("UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL AND family_id <> ?", [utcNowSql(), userId, keep?.family_id || ""]);
}

export async function changePassword(actor, { currentPassword, newPassword }, keepToken) {
  const user = await queryOne("SELECT password_hash FROM users WHERE id = ?", [actor.id]);
  if (!(await verifyPassword(currentPassword, user.password_hash))) throw validationError([{ field: "currentPassword", message: "Current password is wrong." }]);
  if (currentPassword === newPassword) throw validationError([{ field: "newPassword", message: "Choose a password different from the current one." }]);
  if (newPassword.toLowerCase().includes(actor.username.toLowerCase())) throw validationError([{ field: "newPassword", message: "The password must not contain your username." }]);
  await query("UPDATE users SET password_hash = ?, password_changed_at = ?, must_change_password = 0 WHERE id = ?", [await hashPassword(newPassword), utcNowSql(), actor.id]);
  await revokeAllSessions(actor.id, keepToken);
}

/** Housekeeping for a cron job: drop refresh tokens that expired more than a day ago. */
export async function purgeExpiredTokens() {
  const r = await query("DELETE FROM refresh_tokens WHERE expires_at < UTC_TIMESTAMP() - INTERVAL 1 DAY");
  return r.affectedRows;
}

export const assertLoginInput = (b) => {
  if (!b || typeof b.username !== "string" || typeof b.password !== "string" || !b.username.trim() || !b.password) throw badRequest("Enter your username and password.");
};
