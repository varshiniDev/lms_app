// Reports: tabular data for screen, Excel and PDF export (max 5,000 rows each). Read-only, real records.
import { z } from "zod";
import { query } from "../config/db.js";
import { can } from "./actor.service.js";
import { batchScope } from "./access.js";
import { camelRows, toCamelKey } from "../utils/case.js";
import { forbidden, notFound } from "../utils/errors.js";
import { todayLocal, addDays } from "../utils/dates.js";
import { date, id } from "../validators/common.js";

const LIMIT = 5000;
const range = z.object({ from: date.optional(), to: date.optional() });
const defaults = (q) => ({ from: q.from || addDays(todayLocal(), -30), to: q.to || todayLocal() });
const n = (v) => (v == null ? null : Number(v));

const scopeSql = (actor, col) => {
  const s = batchScope(col)(actor);
  return s ? { sql: ` AND (${s.sql})`, params: s.params } : { sql: "", params: [] };
};

export const REPORTS = {
  attendance: {
    title: "Attendance summary", screen: "attendance",
    filters: ["batchId", "from", "to"],
    async run(actor, q) {
      const p = { ...defaults(q), batchId: q.batchId ? id.parse(q.batchId) : null };
      const s = scopeSql(actor, "b.id");
      const rows = await query(
        `SELECT b.name AS batch, s.student_code AS code, s.name AS student,
                COUNT(a.id) AS marked, SUM(a.status = 'Present') AS present, SUM(a.status = 'Late') AS late, SUM(a.status = 'Absent') AS absent,
                ROUND(100 * SUM(a.status IN ('Present','Late')) / NULLIF(COUNT(a.id), 0)) AS pct
           FROM enrollments e JOIN students s ON s.id = e.student_id JOIN batches b ON b.id = e.batch_id
           LEFT JOIN class_sessions cs ON cs.batch_id = b.id AND cs.session_date BETWEEN ? AND ?
           LEFT JOIN attendance a ON a.session_id = cs.id AND a.student_id = s.id
          WHERE e.status = 'Active' ${p.batchId ? "AND b.id = ?" : ""}${s.sql}
          GROUP BY b.id, s.id ORDER BY b.name, s.name LIMIT ${LIMIT}`,
        [p.from, p.to, ...(p.batchId ? [p.batchId] : []), ...s.params]);
      return {
        columns: [["batch", "Batch"], ["code", "Student ID"], ["student", "Student"], ["marked", "Classes marked", "number"], ["present", "Present", "number"], ["late", "Late", "number"], ["absent", "Absent", "number"], ["pct", "Attendance %", "percent"]],
        rows: rows.map((r) => ({ ...r, marked: n(r.marked), present: n(r.present), late: n(r.late), absent: n(r.absent), pct: n(r.pct) })),
        params: p,
      };
    },
  },
  "attendance-register": {
    title: "Daily attendance register", screen: "attendance",
    filters: ["batchId", "from", "to"],
    async run(actor, q) {
      const p = { ...defaults(q), batchId: q.batchId ? id.parse(q.batchId) : null };
      const s = scopeSql(actor, "b.id");
      const rows = await query(
        `SELECT cs.session_date AS date, TIME_FORMAT(cs.start_time, '%H:%i') AS time, b.name AS batch, s.student_code AS code, s.name AS student, a.status, a.source
           FROM attendance a JOIN class_sessions cs ON cs.id = a.session_id JOIN batches b ON b.id = cs.batch_id JOIN students s ON s.id = a.student_id
          WHERE cs.session_date BETWEEN ? AND ? ${p.batchId ? "AND b.id = ?" : ""}${s.sql}
          ORDER BY cs.session_date DESC, b.name, s.name LIMIT ${LIMIT}`,
        [p.from, p.to, ...(p.batchId ? [p.batchId] : []), ...s.params]);
      return { columns: [["date", "Date", "date"], ["time", "Time"], ["batch", "Batch"], ["code", "Student ID"], ["student", "Student"], ["status", "Status"], ["source", "Marked by"]], rows, params: p };
    },
  },
  "fee-collection": {
    title: "Fee collection", screen: "fees",
    filters: ["from", "to", "mode"],
    async run(actor, q) {
      const p = { ...defaults(q), mode: q.mode || null };
      const rows = await query(
        `SELECT p.paid_on AS date, p.receipt_no AS receipt, s.student_code AS code, s.name AS student, c.name AS course, p.mode, p.reference_no AS reference, p.amount, u.full_name AS received_by
           FROM payments p JOIN fees f ON f.id = p.fee_id JOIN students s ON s.id = f.student_id JOIN courses c ON c.id = f.course_id LEFT JOIN users u ON u.id = p.received_by
          WHERE p.paid_on BETWEEN ? AND ? ${p.mode ? "AND p.mode = ?" : ""}
          ORDER BY p.paid_on DESC, p.id DESC LIMIT ${LIMIT}`, [p.from, p.to, ...(p.mode ? [p.mode] : [])]);
      const out = rows.map((r) => ({ ...r, amount: n(r.amount) }));
      return {
        columns: [["date", "Date", "date"], ["receipt", "Receipt"], ["code", "Student ID"], ["student", "Student"], ["course", "Course"], ["mode", "Mode"], ["reference", "Reference"], ["amount", "Amount", "money"], ["received_by", "Received by"]],
        rows: out, summary: { total: out.reduce((a, r) => a + r.amount, 0), count: out.length }, params: p,
      };
    },
  },
  "fee-outstanding": {
    title: "Outstanding fees", screen: "fees",
    filters: ["courseId", "overdueOnly"],
    async run(actor, q) {
      const p = { courseId: q.courseId ? id.parse(q.courseId) : null, overdueOnly: q.overdueOnly === "true" };
      const today = todayLocal();
      const rows = await query(
        `SELECT s.student_code AS code, s.name AS student, s.phone, c.name AS course, b.name AS batch, f.total_amount AS total, f.paid_amount AS paid,
                (f.total_amount - f.paid_amount) AS balance, f.due_date, f.last_payment_on, f.due_date < ? AS overdue
           FROM fees f JOIN students s ON s.id = f.student_id JOIN courses c ON c.id = f.course_id LEFT JOIN batches b ON b.id = f.batch_id
          WHERE f.status <> 'Paid' ${p.courseId ? "AND f.course_id = ?" : ""} ${p.overdueOnly ? "AND f.due_date < ?" : ""}
          ORDER BY f.due_date IS NULL, f.due_date LIMIT ${LIMIT}`,
        [today, ...(p.courseId ? [p.courseId] : []), ...(p.overdueOnly ? [today] : [])]);
      const out = rows.map((r) => ({ ...r, total: n(r.total), paid: n(r.paid), balance: n(r.balance), overdue: r.overdue ? "Yes" : "No" }));
      return {
        columns: [["code", "Student ID"], ["student", "Student"], ["phone", "Phone"], ["course", "Course"], ["batch", "Batch"], ["total", "Total", "money"], ["paid", "Paid", "money"], ["balance", "Balance", "money"], ["due_date", "Due date", "date"], ["overdue", "Overdue"]],
        rows: out, summary: { total: out.reduce((a, r) => a + r.balance, 0), count: out.length }, params: p,
      };
    },
  },
  enrollments: {
    title: "Enrollments", screen: "enrollment",
    filters: ["from", "to", "batchId", "courseId"],
    async run(actor, q) {
      const p = { from: q.from || addDays(todayLocal(), -90), to: q.to || todayLocal(), batchId: q.batchId ? id.parse(q.batchId) : null, courseId: q.courseId ? id.parse(q.courseId) : null };
      const s = scopeSql(actor, "b.id");
      const rows = await query(
        `SELECT e.enrolled_on, s.student_code AS code, s.name AS student, s.phone, c.name AS course, b.name AS batch, e.mode, e.status
           FROM enrollments e JOIN students s ON s.id = e.student_id JOIN batches b ON b.id = e.batch_id JOIN courses c ON c.id = b.course_id
          WHERE e.enrolled_on BETWEEN ? AND ? ${p.batchId ? "AND b.id = ?" : ""} ${p.courseId ? "AND c.id = ?" : ""}${s.sql}
          ORDER BY e.enrolled_on DESC LIMIT ${LIMIT}`,
        [p.from, p.to, ...(p.batchId ? [p.batchId] : []), ...(p.courseId ? [p.courseId] : []), ...s.params]);
      return { columns: [["enrolled_on", "Enrolled on", "date"], ["code", "Student ID"], ["student", "Student"], ["phone", "Phone"], ["course", "Course"], ["batch", "Batch"], ["mode", "Mode"], ["status", "Status"]], rows, params: p };
    },
  },
  "assessment-results": {
    title: "Assessment results", screen: "assessments",
    filters: ["batchId", "from", "to"],
    async run(actor, q) {
      const p = { from: q.from || addDays(todayLocal(), -180), to: q.to || todayLocal(), batchId: q.batchId ? id.parse(q.batchId) : null };
      const s = scopeSql(actor, "b.id");
      const rows = await query(
        `SELECT x.assessed_on AS date, b.name AS batch, x.title AS assessment, x.kind, s.student_code AS code, s.name AS student, r.marks, x.max_marks, ROUND(100 * r.marks / x.max_marks) AS pct, r.grade
           FROM assessment_results r JOIN assessments x ON x.id = r.assessment_id JOIN batches b ON b.id = x.batch_id JOIN students s ON s.id = r.student_id
          WHERE x.assessed_on BETWEEN ? AND ? ${p.batchId ? "AND b.id = ?" : ""}${s.sql}
          ORDER BY x.assessed_on DESC, b.name, s.name LIMIT ${LIMIT}`,
        [p.from, p.to, ...(p.batchId ? [p.batchId] : []), ...s.params]);
      return {
        columns: [["date", "Date", "date"], ["batch", "Batch"], ["assessment", "Assessment"], ["kind", "Type"], ["code", "Student ID"], ["student", "Student"], ["marks", "Marks", "number"], ["max_marks", "Out of", "number"], ["pct", "%", "percent"], ["grade", "Grade"]],
        rows: rows.map((r) => ({ ...r, marks: n(r.marks), pct: n(r.pct) })), params: p,
      };
    },
  },
  "class-log": {
    title: "Classes held (by trainer)", screen: "schedule",
    filters: ["from", "to", "batchId"],
    async run(actor, q) {
      const p = { ...defaults(q), batchId: q.batchId ? id.parse(q.batchId) : null };
      const s = scopeSql(actor, "b.id");
      const rows = await query(
        `SELECT cs.session_date AS date, TIME_FORMAT(cs.start_time, '%H:%i') AS time, b.name AS batch, COALESCE(st.name, '-') AS trainer, cs.kind, cs.status,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = cs.id AND a.status IN ('Present','Late')) AS present,
                (SELECT COUNT(*) FROM attendance a WHERE a.session_id = cs.id) AS marked,
                (SELECT COUNT(*) FROM topic_closures tc WHERE tc.session_id = cs.id) AS topics,
                IF(cs.notes IS NULL AND cs.homework IS NULL, 'No', 'Yes') AS notes,
                (SELECT COUNT(*) FROM session_recordings r WHERE r.session_id = cs.id AND r.status = 'ready') AS recordings
           FROM class_sessions cs JOIN batches b ON b.id = cs.batch_id LEFT JOIN staff st ON st.id = b.trainer_id
          WHERE cs.session_date BETWEEN ? AND ? ${p.batchId ? "AND b.id = ?" : ""}${s.sql}
          ORDER BY cs.session_date DESC, cs.start_time DESC LIMIT ${LIMIT}`,
        [p.from, p.to, ...(p.batchId ? [p.batchId] : []), ...s.params]);
      return {
        columns: [["date", "Date", "date"], ["time", "Time"], ["batch", "Batch"], ["trainer", "Trainer"], ["kind", "Type"], ["status", "Status"], ["present", "Present", "number"], ["marked", "Marked", "number"], ["topics", "Topics", "number"], ["notes", "Notes"], ["recordings", "Recordings", "number"]],
        rows: rows.map((r) => ({ ...r, present: n(r.present), marked: n(r.marked), topics: n(r.topics), recordings: n(r.recordings) })), params: p,
      };
    },
  },
};

export function listReports(actor) {
  if (!can(actor, "reports", "view")) return [];
  return Object.entries(REPORTS).filter(([, r]) => can(actor, r.screen, "view")).map(([key, r]) => ({ id: key, title: r.title, filters: r.filters }));
}

export async function runReport(actor, reportId, q) {
  const r = REPORTS[reportId];
  if (!r) throw notFound("Report");
  if (!can(actor, "reports", "view") || !can(actor, r.screen, "view")) throw forbidden();
  range.parse({ from: q.from || undefined, to: q.to || undefined });
  const result = await r.run(actor, q);
  return {
    id: reportId, title: r.title, generatedAt: new Date().toISOString(),
    columns: result.columns.map(([key, label, type = "text"]) => ({ key: toCamelKey(key), label, type })),
    rows: camelRows(result.rows).map((row, i) => ({ ...row, _i: i })),
    summary: result.summary || null, params: result.params, truncated: result.rows.length >= LIMIT,
  };
}
