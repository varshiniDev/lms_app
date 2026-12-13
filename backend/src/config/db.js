// MySQL / MariaDB connection pool. Every query in the app goes through query()/tx() with "?" placeholders.
import mysql from "mysql2/promise";
import { env } from "./env.js";

// DATETIME columns are UTC -> ISO strings ("2026-12-13T04:30:00Z"); DATE stays "YYYY-MM-DD";
// TIME becomes "HH:MM"; TINYINT(1) becomes true/false.
function typeCast(field, next) {
  if (field.type === "TINY" && field.length === 1) {
    const v = field.string();
    return v === null ? null : v === "1";
  }
  if (field.type === "DATETIME" || field.type === "TIMESTAMP") {
    const v = field.string();
    return v ? `${v.slice(0, 19).replace(" ", "T")}Z` : null;
  }
  if (field.type === "TIME") {
    const v = field.string();
    return v ? v.slice(0, 5) : null;
  }
  if (field.type === "DATE") return field.string();
  return next();
}

export const pool = mysql.createPool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  connectionLimit: env.DB_CONNECTION_LIMIT,
  waitForConnections: true,
  queueLimit: 0,
  charset: "utf8mb4",
  timezone: "Z",
  supportBigNumbers: true,
  decimalNumbers: true,
  enableKeepAlive: true,
  typeCast,
});

// Every connection works in UTC, whatever the server's own time zone is.
pool.on("connection", (conn) => {
  conn.query("SET time_zone = '+00:00'");
});

/** Run one parameterized statement. `conn` lets services join an open transaction. */
export async function query(sql, params = [], conn = pool) {
  const [rows] = await conn.query(sql, params);
  return rows;
}

export async function queryOne(sql, params = [], conn = pool) {
  const rows = await query(sql, params, conn);
  return rows[0] ?? null;
}

/** Run fn(conn) inside a transaction; commits on success, rolls back on any error. */
export async function tx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  } finally {
    conn.release();
  }
}

export async function closePool() {
  await pool.end();
}
