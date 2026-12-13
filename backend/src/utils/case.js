// The API speaks camelCase JSON; the database uses snake_case columns.
export const toCamelKey = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
export const toSnakeKey = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

export function camelRow(row) {
  if (!row) return row;
  const out = {};
  for (const [k, v] of Object.entries(row)) out[toCamelKey(k)] = v;
  return out;
}

export const camelRows = (rows) => rows.map(camelRow);

/** { fullName: "x" } -> { columns: ["full_name"], values: ["x"] } (undefined values are skipped). */
export function toColumns(data) {
  const columns = [];
  const values = [];
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    columns.push(toSnakeKey(k));
    values.push(v);
  }
  return { columns, values };
}
