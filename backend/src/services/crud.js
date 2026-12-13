// Generic, config-driven data access used by every list/CRUD module.
// - every value is a "?" placeholder; column names come only from the config and from Zod schema keys
// - scope(actor) limits rows for trainer/student logins (they only ever see their own data)
// - list() supports page/pageSize/search/sort/order/filters and an "all" export mode (max 5,000 rows)
import { query, queryOne, tx } from "../config/db.js";
import { camelRow, toColumns, toSnakeKey } from "../utils/case.js";
import { badRequest, notFound } from "../utils/errors.js";
import { listQuery } from "../validators/common.js";

const EXPORT_LIMIT = 5000;
const escapeLike = (s) => s.replace(/[\\%_]/g, (c) => `\\${c}`);
export const DENY = { sql: "1 = 0", params: [] };

/** Standard trainer/student scope builder: pass SQL using "?" for the linked staff/student id. */
export function portalScope({ trainer, student }) {
  return (actor) => {
    if (actor.kind === "trainer") return actor.staffId && trainer ? { sql: trainer, params: Array(trainer.split("?").length - 1).fill(actor.staffId) } : DENY;
    if (actor.kind === "student") return actor.studentId && student ? { sql: student, params: Array(student.split("?").length - 1).fill(actor.studentId) } : DENY;
    return null; // admin and custom levels: all rows (their screen permissions still apply)
  };
}

export function createResource(cfg) {
  const table = cfg.table;
  const from = cfg.from || `${table} t`;
  // columns may be a string, or (actor) => ({ sql, params }) for per-user values such as "my submission"
  const cols = (actor) => (typeof cfg.columns === "function" ? cfg.columns(actor) : { sql: cfg.columns || "t.*", params: [] });
  const map = (row, actor) => (cfg.map ? cfg.map(camelRow(row), actor) : camelRow(row));
  const label = cfg.label || "Record";

  function scoped(actor) {
    const s = actor && cfg.scope ? cfg.scope(actor) : null;
    return s ? { where: [`(${s.sql})`], params: [...s.params] } : { where: [], params: [] };
  }

  async function fetchRow(id, actor, conn) {
    const { where, params } = actor ? scoped(actor) : { where: [], params: [] };
    where.unshift("t.id = ?");
    params.unshift(id);
    const c = cols(actor);
    return queryOne(`SELECT ${c.sql} FROM ${from} WHERE ${where.join(" AND ")}`, [...c.params, ...params], conn);
  }

  async function list(actor, rawQuery = {}) {
    const q = listQuery.parse(rawQuery);
    const { where, params } = scoped(actor);
    if (q.search && cfg.searchable?.length) {
      where.push(`(${cfg.searchable.map((c) => `${c} LIKE ?`).join(" OR ")})`);
      params.push(...cfg.searchable.map(() => `%${escapeLike(q.search)}%`));
    }
    for (const [key, f] of Object.entries(cfg.filters || {})) {
      const raw = rawQuery[key];
      if (raw === undefined || raw === "") continue;
      const value = f.schema ? f.schema.parse(raw) : raw;
      where.push(`(${f.sql})`);
      params.push(...(f.params ? f.params(value) : [value]));
    }
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const [defKey, defDir] = (cfg.defaultSort || "-id").startsWith("-") ? [cfg.defaultSort.slice(1), "DESC"] : [cfg.defaultSort, "ASC"];
    const sortKey = q.sort && cfg.sortable?.[q.sort] ? q.sort : defKey;
    const sortExpr = cfg.sortable?.[sortKey] || `t.${toSnakeKey(sortKey)}`;
    const dir = q.order ? q.order.toUpperCase() : q.sort ? "ASC" : defDir;
    const pageSize = q.all ? EXPORT_LIMIT : q.pageSize;
    const offset = q.all ? 0 : (q.page - 1) * q.pageSize;

    const [{ total }] = await query(`SELECT COUNT(*) AS total FROM ${from} ${whereSql}`, params);
    const c = cols(actor);
    const rows = await query(`SELECT ${c.sql} FROM ${from} ${whereSql} ORDER BY ${sortExpr} ${dir}, t.id ${dir} LIMIT ? OFFSET ?`, [...c.params, ...params, pageSize, offset]);
    return {
      rows: rows.map((r) => map(r, actor)),
      meta: { page: q.all ? 1 : q.page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)), truncated: q.all ? total > EXPORT_LIMIT : undefined },
    };
  }

  async function get(actor, id, conn) {
    const row = await fetchRow(id, actor, conn);
    if (!row) throw notFound(label);
    return map(row, actor);
  }

  async function create(actor, body, extra) {
    const data = cfg.createSchema.parse(body ?? {});
    return tx(async (conn) => {
      const d = (await cfg.prepareCreate?.(data, actor, conn, extra)) ?? data;
      await cfg.checkWrite?.(actor, d, null, conn);
      const { columns: cols, values } = toColumns(d);
      const r = await query(`INSERT INTO ${table} (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES (?)`, [values], conn);
      const record = map(await fetchRow(r.insertId, null, conn), actor);
      await cfg.afterWrite?.(record, actor, conn, { isNew: true });
      return record;
    });
  }

  async function update(actor, id, body, extra) {
    const data = cfg.updateSchema.parse(body ?? {});
    if (!extra && !Object.values(data).some((v) => v !== undefined)) throw badRequest("Nothing to update.");
    return tx(async (conn) => {
      const existingRow = await fetchRow(id, actor, conn);
      if (!existingRow) throw notFound(label);
      const existing = camelRow(existingRow);
      const d = (await cfg.prepareUpdate?.(data, existing, actor, conn, extra)) ?? data;
      await cfg.checkWrite?.(actor, { ...existing, ...d }, existing, conn);
      const { columns: cols, values } = toColumns(d);
      if (cols.length) await query(`UPDATE ${table} SET ${cols.map((c) => `\`${c}\` = ?`).join(", ")} WHERE id = ?`, [...values, id], conn);
      const record = map(await fetchRow(id, null, conn), actor);
      await cfg.afterWrite?.(record, actor, conn, { isNew: false, before: existing });
      return record;
    });
  }

  async function remove(actor, id) {
    return tx(async (conn) => {
      const row = await fetchRow(id, actor, conn);
      if (!row) throw notFound(label);
      const existing = camelRow(row);
      await cfg.checkWrite?.(actor, existing, existing, conn);
      await cfg.beforeDelete?.(existing, actor, conn);
      await query(`DELETE FROM ${table} WHERE id = ?`, [id], conn);
      await cfg.afterDelete?.(existing, actor, conn);
      return { id, deleted: true };
    });
  }

  return { list, get, create, update, remove, fetchRow, scoped, cfg };
}
