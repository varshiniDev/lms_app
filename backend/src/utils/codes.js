// Race-free running numbers (STU-0001, INS-001, CERT-00001, RCPT-00001).
// Uses a row-level atomic UPDATE, so two simultaneous requests can never get the same code.
import { queryOne } from "../config/db.js";

export async function nextCode(conn, name) {
  await conn.query("UPDATE code_sequences SET next_value = LAST_INSERT_ID(next_value) + 1 WHERE name = ?", [name]);
  const row = await queryOne("SELECT LAST_INSERT_ID() AS value, prefix, pad FROM code_sequences WHERE name = ?", [name], conn);
  if (!row) throw new Error(`Unknown code sequence: ${name}`);
  return `${row.prefix}${String(row.value).padStart(row.pad, "0")}`;
}
