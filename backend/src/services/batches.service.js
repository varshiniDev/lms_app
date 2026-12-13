import { z } from "zod";
import { createResource, portalScope } from "./crud.js";
import { syncBatchSessions } from "./sessions.service.js";
import { queryOne } from "../config/db.js";
import { todayLocal } from "../utils/dates.js";
import { validationError } from "../utils/errors.js";
import { requiredText, optionalText, date, optionalDate, optionalTime, optionalId, id, httpsUrl, classDays } from "../validators/common.js";

const STATUS = ["Upcoming", "Active", "Completed"];
const MODES = ["Online", "Offline"];

/** "https://meet.google.com/abc-defg-hij?authuser=0" -> "abc-defg-hij" (used to match automatic recordings to the batch). */
export const meetCodeOf = (url) => (url?.match(/meet\.google\.com\/([a-z]{3}-[a-z]{4}-[a-z]{3})/i)?.[1] || null)?.toLowerCase() ?? null;

const fields = {
  name: requiredText(120, "Batch name"),
  courseId: id,
  trainerId: optionalId,
  mode: z.enum(MODES).optional(),
  meetLink: httpsUrl, // every batch (online and offline) has a Meet so classes can be recorded
  room: optionalText(120),
  classDays: classDays.optional(),
  startTime: optionalTime,
  endTime: optionalTime,
  startDate: date,
  endDate: optionalDate,
  capacity: z.coerce.number().int().min(1).max(500).optional(),
  status: z.enum(STATUS).optional(),
};

async function validate(d, conn) {
  const errors = [];
  const days = d.classDays ?? [];
  if (days.length && (!d.startTime || !d.endTime)) errors.push({ field: "startTime", message: "Set the class start and end time for the class days." });
  if (d.startTime && d.endTime && d.endTime <= d.startTime) errors.push({ field: "endTime", message: "End time must be after the start time." });
  if (d.endDate && d.startDate && d.endDate < d.startDate) errors.push({ field: "endDate", message: "End date cannot be before the start date." });
  if (d.trainerId) {
    const t = await queryOne("SELECT is_trainer, status FROM staff WHERE id = ?", [d.trainerId], conn);
    if (!t) errors.push({ field: "trainerId", message: "Choose a valid trainer." });
    else if (!t.is_trainer || t.status !== "Active") errors.push({ field: "trainerId", message: "This staff member is not an active trainer." });
  }
  if (errors.length) throw validationError(errors);
}

const toDb = (d) => {
  const out = { ...d };
  if (d.classDays !== undefined) out.classDays = d.classDays.join(",");
  if (d.meetLink !== undefined) out.meetCode = meetCodeOf(d.meetLink);
  return out;
};

export const batches = createResource({
  table: "batches",
  label: "Batch",
  from: "batches t JOIN courses c ON c.id = t.course_id LEFT JOIN staff st ON st.id = t.trainer_id",
  columns: `t.*, c.name AS course_name, c.code AS course_code, st.name AS trainer_name,
    (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id = t.id AND e.status = 'Active') AS enrolled_count`,
  searchable: ["t.name", "c.name", "c.code", "st.name"],
  sortable: { name: "t.name", startDate: "t.start_date", status: "t.status", courseName: "c.name", trainerName: "st.name", enrolledCount: "enrolled_count", createdAt: "t.created_at" },
  defaultSort: "-startDate",
  filters: {
    status: { sql: "t.status = ?", schema: z.enum(STATUS) },
    mode: { sql: "t.mode = ?", schema: z.enum(MODES) },
    courseId: { sql: "t.course_id = ?", schema: id },
    trainerId: { sql: "t.trainer_id = ?", schema: id },
  },
  scope: portalScope({ trainer: "t.trainer_id = ?", student: "t.id IN (SELECT batch_id FROM enrollments WHERE student_id = ?)" }),
  createSchema: z.object(fields),
  updateSchema: z.object(fields).partial(),
  async prepareCreate(d, _actor, conn) {
    const full = { mode: "Online", capacity: 30, status: "Upcoming", classDays: [], ...d };
    await validate(full, conn);
    return toDb(full);
  },
  async prepareUpdate(d, existing, _actor, conn) {
    await validate({ ...existing, classDays: (existing.classDays || "").split(",").filter(Boolean), ...d }, conn);
    return toDb(d);
  },
  async afterWrite(record, _actor, conn, { isNew, before }) {
    const norm = (k, v) => (k === "classDays" && typeof v === "string" ? v.split(",").filter(Boolean) : v);
    const timetableChanged = isNew || ["classDays", "startTime", "endTime", "startDate", "endDate", "status"].some((k) => JSON.stringify(norm(k, record[k])) !== JSON.stringify(norm(k, before?.[k])));
    if (timetableChanged) await syncBatchSessions(record.id, conn, todayLocal());
  },
  map(r, actor) {
    const out = { ...r, classDays: typeof r.classDays === "string" ? r.classDays.split(",").filter(Boolean) : r.classDays, enrolledCount: Number(r.enrolledCount) };
    // Students get the Meet link only through "today's classes" during the join window.
    if (actor?.kind === "student") { delete out.meetLink; delete out.meetCode; }
    return out;
  },
});

// ---------------- Enrollments ----------------
const ENR_STATUS = ["Active", "Completed", "Dropped"];
const enrFields = {
  studentId: id,
  batchId: id,
  mode: z.enum(MODES).optional(),
  enrolledOn: optionalDate,
  status: z.enum(ENR_STATUS).optional(),
};

export const enrollments = createResource({
  table: "enrollments",
  label: "Enrollment",
  from: "enrollments t JOIN students s ON s.id = t.student_id JOIN batches b ON b.id = t.batch_id JOIN courses c ON c.id = b.course_id",
  columns: "t.*, s.name AS student_name, s.student_code, b.name AS batch_name, c.id AS course_id, c.name AS course_name, b.capacity AS batch_capacity",
  searchable: ["s.name", "s.student_code", "b.name", "c.name"],
  sortable: { studentName: "s.name", batchName: "b.name", enrolledOn: "t.enrolled_on", status: "t.status", createdAt: "t.created_at" },
  defaultSort: "-createdAt",
  filters: {
    status: { sql: "t.status = ?", schema: z.enum(ENR_STATUS) },
    batchId: { sql: "t.batch_id = ?", schema: id },
    studentId: { sql: "t.student_id = ?", schema: id },
    courseId: { sql: "b.course_id = ?", schema: id },
  },
  scope: portalScope({ trainer: "b.trainer_id = ?", student: "t.student_id = ?" }),
  createSchema: z.object(enrFields),
  updateSchema: z.object(enrFields).partial(),
  prepareCreate: (d) => ({ mode: "Offline", status: "Active", ...d, enrolledOn: d.enrolledOn || todayLocal() }),
});
