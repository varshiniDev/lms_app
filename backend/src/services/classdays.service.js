// Class days: one record per class. Attendance, topics covered, notes/homework and recordings hang off it,
// which gives students their day-by-day record and trainers one place to "close" a class.
import { z } from "zod";
import { query, queryOne, tx } from "../config/db.js";
import { createResource } from "./crud.js";
import { batchScope, visibleBatch, ensureSessionsExtended } from "./access.js";
import { can } from "./actor.service.js";
import { camelRow, camelRows } from "../utils/case.js";
import { badRequest, conflict, forbidden, notFound, validationError } from "../utils/errors.js";
import { todayLocal, nowLocalTime, minutesOf, utcNowSql, addDays } from "../utils/dates.js";
import { id, date, time, optionalTime, optionalText, optionalUrl } from "../validators/common.js";

const STATUS = ["Scheduled", "Completed", "Cancelled"];
export const JOIN_EARLY_MINUTES = 15;

const sessionColumns = (actor) => ({
  sql: `t.*, b.name AS batch_name, b.mode AS batch_mode, b.course_id, c.name AS course_name, st.name AS trainer_name,
    (SELECT COUNT(*) FROM attendance a WHERE a.session_id = t.id) AS attendance_count,
    (SELECT COUNT(*) FROM attendance a WHERE a.session_id = t.id AND a.status IN ('Present','Late')) AS present_count,
    (SELECT COUNT(*) FROM topic_closures tc WHERE tc.session_id = t.id) AS topic_count,
    (SELECT COUNT(*) FROM session_recordings r WHERE r.session_id = t.id AND r.status = 'ready') AS recording_count,
    ${actor?.kind === "student" ? "(SELECT a.status FROM attendance a WHERE a.session_id = t.id AND a.student_id = ?)" : "NULL"} AS my_attendance`,
  params: actor?.kind === "student" ? [actor.studentId] : [],
});

const sessionFields = {
  batchId: id,
  sessionDate: date,
  startTime: time,
  endTime: optionalTime,
  title: optionalText(200),
  meetLink: optionalUrl, // optional override of the batch's Meet link for this one class
};

function mapSession(r, actor) {
  const out = {
    ...r,
    attendanceCount: Number(r.attendanceCount), presentCount: Number(r.presentCount),
    topicCount: Number(r.topicCount), recordingCount: Number(r.recordingCount),
    hasNotes: !!(r.notes || r.homework),
  };
  if (actor?.kind === "student") delete out.meetLink;
  else delete out.myAttendance;
  return out;
}

export const classDays = createResource({
  table: "class_sessions",
  label: "Class",
  from: "class_sessions t JOIN batches b ON b.id = t.batch_id JOIN courses c ON c.id = b.course_id LEFT JOIN staff st ON st.id = b.trainer_id",
  columns: sessionColumns,
  searchable: ["b.name", "c.name", "t.title", "t.notes"],
  sortable: { sessionDate: "t.session_date", slot: "t.session_date ASC, t.start_time", batchName: "b.name", status: "t.status", startTime: "t.start_time" },
  defaultSort: "-sessionDate",
  filters: {
    batchId: { sql: "t.batch_id = ?", schema: id },
    status: { sql: "t.status = ?", schema: z.enum(STATUS) },
    kind: { sql: "t.kind = ?", schema: z.enum(["Regular", "Extra"]) },
    from: { sql: "t.session_date >= ?", schema: date },
    to: { sql: "t.session_date <= ?", schema: date },
    hasNotes: { sql: "(t.notes IS NOT NULL OR t.homework IS NOT NULL)", schema: z.literal("true"), params: () => [] },
    // classes in the past that still have no attendance (the trainer's to-do list)
    pendingAttendance: { sql: "t.status <> 'Cancelled' AND t.session_date <= ? AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.session_id = t.id)", schema: z.literal("true"), params: () => [todayLocal()] },
  },
  scope: batchScope("t.batch_id"),
  createSchema: z.object(sessionFields),
  updateSchema: z.object({
    sessionDate: date.optional(),
    startTime: time.optional(),
    endTime: optionalTime,
    title: optionalText(200),
    meetLink: optionalUrl,
    status: z.enum(STATUS).optional(),
  }),
  async prepareCreate(d, actor, conn) {
    const b = await visibleBatch(actor, d.batchId, conn);
    if (b.status === "Completed") throw badRequest("This batch is completed. Re-open it before adding classes.");
    if (d.endTime && d.endTime <= d.startTime) throw validationError([{ field: "endTime", message: "End time must be after the start time." }]);
    return { ...d, endTime: d.endTime ?? null, kind: "Extra" };
  },
  async prepareUpdate(d, existing) {
    const start = d.startTime ?? existing.startTime;
    const end = d.endTime === undefined ? existing.endTime : d.endTime;
    if (end && end <= start) throw validationError([{ field: "endTime", message: "End time must be after the start time." }]);
    if (d.status === "Completed" && (d.sessionDate ?? existing.sessionDate) > todayLocal()) throw badRequest("A class in the future cannot be marked completed.");
    // A regular class moved to another slot becomes a one-off, so timetable re-planning leaves it alone.
    if ((d.sessionDate && d.sessionDate !== existing.sessionDate) || (d.startTime && d.startTime !== existing.startTime)) return { ...d, kind: "Extra" };
    return d;
  },
  async beforeDelete(existing, _actor, conn) {
    const used = await queryOne(
      `SELECT (SELECT COUNT(*) FROM attendance WHERE session_id = ?) + (SELECT COUNT(*) FROM topic_closures WHERE session_id = ?)
            + (SELECT COUNT(*) FROM session_recordings WHERE session_id = ?) AS n`,
      [existing.id, existing.id, existing.id], conn,
    );
    if (Number(used.n) > 0 || existing.notes || existing.homework) {
      throw conflict("This class already has attendance, topics, notes or a recording. Mark it Cancelled instead of deleting it.");
    }
  },
  map: mapSession,
});

