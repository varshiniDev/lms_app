// Applies / rolls back SQL migrations in src/database/migrations (NNN_name.up.sql + NNN_name.down.sql).
//   npm run db:migrate            apply everything not yet applied
//   npm run db:status             list applied / pending
//   npm run db:rollback -- --yes  undo the LAST applied migration (refused in production unless --force)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mysql from "mysql2/promise";
import { env } from "../config/env.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "migrations");

async function connect() {
  const conn = await mysql.createConnection({
    host: env.DB_HOST, port: env.DB_PORT, user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
    multipleStatements: true, charset: "utf8mb4", timezone: "Z",
  });
  await conn.query("SET time_zone = '+00:00'");
  await conn.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    id VARCHAR(255) NOT NULL PRIMARY KEY,
    applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
  return conn;
}

const available = () => fs.readdirSync(DIR).filter((f) => f.endsWith(".up.sql")).map((f) => f.replace(/\.up\.sql$/, "")).sort();
const applied = async (conn) => (await conn.query("SELECT id FROM schema_migrations ORDER BY id"))[0].map((r) => r.id);

export async function migrateUp({ log = console.log } = {}) {
  const conn = await connect();
  try {
    const done = new Set(await applied(conn));
    const pending = available().filter((m) => !done.has(m));
    for (const m of pending) {
      log(`  applying ${m} ...`);
      await conn.query(fs.readFileSync(path.join(DIR, `${m}.up.sql`), "utf8"));
      await conn.query("INSERT INTO schema_migrations (id) VALUES (?)", [m]);
    }
    log(pending.length ? `Applied ${pending.length} migration(s).` : "Database is up to date.");
    return pending;
  } finally {
    await conn.end();
  }
}

export async function migrateDown({ log = console.log } = {}) {
  const conn = await connect();
  try {
    const last = (await applied(conn)).pop();
    if (!last) return log("Nothing to roll back.");
    log(`  rolling back ${last} ...`);
    await conn.query(fs.readFileSync(path.join(DIR, `${last}.down.sql`), "utf8"));
    await conn.query("DELETE FROM schema_migrations WHERE id = ?", [last]);
    log(`Rolled back ${last}.`);
    return last;
  } finally {
    await conn.end();
  }
}

async function status() {
  const conn = await connect();
  try {
    const done = new Set(await applied(conn));
    for (const m of available()) console.log(`  ${done.has(m) ? "[applied]" : "[pending]"} ${m}`);
  } finally {
    await conn.end();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd = "up", ...flags] = process.argv.slice(2);
  console.log(`Database: ${env.DB_NAME} @ ${env.DB_HOST}:${env.DB_PORT}`);
  const run = async () => {
    if (cmd === "up") return migrateUp();
    if (cmd === "status") return status();
    if (cmd === "down") {
      if (!flags.includes("--yes")) throw new Error("Rolling back can delete data. Re-run with: npm run db:rollback -- --yes  (take a backup first)");
      if (env.isProd && !flags.includes("--force")) throw new Error("Refusing to roll back in production without --force.");
      return migrateDown();
    }
    throw new Error(`Unknown command "${cmd}". Use up | down | status.`);
  };
  run().then(() => process.exit(0)).catch((err) => { console.error(`Migration failed: ${err.message}`); process.exit(1); });
}
