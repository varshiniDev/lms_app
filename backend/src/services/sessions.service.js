// Class days. Regular classes are generated from each batch's timetable (class days + time) for a rolling
// window; extra / rescheduled classes are added by hand. A class day that already has attendance, notes,
// closed topics or a recording is never removed automatically.
import { query, queryOne } from "../config/db.js";
import { todayLocal, addDays, weekdayOf, dateRange } from "../utils/dates.js";

export const HORIZON_DAYS = 30;

const UNTOUCHED = `cs.kind = 'Regular' AND cs.status = 'Scheduled' AND cs.notes IS NULL AND cs.homework IS NULL
  AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.session_id = cs.id)
  AND NOT EXISTS (SELECT 1 FROM topic_closures tc WHERE tc.session_id = cs.id)
  AND NOT EXISTS (SELECT 1 FROM session_recordings r WHERE r.session_id = cs.id)`;

/** Re-plan future regular classes of one batch after its timetable, dates or status changed. */
export async function syncBatchSessions(batchId, conn, today = todayLocal()) {
  const b = await queryOne("SELECT id, class_days, start_time, end_time, start_date, end_date, status FROM batches WHERE id = ?", [batchId], conn);
  if (!b) return { created: 0, removed: 0 };
  const removed = await query(`DELETE cs FROM class_sessions cs WHERE cs.batch_id = ? AND cs.session_date >= ? AND ${UNTOUCHED}`, [batchId, today], conn);
  const days = (b.class_days || "").split(",").filter(Boolean);
  if (b.status === "Completed" || !days.length || !b.start_time) return { created: 0, removed: removed.affectedRows };

  const from = b.start_date > today ? b.start_date : today;
  const horizon = addDays(today, HORIZON_DAYS);
  const to = b.end_date && b.end_date < horizon ? b.end_date : horizon;
  const dates = from <= to ? dateRange(from, to).filter((d) => days.includes(weekdayOf(d))) : [];
  if (!dates.length) return { created: 0, removed: removed.affectedRows };
  const r = await query(
    `INSERT INTO class_sessions (batch_id, session_date, start_time, end_time, kind) VALUES ?
     ON DUPLICATE KEY UPDATE id = id`,
    [dates.map((d) => [b.id, d, b.start_time, b.end_time, "Regular"])],
    conn,
  );
  // affectedRows counts 1 per inserted row (0 for duplicates left alone)
  return { created: r.affectedRows, removed: removed.affectedRows };
}

/** Keep the rolling window filled for every running batch (called daily by cron, and lazily by the app). */
export async function extendAllBatches(conn, today = todayLocal()) {
  const batches = await query("SELECT id FROM batches WHERE status IN ('Upcoming','Active')", [], conn);
  let created = 0;
  for (const b of batches) created += (await syncBatchSessions(b.id, conn, today)).created;
  return { batches: batches.length, created };
}