/** Load a class the actor can see, with its batch. */
async function visibleSession(actor, sessionId, conn) {
  const s = await classDays.fetchRow(sessionId, actor, conn);
  if (!s) throw notFound("Class");
  return camelRow(s);
}

/** Full class-day record: roster with attendance, topics covered, notes, homework, recordings. */
export async function getClassDay(actor, sessionId) {
  const session = mapSession(await visibleSession(actor, sessionId), actor);
  const isStudent = actor.kind === "student";

  const closures = camelRows(await query(
    `SELECT tc.topic_id, tc.remarks, st.title, st.parent_id, p.title AS parent_title
       FROM topic_closures tc JOIN syllabus_topics st ON st.id = tc.topic_id LEFT JOIN syllabus_topics p ON p.id = st.parent_id
      WHERE tc.session_id = ? ORDER BY p.position, st.position`, [sessionId]));

  const recordings = camelRows(await query(
    `SELECT id, title, provider, status, duration_seconds, recorded_at, created_at FROM session_recordings
      WHERE session_id = ? ${isStudent ? "AND status = 'ready'" : ""} ORDER BY id`, [sessionId]));

  let roster = [];
  let myAttendance = null;
  if (isStudent) {
    const a = await queryOne("SELECT status, minutes_attended FROM attendance WHERE session_id = ? AND student_id = ?", [sessionId, actor.studentId]);
    myAttendance = a ? camelRow(a) : null;
  } else if (can(actor, "attendance", "view")) {
    // Everyone actively enrolled (also late enrollments, so the office can back-fill), plus anyone already marked
    roster = camelRows(await query(
      `SELECT s.id AS student_id, s.name, s.student_code, e.mode AS enrollment_mode, e.status AS enrollment_status,
              a.status, a.source, a.minutes_attended
         FROM students s
         LEFT JOIN enrollments e ON e.student_id = s.id AND e.batch_id = ?
         LEFT JOIN attendance a ON a.student_id = s.id AND a.session_id = ?
        WHERE e.status = 'Active' OR a.id IS NOT NULL
        ORDER BY s.name`,
      [session.batchId, sessionId]));
  }
  const markedBy = session.attendanceMarkedBy
    ? (await queryOne("SELECT full_name FROM users WHERE id = ?", [session.attendanceMarkedBy]))?.full_name ?? null : null;
  return { ...session, attendanceMarkedByName: markedBy, roster, myAttendance, closures, recordings };
}

/** Find (or create, for an unscheduled date) the class of a batch on a date. */
export async function classDayOn(actor, batchId, sessionDate) {
  const b = await visibleBatch(actor, batchId);
  const rows = await query("SELECT id FROM class_sessions WHERE batch_id = ? AND session_date = ? ORDER BY start_time", [b.id, sessionDate]);
  return { batchId: b.id, sessionDate, sessionIds: rows.map((r) => r.id) };
}

const attendanceBody = z.object({
  records: z.array(z.object({
    studentId: id,
    status: z.enum(["Present", "Late", "Absent"]).nullable(), // null removes the mark
    minutesAttended: z.coerce.number().int().min(0).max(1440).nullable().optional(),
  })).max(500),
});

