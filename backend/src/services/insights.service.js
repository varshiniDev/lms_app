// Dashboards (one per kind of login) and student monitoring. Every number comes from the database.
import { query, queryOne } from "../config/db.js";
import { can } from "./actor.service.js";
import { batchScope, visibleBatch } from "./access.js";
import { todaysClasses, upcomingClasses } from "./classdays.service.js";
import { camelRows, camelRow } from "../utils/case.js";
import { todayLocal, addDays, nowLocalTime } from "../utils/dates.js";
import { badRequest } from "../utils/errors.js";
import { announcements } from "./announcements.service.js";
import { recordings } from "./recordings.service.js";
import { assignments } from "./learning.service.js";

const n = (v) => (v == null ? 0 : Number(v));
const pct = (a, b) => (b > 0 ? Math.round((100 * a) / b) : null);

// Leaf topics of a course (topics with no sub-topics; modules excluded) and how many a batch has closed.
const LEAF = `t.parent_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM syllabus_topics ch WHERE ch.parent_id = t.id)`;
const BATCH_STATS = `
  (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id = b.id AND e.status = 'Active') AS enrolled,
  (SELECT COUNT(*) FROM syllabus_topics t WHERE t.course_id = b.course_id AND ${LEAF}) AS topics_total,
  (SELECT COUNT(*) FROM syllabus_topics t JOIN topic_closures tc ON tc.topic_id = t.id AND tc.batch_id = b.id WHERE t.course_id = b.course_id AND ${LEAF}) AS topics_closed,
  (SELECT COUNT(*) FROM class_sessions cs WHERE cs.batch_id = b.id AND cs.status = 'Completed') AS classes_held,
  (SELECT COUNT(*) FROM attendance a JOIN class_sessions cs ON cs.id = a.session_id WHERE cs.batch_id = b.id) AS marks_total,
  (SELECT COUNT(*) FROM attendance a JOIN class_sessions cs ON cs.id = a.session_id WHERE cs.batch_id = b.id AND a.status IN ('Present','Late')) AS marks_present`;

const batchCard = (r) => ({
  id: r.id, name: r.name, status: r.status, mode: r.mode, courseId: r.course_id, courseName: r.course_name, trainerName: r.trainer_name,
  startDate: r.start_date, endDate: r.end_date, capacity: r.capacity, classDays: (r.class_days || "").split(",").filter(Boolean),
  startTime: r.start_time, endTime: r.end_time,
  enrolled: n(r.enrolled), classesHeld: n(r.classes_held),
  attendancePct: pct(n(r.marks_present), n(r.marks_total)),
  syllabusPct: pct(n(r.topics_closed), n(r.topics_total)) ?? 0, topicsClosed: n(r.topics_closed), topicsTotal: n(r.topics_total),
});

async function batchCards(actor, where = "b.status IN ('Upcoming','Active')") {
  const s = batchScope("b.id")(actor);
  const rows = await query(
    `SELECT b.*, c.name AS course_name, st.name AS trainer_name, ${BATCH_STATS}
       FROM batches b JOIN courses c ON c.id = b.course_id LEFT JOIN staff st ON st.id = b.trainer_id
      WHERE ${where}${s ? ` AND (${s.sql})` : ""} ORDER BY b.status = 'Active' DESC, b.start_date`, s ? s.params : []);
  return rows.map(batchCard);
}

