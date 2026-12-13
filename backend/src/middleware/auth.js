import { verifyAccessToken } from "../utils/tokens.js";
import { loadActor, can } from "../services/actor.service.js";
import { forbidden, unauthorized } from "../utils/errors.js";

/** Requires "Authorization: Bearer <access token>" and loads req.actor (fresh from the database on every request,
 *  so disabling a login or changing its level takes effect immediately). */
export async function authenticate(req, _res, next) {
  const header = req.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  const userId = token ? verifyAccessToken(token) : null;
  if (!userId) return next(unauthorized());
  const actor = await loadActor(userId);
  if (!actor) return next(unauthorized("Your login is no longer active."));
  req.actor = actor;
  req.log?.setBindings?.({ userId: actor.id });
  return next();
}

/** Screen permission check: requirePermission("students", "add"). */
export const requirePermission = (screen, action = "view") => (req, _res, next) =>
  next(can(req.actor, screen, action) ? undefined : forbidden());

export const requireAdmin = (req, _res, next) => next(req.actor?.isAdmin ? undefined : forbidden("Only an administrator can do this."));
