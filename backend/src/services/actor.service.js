// The "actor" is the signed-in user as every service sees it: who they are, their level and permissions.
import { queryOne } from "../config/db.js";
import { SCREENS, ACTIONS } from "../config/permissions.js";

/** Public URL of a profile picture file name (random 32-hex name, so it cannot be guessed). */
export const avatarUrl = (file) => (file ? `/api/public/avatars/${file}` : null);

const parseJson = (v) => {
  if (v && typeof v === "object") return v;
  try { return JSON.parse(v || "{}"); } catch { return {}; }
};

export async function loadActor(userId) {
  const row = await queryOne(
    `SELECT u.id, u.username, u.full_name, u.email, u.is_active, u.must_change_password, u.student_id, u.staff_id, u.avatar_path,
            r.id AS role_id, r.name AS role_name, r.kind, r.permissions,
            COALESCE(s.name, st.name) AS linked_name
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN students s ON s.id = u.student_id
       LEFT JOIN staff st ON st.id = u.staff_id
      WHERE u.id = ?`,
    [userId],
  );
  if (!row || !row.is_active) return null;
  const isAdmin = row.kind === "admin";
  const raw = parseJson(row.permissions);
  const permissions = isAdmin
    ? Object.fromEntries(SCREENS.map((s) => [s, [...ACTIONS]]))
    : Object.fromEntries(SCREENS.filter((s) => Array.isArray(raw[s]) && raw[s].length).map((s) => [s, ACTIONS.filter((a) => raw[s].includes(a))]));
  return {
    id: row.id,
    username: row.username,
    fullName: row.full_name,
    email: row.email,
    kind: row.kind, // admin | trainer | student | custom
    isAdmin,
    role: { id: row.role_id, name: row.role_name, kind: row.kind },
    studentId: row.kind === "student" ? row.student_id : null,
    staffId: row.kind === "trainer" ? row.staff_id : null,
    linkedName: row.linked_name,
    avatarUrl: avatarUrl(row.avatar_path),
    mustChangePassword: row.must_change_password,
    permissions,
  };
}

export const can = (actor, screen, action = "view") => !!actor && (actor.isAdmin || (actor.permissions[screen] || []).includes(action));

/** Public profile returned by /auth/me and after login. */
export const profileOf = (a) => ({
  id: a.id, username: a.username, fullName: a.fullName, email: a.email, role: a.role, kind: a.kind, isAdmin: a.isAdmin,
  studentId: a.studentId, staffId: a.staffId, linkedName: a.linkedName, avatarUrl: a.avatarUrl, mustChangePassword: a.mustChangePassword, permissions: a.permissions,
});
