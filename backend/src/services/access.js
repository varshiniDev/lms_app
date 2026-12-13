// Row-level access helpers shared by the class-day, learning and finance modules.
import { queryOne } from "../config/db.js";
import { DENY, portalScope } from "./crud.js";
import { notFound } from "../utils/errors.js";
import { todayLocal } from "../utils/dates.js";
import { extendAllBatches } from "./sessions.service.js";
import { logger } from "../config/logger.js";

/** Scope for any table that has a batch id column: trainers -> their batches, students -> batches they are enrolled in. */
export const batchScope = (col) => portalScope({
  trainer: `${col} IN (SELECT id FROM batches WHERE trainer_id = ?)`,
  student: `${col} IN (SELECT batch_id FROM enrollments WHERE student_id = ?)`,
});

/** Loads a batch the actor may see (and, for trainers, work on); 404 otherwise. */
export async function visibleBatch(actor, batchId, conn) {
  const s = batchScope("b.id")(actor) || { sql: "1 = 1", params: [] };
  if (s === DENY) throw notFound("Batch");
  const b = await queryOne(
    `SELECT b.*, c.name AS course_name, c.code AS course_code, st.name AS trainer_name
       FROM batches b JOIN courses c ON c.id = b.course_id LEFT JOIN staff st ON st.id = b.trainer_id
      WHERE b.id = ? AND (${s.sql})`,
    [batchId, ...s.params], conn,
  );
  if (!b) throw notFound("Batch");
  return b;
}

/** The student's enrollment in a batch (any status), or null. */
export const enrollmentOf = (studentId, batchId, conn) =>
  queryOne("SELECT id, mode, status FROM enrollments WHERE student_id = ? AND batch_id = ?", [studentId, batchId], conn);

/** Is this student actively enrolled in the batch? */
export async function isActiveIn(studentId, batchId, conn) {
  const e = await enrollmentOf(studentId, batchId, conn);
  return e?.status === "Active";
}

// The daily cron job fills the class-day window; this keeps it filled even if cron has not run yet today.
let lastExtended = null;
export async function ensureSessionsExtended() {
  const today = todayLocal();
  if (lastExtended === today) return;
  lastExtended = today;
  try { await extendAllBatches(undefined, today); } catch (err) { lastExtended = null; logger.error({ err }, "Could not extend class days"); }
}

export const GRADE_SCALE = [[90, "A+"], [80, "A"], [70, "B+"], [60, "B"], [50, "C"], [0, "F"]];
export const gradeOf = (marks, max) => {
  const pct = max > 0 ? (100 * marks) / max : 0;
  return GRADE_SCALE.find(([min]) => pct >= min)[1];
};
