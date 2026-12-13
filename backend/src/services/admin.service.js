// User levels (roles) and logins (users). Administrator only.
import { z } from "zod";
import { query, queryOne } from "../config/db.js";
import { normalizePermissions } from "../config/permissions.js";
import { createResource } from "./crud.js";
import { avatarUrl } from "./actor.service.js";
import { revokeAllSessions } from "./auth.service.js";
import { hashPassword, passwordRule } from "../utils/passwords.js";
import { conflict, forbidden, notFound, validationError } from "../utils/errors.js";
import { requiredText, optionalText, optionalEmail, optionalId, id, bool } from "../validators/common.js";
import { utcNowSql } from "../utils/dates.js";

const parsePerms = (v) => { if (v && typeof v === "object") return v; try { return JSON.parse(v || "{}"); } catch { return {}; } };

// ---------------- User levels ----------------
const roleFields = { name: requiredText(60, "Name"), description: optionalText(255), permissions: z.record(z.string(), z.array(z.string())).optional() };

export const roles = createResource({
  table: "roles",
  label: "User level",
  columns: "t.*, (SELECT COUNT(*) FROM users u WHERE u.role_id = t.id) AS user_count",
  searchable: ["t.name", "t.description"],
  sortable: { name: "t.name", kind: "t.kind", userCount: "user_count" },
  defaultSort: "id",
  createSchema: z.object(roleFields),
  updateSchema: z.object(roleFields).partial(),
  prepareCreate: (d) => ({ name: d.name, description: d.description ?? "", kind: "custom", isSystem: false, permissions: JSON.stringify(normalizePermissions(d.permissions)) }),
  prepareUpdate(d, existing) {
    if (existing.isSystem) throw forbidden("Built-in levels (Administrator, Trainer, Student) cannot be changed.");
    const out = { ...d };
    if (d.description !== undefined) out.description = d.description ?? "";
    if (d.permissions !== undefined) out.permissions = JSON.stringify(normalizePermissions(d.permissions));
    return out;
  },
  beforeDelete(existing) {
    if (existing.isSystem) throw forbidden("Built-in levels (Administrator, Trainer, Student) cannot be deleted.");
  },
  map: (r) => ({ ...r, permissions: parsePerms(r.permissions), userCount: Number(r.userCount) }),
});

// ---------------- Logins ----------------
const username = z.string().trim().min(3, "At least 3 characters").max(60).regex(/^[A-Za-z0-9._-]+$/, "Use letters, numbers, dot, - or _ only");
const userFields = {
  username,
  fullName: requiredText(120, "Full name"),
  email: optionalEmail,
  roleId: id,
  studentId: optionalId,
  staffId: optionalId,
  isActive: bool.optional(),
  mustChangePassword: bool.optional(),
};
const createUserSchema = z.object({ ...userFields, password: passwordRule });
const updateUserSchema = z.object({ ...userFields, password: passwordRule.optional() }).partial();

/** Trainer logins link to a trainer, student logins to a student, others to nothing. */
async function checkLink(d, conn) {
  const role = await queryOne("SELECT kind FROM roles WHERE id = ?", [d.roleId], conn);
  if (!role) throw validationError([{ field: "roleId", message: "Choose a valid user level." }]);
  if (role.kind === "student") {
    if (!d.studentId) throw validationError([{ field: "studentId", message: "Select the student this login belongs to." }]);
    d.staffId = null;
  } else if (role.kind === "trainer") {
    if (!d.staffId) throw validationError([{ field: "staffId", message: "Select the trainer this login belongs to." }]);
    const s = await queryOne("SELECT is_trainer FROM staff WHERE id = ?", [d.staffId], conn);
    if (!s) throw validationError([{ field: "staffId", message: "Choose a valid trainer." }]);
    if (!s.is_trainer) throw validationError([{ field: "staffId", message: "This staff member is not marked as a trainer." }]);
    d.studentId = null;
  } else {
    // office logins (admin / custom levels) may be linked to their staff record; never to a student
    d.studentId = null;
    if (d.staffId) {
      const s = await queryOne("SELECT id FROM staff WHERE id = ?", [d.staffId], conn);
      if (!s) throw validationError([{ field: "staffId", message: "Choose a valid staff member." }]);
    } else d.staffId = null;
  }
  return role.kind;
}

