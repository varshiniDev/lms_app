import { NAV } from "../config/navigation";

// Mirrors the backend rules (the API enforces them; this only hides what a login cannot use).
// "users" and "levels" are admin-only; "settings" (profile, password, academy details) is open to every login.
const ADMIN_ONLY = ["users", "levels"];
export const can = (user, screen, action = "view") => {
  if (!user) return false;
  if (user.isAdmin) return true;
  if (screen === "settings") return action === "view";
  if (ADMIN_ONLY.includes(screen)) return false;
  return (user.permissions?.[screen] || []).includes(action);
};
export const canSee = (user, key) => can(user, key, "view");
export const isStaffView = (user) => user && user.kind !== "student";

export const visibleNav = (user) => NAV
  .map((g) => ({ ...g, items: g.items.filter((i) => canSee(user, i.key)).map((i) => ({ ...i, label: i.labels?.[user?.kind] || i.label })) }))
  .filter((g) => g.items.length);
export const firstPath = (user) => visibleNav(user)[0]?.items[0]?.to || null;
