// Creates / refreshes the built-in user levels and creates the first administrator (only if none exists).
// Safe to run any number of times:  npm run db:bootstrap
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool, query, queryOne, closePool } from "../config/db.js";
import { SYSTEM_ROLES, STARTER_ROLES } from "../config/permissions.js";
import { hashPassword, passwordRule } from "../utils/passwords.js";

export async function bootstrap({ log = console.log, adminUsername = process.env.ADMIN_USERNAME, adminPassword = process.env.ADMIN_PASSWORD, adminName = process.env.ADMIN_NAME } = {}) {
  for (const r of SYSTEM_ROLES) {
    await query(
      `INSERT INTO roles (name, kind, description, permissions, is_system) VALUES (?, ?, ?, ?, 1)
       ON DUPLICATE KEY UPDATE kind = VALUES(kind), description = VALUES(description), permissions = VALUES(permissions), is_system = 1`,
      [r.name, r.kind, r.description, JSON.stringify(r.permissions)],
    );
  }
  log(`Built-in user levels ready: ${SYSTEM_ROLES.map((r) => r.name).join(", ")}`);
  for (const r of STARTER_ROLES) {
    // INSERT IGNORE: never overwrites a level the administrator has edited
    await query("INSERT IGNORE INTO roles (name, kind, description, permissions, is_system) VALUES (?, 'custom', ?, ?, 0)", [r.name, r.description, JSON.stringify(r.permissions)]);
  }

  const admins = await queryOne("SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE r.kind = 'admin' AND u.is_active = 1");
  if (admins.n > 0) {
    log("An administrator already exists - no login created.");
    return { createdAdmin: false };
  }
  if (!adminUsername || !adminPassword) {
    throw new Error("No administrator exists yet. Set ADMIN_USERNAME and ADMIN_PASSWORD in .env, then run this again.");
  }
  const pw = passwordRule.safeParse(adminPassword);
  if (!pw.success) throw new Error(`ADMIN_PASSWORD is too weak: ${pw.error.issues[0].message}`);
  if (adminPassword.toLowerCase().includes(adminUsername.toLowerCase())) throw new Error("ADMIN_PASSWORD must not contain the username.");

  const role = await queryOne("SELECT id FROM roles WHERE kind = 'admin' AND is_system = 1 LIMIT 1");
  await query("INSERT INTO users (username, full_name, password_hash, role_id, password_changed_at) VALUES (?, ?, ?, ?, UTC_TIMESTAMP())",
    [adminUsername.trim(), (adminName || "Administrator").trim(), await hashPassword(adminPassword), role.id]);
  log(`Administrator "${adminUsername}" created. Remove ADMIN_PASSWORD from .env now that it has been used.`);
  return { createdAdmin: true };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  bootstrap()
    .then(() => closePool())
    .then(() => process.exit(0))
    .catch(async (err) => { console.error(`Setup failed: ${err.message}`); await pool.end().catch(() => {}); process.exit(1); });
}