const activeAdmins = async (conn, excludeId) =>
  (await queryOne("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.kind = 'admin' AND u.is_active = 1 AND u.id <> ?", [excludeId], conn)).n;

export const users = createResource({
  table: "users",
  label: "User",
  from: "users t JOIN roles r ON r.id = t.role_id LEFT JOIN students s ON s.id = t.student_id LEFT JOIN staff st ON st.id = t.staff_id",
  columns: `t.id, t.username, t.full_name, t.email, t.role_id, t.student_id, t.staff_id, t.is_active, t.must_change_password,
    t.last_login_at, t.locked_until, t.created_at, t.avatar_path, r.name AS role_name, r.kind AS role_kind, COALESCE(s.name, st.name) AS linked_name`,
  searchable: ["t.username", "t.full_name", "t.email", "s.name", "st.name"],
  sortable: { username: "t.username", fullName: "t.full_name", roleName: "r.name", lastLoginAt: "t.last_login_at", createdAt: "t.created_at" },
  defaultSort: "id",
  filters: {
    roleId: { sql: "t.role_id = ?", schema: id },
    kind: { sql: "r.kind = ?", schema: z.enum(["admin", "trainer", "student", "custom"]) },
    isActive: { sql: "t.is_active = ?", schema: bool },
  },
  createSchema: createUserSchema,
  updateSchema: updateUserSchema,
  async prepareCreate(d, _actor, conn) {
    const out = { ...d };
    await checkLink(out, conn);
    const { password, ...rest } = out;
    return { ...rest, passwordHash: await hashPassword(password), passwordChangedAt: utcNowSql(), isActive: d.isActive ?? true, mustChangePassword: d.mustChangePassword ?? true };
  },
  async prepareUpdate(d, existing, actor, conn) {
    const out = { ...d };
    const merged = { roleId: existing.roleId, studentId: existing.studentId, staffId: existing.staffId, ...d };
    const kind = await checkLink(merged, conn);
    out.studentId = merged.studentId; out.staffId = merged.staffId;
    const demoting = existing.roleKind === "admin" && kind !== "admin";
    const disabling = d.isActive === false && existing.isActive;
    if (existing.id === actor.id && (demoting || disabling)) throw forbidden("You cannot disable or demote your own account.");
    if ((demoting || disabling) && existing.roleKind === "admin" && (await activeAdmins(conn, existing.id)) === 0) throw conflict("At least one active administrator must remain.");
    if (d.password) {
      out.passwordHash = await hashPassword(d.password);
      out.passwordChangedAt = utcNowSql();
      out.failedLogins = 0; out.lockedUntil = null;
      if (existing.id !== actor.id && d.mustChangePassword === undefined) out.mustChangePassword = true;
    }
    delete out.password;
    return out;
  },
  async afterWrite(record, _actor, conn, { isNew, before }) {
    // Password reset, disabling or a level change signs the user out on every device.
    if (!isNew && (record.isActive === false || record.roleId !== before.roleId)) await revokeAllSessionsTx(record.id, conn);
  },
  async beforeDelete(existing, actor, conn) {
    if (existing.id === actor.id) throw forbidden("You cannot delete your own account.");
    if (existing.roleKind === "admin" && (await activeAdmins(conn, existing.id)) === 0) throw conflict("At least one active administrator must remain.");
  },
  map: (r) => { const out = { ...r, avatarUrl: avatarUrl(r.avatarPath) }; delete out.avatarPath; return out; },
});

async function revokeAllSessionsTx(userId, conn) {
  await query("UPDATE refresh_tokens SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL", [utcNowSql(), userId], conn);
}

/** Password reset by an admin also ends that user's sessions (run after the update transaction). */
export async function updateUser(actor, userId, body) {
  const record = await users.update(actor, userId, body);
  if (body?.password) await revokeAllSessions(userId);
  return record;
}

export async function unlockUser(userId) {
  const r = await query("UPDATE users SET failed_logins = 0, locked_until = NULL WHERE id = ?", [userId]);
  if (!r.affectedRows) throw notFound("User");
  return { unlocked: true };
}