/** Save attendance for a class (only the students sent are changed). Marks the class Completed. */
export async function saveAttendance(actor, sessionId, body) {
  const { records } = attendanceBody.parse(body ?? {});
  return tx(async (conn) => {
    const s = await visibleSession(actor, sessionId, conn);
    if (s.status === "Cancelled") throw badRequest("This class was cancelled. Change its status before marking attendance.");
    if (s.sessionDate > todayLocal()) throw badRequest("Attendance can only be marked on or after the day of the class.");
    const ids = [...new Set(records.map((r) => r.studentId))];
    if (ids.length !== records.length) throw badRequest("Each student can appear only once.");
    if (ids.length) {
      const allowed = await query(
        `SELECT s.id FROM students s LEFT JOIN enrollments e ON e.student_id = s.id AND e.batch_id = ?
          LEFT JOIN attendance a ON a.student_id = s.id AND a.session_id = ?
          WHERE s.id IN (?) AND (e.status = 'Active' OR a.id IS NOT NULL)`, [s.batchId, sessionId, ids], conn);
      const ok = new Set(allowed.map((r) => r.id));
      const bad = ids.filter((x) => !ok.has(x));
      if (bad.length) throw validationError(bad.map((x) => ({ field: `studentId`, message: `Student #${x} is not enrolled in this batch.` })));
    }
    const toDelete = records.filter((r) => r.status === null).map((r) => r.studentId);
    const toSave = records.filter((r) => r.status !== null);
    if (toDelete.length) await query("DELETE FROM attendance WHERE session_id = ? AND student_id IN (?)", [sessionId, toDelete], conn);
    if (toSave.length) {
      await query(
        `INSERT INTO attendance (session_id, student_id, status, source, minutes_attended) VALUES ?
         ON DUPLICATE KEY UPDATE status = VALUES(status), source = 'Manual', minutes_attended = VALUES(minutes_attended)`,
        [toSave.map((r) => [sessionId, r.studentId, r.status, "Manual", r.minutesAttended ?? null])], conn);
    }
    const left = await queryOne("SELECT COUNT(*) AS n FROM attendance WHERE session_id = ?", [sessionId], conn);
    await query(
      `UPDATE class_sessions SET attendance_marked_by = ?, attendance_marked_at = ?, status = ? WHERE id = ?`,
      [actor.id, utcNowSql(), Number(left.n) > 0 ? "Completed" : s.status, sessionId], conn);
    return { saved: toSave.length, removed: toDelete.length };
  }).then(() => getClassDay(actor, sessionId));
}

const notesBody = z.object({ notes: optionalText(20000), homework: optionalText(5000), title: optionalText(200) });

export async function saveNotes(actor, sessionId, body) {
  const d = notesBody.parse(body ?? {});
  await tx(async (conn) => {
    const s = await visibleSession(actor, sessionId, conn);
    await query(
      `UPDATE class_sessions SET notes = ?, homework = ?, title = ?, notes_updated_by = ?, notes_updated_at = ? WHERE id = ?`,
      [d.notes === undefined ? s.notes : d.notes, d.homework === undefined ? s.homework : d.homework, d.title === undefined ? s.title : d.title, actor.id, utcNowSql(), sessionId], conn);
  });
  return getClassDay(actor, sessionId);
}

const topicsBody = z.object({
  topics: z.array(z.object({ topicId: id, remarks: optionalText(200) })).max(300),
});

/** Set the syllabus topics covered in this class. A topic can be closed only once per batch. */
export async function saveTopics(actor, sessionId, body) {
  const { topics } = topicsBody.parse(body ?? {});
  await tx(async (conn) => {
    const s = await visibleSession(actor, sessionId, conn);
    const ids = [...new Set(topics.map((t) => t.topicId))];
    if (ids.length) {
      const valid = await query("SELECT id FROM syllabus_topics WHERE course_id = ? AND id IN (?)", [s.courseId, ids], conn);
      if (valid.length !== ids.length) throw badRequest("Some topics do not belong to this batch's course.");
      const elsewhere = await query(
        `SELECT tc.topic_id, st.title, cs.session_date FROM topic_closures tc JOIN syllabus_topics st ON st.id = tc.topic_id
           JOIN class_sessions cs ON cs.id = tc.session_id
          WHERE tc.batch_id = ? AND tc.topic_id IN (?) AND tc.session_id <> ?`, [s.batchId, ids, sessionId], conn);
      if (elsewhere.length) {
        throw conflict("Some topics were already covered in another class.", elsewhere.map((e) => ({ field: "topicId", message: `"${e.title}" was covered on ${e.session_date}.` })));
      }
    }
    const current = (await query("SELECT topic_id FROM topic_closures WHERE session_id = ?", [sessionId], conn)).map((r) => r.topic_id);
    const removing = current.filter((x) => !ids.includes(x));
    if (removing.length && !can(actor, "syllabus", "delete")) throw forbidden("You cannot re-open topics that were already closed.");
    if (removing.length) await query("DELETE FROM topic_closures WHERE session_id = ? AND topic_id IN (?)", [sessionId, removing], conn);
    if (topics.length) {
      await query(
        `INSERT INTO topic_closures (batch_id, topic_id, session_id, remarks, closed_by) VALUES ?
         ON DUPLICATE KEY UPDATE remarks = VALUES(remarks)`,
        [topics.map((t) => [s.batchId, t.topicId, sessionId, t.remarks ?? null, actor.id])], conn);
    }
  });
  return getClassDay(actor, sessionId);
}