/** Last `months` calendar months as "YYYY-MM", oldest first. */
function lastMonths(months) {
  const [y, m] = todayLocal().split("-").map(Number);
  return Array.from({ length: months }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (months - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}
const series = (months, rows, key = "v") => {
  const map = new Map(rows.map((r) => [r.ym, n(r[key])]));
  return months.map((ym) => ({ month: ym, value: map.get(ym) ?? 0 }));
};

// ---------------------------------------------------------------- Admin / office dashboard
async function adminDashboard(actor) {
  const today = todayLocal();
  const monthStart = `${today.slice(0, 7)}-01`;
  const months = lastMonths(6);
  const since = `${months[0]}-01`;

  const counts = camelRow(await queryOne(
    `SELECT (SELECT COUNT(*) FROM students WHERE status = 'Active') AS active_students,
            (SELECT COUNT(*) FROM students) AS total_students,
            (SELECT COUNT(*) FROM students WHERE joined_on >= ?) AS new_students_this_month,
            (SELECT COUNT(*) FROM courses WHERE status = 'Active') AS active_courses,
            (SELECT COUNT(*) FROM staff WHERE status = 'Active' AND is_trainer = 1) AS trainers,
            (SELECT COUNT(*) FROM batches WHERE status = 'Active') AS active_batches,
            (SELECT COUNT(*) FROM batches WHERE status = 'Upcoming') AS upcoming_batches,
            (SELECT COUNT(*) FROM enrollments WHERE status = 'Active') AS active_enrollments,
            (SELECT COUNT(*) FROM certificates) AS certificates_issued`, [monthStart]));
  Object.keys(counts).forEach((k) => { counts[k] = n(counts[k]); });

  const out = { kind: "admin", generatedAt: new Date().toISOString(), counts };

  if (can(actor, "fees", "view")) {
    const f = await queryOne(
      `SELECT (SELECT COALESCE(SUM(amount),0) FROM payments WHERE paid_on >= ?) AS this_month,
              (SELECT COALESCE(SUM(amount),0) FROM payments) AS all_time,
              (SELECT COALESCE(SUM(total_amount - paid_amount),0) FROM fees WHERE status <> 'Paid') AS outstanding,
              (SELECT COUNT(*) FROM fees WHERE status <> 'Paid') AS pending_count,
              (SELECT COUNT(*) FROM fees WHERE status <> 'Paid' AND due_date < ?) AS overdue_count,
              (SELECT COALESCE(SUM(total_amount - paid_amount),0) FROM fees WHERE status <> 'Paid' AND due_date < ?) AS overdue_amount`,
      [monthStart, today, today]);
    out.fees = { collectedThisMonth: n(f.this_month), collectedAllTime: n(f.all_time), outstanding: n(f.outstanding), pendingCount: n(f.pending_count), overdueCount: n(f.overdue_count), overdueAmount: n(f.overdue_amount) };
    out.collectionsByMonth = series(months, await query("SELECT DATE_FORMAT(paid_on, '%Y-%m') AS ym, SUM(amount) AS v FROM payments WHERE paid_on >= ? GROUP BY ym", [since]));
    out.collectionsByMode = camelRows(await query("SELECT mode, SUM(amount) AS amount, COUNT(*) AS count FROM payments WHERE paid_on >= ? GROUP BY mode ORDER BY amount DESC", [monthStart]))
      .map((r) => ({ ...r, amount: n(r.amount), count: n(r.count) }));
    out.recentPayments = camelRows(await query(
      `SELECT p.id, p.receipt_no, p.amount, p.mode, p.paid_on, s.name AS student_name, c.name AS course_name
         FROM payments p JOIN fees f ON f.id = p.fee_id JOIN students s ON s.id = f.student_id JOIN courses c ON c.id = f.course_id
        ORDER BY p.paid_on DESC, p.id DESC LIMIT 6`)).map((r) => ({ ...r, amount: n(r.amount) }));
    out.overdueFees = camelRows(await query(
      `SELECT f.id, f.due_date, (f.total_amount - f.paid_amount) AS balance, s.id AS student_id, s.name AS student_name, s.phone, c.name AS course_name
         FROM fees f JOIN students s ON s.id = f.student_id JOIN courses c ON c.id = f.course_id
        WHERE f.status <> 'Paid' AND f.due_date < ? ORDER BY f.due_date LIMIT 6`, [today])).map((r) => ({ ...r, balance: n(r.balance) }));
  }

  out.enrollmentsByMonth = series(months, await query("SELECT DATE_FORMAT(enrolled_on, '%Y-%m') AS ym, COUNT(*) AS v FROM enrollments WHERE enrolled_on >= ? GROUP BY ym", [since]));
  out.studentsByMonth = series(months, await query("SELECT DATE_FORMAT(joined_on, '%Y-%m') AS ym, COUNT(*) AS v FROM students WHERE joined_on >= ? GROUP BY ym", [since]));
  out.batches = await batchCards(actor);
  out.coursePerformance = camelRows(await query(
    `SELECT c.id, c.name, c.code,
            (SELECT COUNT(*) FROM batches b WHERE b.course_id = c.id AND b.status <> 'Completed') AS running_batches,
            (SELECT COUNT(*) FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE b.course_id = c.id AND e.status = 'Active') AS students,
            (SELECT ROUND(100 * SUM(a.status IN ('Present','Late')) / COUNT(*)) FROM attendance a JOIN class_sessions cs ON cs.id = a.session_id JOIN batches b ON b.id = cs.batch_id WHERE b.course_id = c.id) AS attendance_pct,
            (SELECT ROUND(AVG(100 * r.marks / x.max_marks)) FROM assessment_results r JOIN assessments x ON x.id = r.assessment_id JOIN batches b ON b.id = x.batch_id WHERE b.course_id = c.id) AS avg_score_pct,
            (SELECT COUNT(*) FROM certificates ct WHERE ct.course_id = c.id) AS certificates
       FROM courses c WHERE c.status = 'Active' ORDER BY students DESC, c.name LIMIT 10`))
    .map((r) => ({ ...r, runningBatches: n(r.runningBatches), students: n(r.students), certificates: n(r.certificates), attendancePct: r.attendancePct == null ? null : n(r.attendancePct), avgScorePct: r.avgScorePct == null ? null : n(r.avgScorePct) }));
  out.recentStudents = camelRows(await query(
    `SELECT s.id, s.student_code, s.name, s.city, s.joined_on, s.status,
            (SELECT GROUP_CONCAT(b.name SEPARATOR ', ') FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE e.student_id = s.id AND e.status = 'Active') AS batch_names
       FROM students s ORDER BY s.created_at DESC, s.id DESC LIMIT 6`));
  out.today = await todaysClasses(actor);
  out.pendingAttendance = n((await queryOne(
    `SELECT COUNT(*) AS c FROM class_sessions cs WHERE cs.status <> 'Cancelled' AND cs.session_date BETWEEN ? AND ?
        AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.session_id = cs.id)
        AND (cs.session_date < ? OR cs.end_time < ?)`,
    [addDays(today, -14), today, today, nowLocalTime()]))?.c);
  out.activity = await recentActivity(actor);
  out.announcements = (await announcements.list(actor, { live: "true", pageSize: 5 })).rows;
  return out;
}

/** A merged feed of the latest real events (new students, enrollments, payments, certificates, classes closed). */
async function recentActivity(actor, limit = 12) {
  const parts = [
    "SELECT 'student' AS type, s.id AS ref_id, s.created_at AS happened_at, CONCAT(s.name, ' joined (', s.student_code, ')') AS text FROM students s",
    "SELECT 'enrollment', e.id, e.created_at, CONCAT(s.name, ' enrolled in ', b.name) FROM enrollments e JOIN students s ON s.id = e.student_id JOIN batches b ON b.id = e.batch_id",
    "SELECT 'certificate', ct.id, ct.created_at, CONCAT('Certificate ', ct.certificate_no, ' issued to ', s.name) FROM certificates ct JOIN students s ON s.id = ct.student_id",
    "SELECT 'class', cs.id, cs.attendance_marked_at, CONCAT('Attendance marked for ', b.name, ' (', DATE_FORMAT(cs.session_date, '%d %b'), ')') FROM class_sessions cs JOIN batches b ON b.id = cs.batch_id WHERE cs.attendance_marked_at IS NOT NULL",
    "SELECT 'recording', r.id, r.created_at, CONCAT('Recording added for ', b.name) FROM session_recordings r JOIN batches b ON b.id = r.batch_id",
  ];
  if (can(actor, "fees", "view")) {
    parts.push("SELECT 'payment', p.id, p.created_at, CONCAT('Payment ', p.receipt_no, ' from ', s.name, ' (', FORMAT(p.amount, 0), ')') FROM payments p JOIN fees f ON f.id = p.fee_id JOIN students s ON s.id = f.student_id");
  }
  const rows = await query(`SELECT * FROM (${parts.map((p) => `(${p} ORDER BY 3 DESC LIMIT ${limit})`).join(" UNION ALL ")}) x ORDER BY happened_at DESC LIMIT ${limit}`);
  return camelRows(rows);
}

// ---------------------------------------------------------------- Trainer dashboard
async function trainerDashboard(actor) {
  const today = todayLocal();
  const batches = await batchCards(actor);
  const ids = batches.map((b) => b.id);
  const out = {
    kind: "trainer", generatedAt: new Date().toISOString(), batches,
    counts: {
      activeBatches: batches.filter((b) => b.status === "Active").length,
      upcomingBatches: batches.filter((b) => b.status === "Upcoming").length,
      students: n((await queryOne(
        "SELECT COUNT(DISTINCT e.student_id) AS c FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE b.trainer_id = ? AND e.status = 'Active'", [actor.staffId]))?.c),
      toGrade: 0, pendingAttendance: 0, classesThisWeek: 0,
    },
  };
  out.today = await todaysClasses(actor);
  if (ids.length) {
    out.counts.toGrade = n((await queryOne(
      "SELECT COUNT(*) AS c FROM assignment_submissions s JOIN assignments a ON a.id = s.assignment_id WHERE a.batch_id IN (?) AND s.status = 'Submitted'", [ids]))?.c);
    out.pendingAttendanceClasses = camelRows(await query(
      `SELECT cs.id, cs.session_date, cs.start_time, b.name AS batch_name FROM class_sessions cs JOIN batches b ON b.id = cs.batch_id
        WHERE cs.batch_id IN (?) AND cs.status <> 'Cancelled' AND cs.session_date BETWEEN ? AND ? AND NOT EXISTS (SELECT 1 FROM attendance a WHERE a.session_id = cs.id)
        ORDER BY cs.session_date DESC LIMIT 10`, [ids, addDays(today, -14), addDays(today, -1)]));
    out.counts.pendingAttendance = out.pendingAttendanceClasses.length;
    out.counts.classesThisWeek = n((await queryOne(
      "SELECT COUNT(*) AS c FROM class_sessions WHERE batch_id IN (?) AND status <> 'Cancelled' AND session_date BETWEEN ? AND ?", [ids, today, addDays(today, 6)]))?.c);
    out.recentSubmissions = camelRows(await query(
      `SELECT s.id, s.assignment_id, s.status, s.submitted_at, s.is_late, st.name AS student_name, a.title AS assignment_title, b.name AS batch_name
         FROM assignment_submissions s JOIN assignments a ON a.id = s.assignment_id JOIN students st ON st.id = s.student_id JOIN batches b ON b.id = a.batch_id
        WHERE a.batch_id IN (?) ORDER BY s.submitted_at DESC LIMIT 8`, [ids]));
    out.atRisk = (await monitoringRows(ids)).filter((r) => r.status === "At risk").slice(0, 8);
  } else {
    out.pendingAttendanceClasses = []; out.recentSubmissions = []; out.atRisk = [];
  }
  out.announcements = (await announcements.list(actor, { pageSize: 5 })).rows;
  return out;
}

// ---------------------------------------------------------------- Student dashboard
async function studentDashboard(actor) {
  const sid = actor.studentId;
  const profile = camelRow(await queryOne("SELECT id, student_code, name, email, phone, city, joined_on, status FROM students WHERE id = ?", [sid]));
  const batches = await batchCards(actor, "b.status IN ('Upcoming','Active','Completed')");
  const att = await queryOne(
    "SELECT COUNT(*) AS total, SUM(status IN ('Present','Late')) AS present FROM attendance WHERE student_id = ?", [sid]);
  const out = {
    kind: "student", generatedAt: new Date().toISOString(), profile, batches,
    attendance: { total: n(att.total), present: n(att.present), pct: pct(n(att.present), n(att.total)) },
    today: await todaysClasses(actor),
    upcoming: (await upcomingClasses(actor, 7)).slice(0, 8),
  };
  const pending = await assignments.list(actor, { status: "Open", sort: "dueDate", order: "asc", pageSize: 50 });
  out.pendingAssignments = pending.rows.filter((a) => !a.mySubmissionId || a.myStatus === "Returned").slice(0, 6);
  out.results = camelRows(await query(
    `SELECT x.id, x.title, x.kind, x.assessed_on, x.max_marks, r.marks, r.grade, ROUND(100 * r.marks / x.max_marks) AS pct
       FROM assessment_results r JOIN assessments x ON x.id = r.assessment_id WHERE r.student_id = ? ORDER BY x.assessed_on DESC LIMIT 8`, [sid]))
    .map((r) => ({ ...r, marks: n(r.marks), pct: n(r.pct) }));
  out.avgScorePct = out.results.length ? Math.round(out.results.reduce((s, r) => s + r.pct, 0) / out.results.length) : null;
  out.recordings = (await recordings.list(actor, { pageSize: 5 })).rows;
  out.announcements = (await announcements.list(actor, { pageSize: 5 })).rows;
  if (can(actor, "fees", "view")) {
    const f = await queryOne(
      `SELECT COALESCE(SUM(total_amount),0) AS total, COALESCE(SUM(paid_amount),0) AS paid,
              (SELECT MIN(due_date) FROM fees WHERE student_id = ? AND status <> 'Paid') AS next_due
         FROM fees WHERE student_id = ?`, [sid, sid]);
    out.fees = { total: n(f.total), paid: n(f.paid), balance: n(f.total) - n(f.paid), nextDue: f.next_due };
  }
  out.certificates = camelRows(await query(
    "SELECT ct.id, ct.certificate_no, ct.issued_on, c.name AS course_name FROM certificates ct JOIN courses c ON c.id = ct.course_id WHERE ct.student_id = ? ORDER BY ct.issued_on DESC", [sid]));
  return out;
}

export async function dashboard(actor) {
  if (actor.kind === "student") return studentDashboard(actor);
  if (actor.kind === "trainer") return trainerDashboard(actor);
  return adminDashboard(actor);
}

// ---------------------------------------------------------------- Monitoring
/** Per-student progress rows for the given batches. */
async function monitoringRows(batchIds, studentId = null) {
  if (!batchIds.length) return [];
  const rows = await query(
    `SELECT e.batch_id, b.name AS batch_name, s.id AS student_id, s.name, s.student_code, e.enrolled_on, e.mode,
       (SELECT COUNT(*) FROM class_sessions cs WHERE cs.batch_id = e.batch_id AND cs.status = 'Completed' AND cs.session_date >= e.enrolled_on) AS held,
       (SELECT COUNT(*) FROM attendance a JOIN class_sessions cs ON cs.id = a.session_id WHERE cs.batch_id = e.batch_id AND a.student_id = s.id AND a.status IN ('Present','Late')) AS attended,
       (SELECT COUNT(*) FROM attendance a JOIN class_sessions cs ON cs.id = a.session_id WHERE cs.batch_id = e.batch_id AND a.student_id = s.id AND a.status = 'Late') AS late,
       (SELECT COUNT(*) FROM assignments x WHERE x.batch_id = e.batch_id AND x.due_date <= ?) AS assignments_due,
       (SELECT COUNT(*) FROM assignment_submissions sub JOIN assignments x ON x.id = sub.assignment_id WHERE x.batch_id = e.batch_id AND sub.student_id = s.id) AS submitted,
       (SELECT ROUND(AVG(100 * r.marks / x.max_marks)) FROM assessment_results r JOIN assessments x ON x.id = r.assessment_id WHERE x.batch_id = e.batch_id AND r.student_id = s.id) AS avg_score,
       (SELECT GROUP_CONCAT(ROUND(100 * r.marks / x.max_marks) ORDER BY x.assessed_on DESC SEPARATOR ',') FROM assessment_results r JOIN assessments x ON x.id = r.assessment_id WHERE x.batch_id = e.batch_id AND r.student_id = s.id) AS score_trail
     FROM enrollments e JOIN students s ON s.id = e.student_id JOIN batches b ON b.id = e.batch_id
    WHERE e.batch_id IN (?) AND e.status = 'Active' ${studentId ? "AND s.id = ?" : ""} ORDER BY b.name, s.name`,
    studentId ? [todayLocal(), batchIds, studentId] : [todayLocal(), batchIds]);
  return rows.map((r) => {
    const attendancePct = pct(n(r.attended), n(r.held));
    const avgScore = r.avg_score == null ? null : n(r.avg_score);
    const trail = (r.score_trail || "").split(",").filter(Boolean).slice(0, 5).map(Number).reverse(); // oldest -> newest
    const trend = trail.length >= 2 ? (trail[trail.length - 1] > trail[0] ? "up" : trail[trail.length - 1] < trail[0] ? "down" : "flat") : null;
    let status = "Good";
    if ((attendancePct != null && attendancePct < 75) || (avgScore != null && avgScore < 50)) status = "At risk";
    else if ((attendancePct != null && attendancePct < 85) || (avgScore != null && avgScore < 65)) status = "Watch";
    if (attendancePct == null && avgScore == null) status = "No data";
    return {
      batchId: r.batch_id, batchName: r.batch_name, studentId: r.student_id, name: r.name, studentCode: r.student_code, mode: r.mode,
      classesHeld: n(r.held), attended: n(r.attended), late: n(r.late), attendancePct,
      assignmentsDue: n(r.assignments_due), submitted: n(r.submitted), avgScore, scores: trail, trend, status,
    };
  });
}

export async function monitoring(actor, { batchId } = {}) {
  let ids;
  if (batchId) ids = [(await visibleBatch(actor, Number(batchId))).id];
  else {
    const s = batchScope("b.id")(actor);
    ids = (await query(`SELECT b.id FROM batches b WHERE b.status <> 'Completed'${s ? ` AND (${s.sql})` : ""}`, s ? s.params : [])).map((r) => r.id);
  }
  if (!ids.length && batchId) throw badRequest("No batch selected.");
  const rows = await monitoringRows(ids, actor.kind === "student" ? actor.studentId : null);
  const summary = {
    students: rows.length,
    atRisk: rows.filter((r) => r.status === "At risk").length,
    watch: rows.filter((r) => r.status === "Watch").length,
    good: rows.filter((r) => r.status === "Good").length,
    avgAttendance: rows.filter((r) => r.attendancePct != null).length ? Math.round(rows.filter((r) => r.attendancePct != null).reduce((s, r) => s + r.attendancePct, 0) / rows.filter((r) => r.attendancePct != null).length) : null,
  };
  return { summary, rows };
}

/** One student's full day-by-day record for a batch (the student timeline / a staff "student profile"). */
export async function studentTimeline(actor, { batchId, studentId }) {
  const b = await visibleBatch(actor, Number(batchId));
  const sid = actor.kind === "student" ? actor.studentId : Number(studentId);
  if (!sid) throw badRequest("Choose a student.");
  const days = camelRows(await query(
    `SELECT cs.id, cs.session_date, cs.start_time, cs.end_time, cs.title, cs.status, cs.kind, cs.notes IS NOT NULL OR cs.homework IS NOT NULL AS has_notes,
            a.status AS attendance,
            (SELECT COUNT(*) FROM session_recordings r WHERE r.session_id = cs.id AND r.status = 'ready') AS recording_count,
            (SELECT GROUP_CONCAT(st.title ORDER BY st.position SEPARATOR ' | ') FROM topic_closures tc JOIN syllabus_topics st ON st.id = tc.topic_id WHERE tc.session_id = cs.id) AS topics
       FROM class_sessions cs LEFT JOIN attendance a ON a.session_id = cs.id AND a.student_id = ?
      WHERE cs.batch_id = ? AND cs.session_date <= ? ORDER BY cs.session_date DESC, cs.start_time DESC LIMIT 400`,
    [sid, b.id, todayLocal()]));
  return { batch: { id: b.id, name: b.name, courseName: b.course_name }, days: days.map((d) => ({ ...d, hasNotes: !!Number(d.hasNotes), recordingCount: n(d.recordingCount), topics: d.topics ? d.topics.split(" | ") : [] })) };
}