/** Syllabus tree of a batch's course with what has been covered so far (and when). */
export async function batchProgress(actor, batchId) {
  const b = await visibleBatch(actor, batchId);
  const topics = camelRows(await query(
    `SELECT t.id, t.parent_id, t.position, t.title, t.planned_minutes, tc.session_id AS closed_session_id, cs.session_date AS closed_on
       FROM syllabus_topics t
       LEFT JOIN topic_closures tc ON tc.topic_id = t.id AND tc.batch_id = ?
       LEFT JOIN class_sessions cs ON cs.id = tc.session_id
      WHERE t.course_id = ? ORDER BY t.parent_id IS NOT NULL, t.parent_id, t.position, t.id`, [b.id, b.course_id]));
  const parents = new Set(topics.map((t) => t.parentId).filter(Boolean));
  const leaves = topics.filter((t) => !parents.has(t.id) && t.parentId);
  const closedLeaves = leaves.filter((t) => t.closedSessionId).length;
  return {
    batch: { id: b.id, name: b.name, courseId: b.course_id, courseName: b.course_name },
    totalTopics: leaves.length,
    closedTopics: closedLeaves,
    percent: leaves.length ? Math.round((100 * closedLeaves) / leaves.length) : 0,
    topics,
  };
}

/** Today's classes for the signed-in user, with the Meet join window. */
export async function todaysClasses(actor, { date: day } = {}) {
  await ensureSessionsExtended();
  const today = todayLocal();
  const on = day ? date.parse(day) : today;
  const { rows } = await classDays.list(actor, { from: on, to: on, sort: "slot", order: "asc", pageSize: 100 });
  const now = nowLocalTime();
  const out = [];
  for (const r of rows) {
    if (r.status === "Cancelled") { out.push({ ...r, joinState: "cancelled", canJoin: false }); continue; }
    const start = minutesOf(r.startTime);
    const end = r.endTime ? minutesOf(r.endTime) : start + 60;
    const nowMin = minutesOf(now);
    const isToday = on === today;
    const joinState = !isToday ? (on < today ? "ended" : "upcoming")
      : nowMin < start - JOIN_EARLY_MINUTES ? "upcoming" : nowMin <= end ? "live" : "ended";
    const item = { ...r, joinState, canJoin: joinState === "live" };
    if (actor.kind === "student") {
      // Students get the link only inside the join window, and only if they attend online.
      const e = await queryOne("SELECT mode FROM enrollments WHERE student_id = ? AND batch_id = ? AND status = 'Active'", [actor.studentId, r.batchId]);
      const online = r.batchMode === "Online" || e?.mode === "Online";
      item.attendsOnline = online;
      item.canJoin = joinState === "live" && online && !!e;
      if (item.canJoin) {
        const link = await queryOne("SELECT COALESCE(cs.meet_link, b.meet_link) AS link FROM class_sessions cs JOIN batches b ON b.id = cs.batch_id WHERE cs.id = ?", [r.id]);
        item.meetLink = link.link;
      }
    } else {
      const link = await queryOne("SELECT COALESCE(cs.meet_link, b.meet_link) AS link FROM class_sessions cs JOIN batches b ON b.id = cs.batch_id WHERE cs.id = ?", [r.id]);
      item.meetLink = link.link;
    }
    out.push(item);
  }
  return { date: on, now, classes: out };
}

/** Upcoming classes (next N days) for calendars and the student dashboard. */
export async function upcomingClasses(actor, days = 7) {
  await ensureSessionsExtended();
  const today = todayLocal();
  const { rows } = await classDays.list(actor, { from: today, to: addDays(today, days), sort: "slot", order: "asc", pageSize: 100 });
  return rows.filter((r) => r.status !== "Cancelled");
}

