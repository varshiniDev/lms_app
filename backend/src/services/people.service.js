// Students and staff (trainers).
import { z } from "zod";
import { createResource, portalScope } from "./crud.js";
import { can, avatarUrl } from "./actor.service.js";
import { nextCode } from "../utils/codes.js";
import { todayLocal } from "../utils/dates.js";
import { requiredText, optionalText, optionalEmail, phone, optionalPhone, optionalDate, bool, id } from "../validators/common.js";

// ---------------- Students ----------------
const STUDENT_STATUS = ["Active", "Completed", "Dropped"];
const studentFields = {
  name: requiredText(120, "Name"),
  phone,
  email: optionalEmail,
  city: optionalText(80),
  guardianName: optionalText(120),
  guardianPhone: optionalPhone,
  joinedOn: optionalDate,
  status: z.enum(STUDENT_STATUS).optional(),
};

export const students = createResource({
  table: "students",
  label: "Student",
  columns: `t.*,
    (SELECT GROUP_CONCAT(b.name ORDER BY b.name SEPARATOR ', ') FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE e.student_id = t.id AND e.status = 'Active') AS batch_names,
    (SELECT ROUND(100 * SUM(a.status IN ('Present','Late')) / COUNT(*)) FROM attendance a WHERE a.student_id = t.id) AS attendance_pct,
    (SELECT CASE WHEN COUNT(*) = 0 THEN NULL WHEN SUM(f.status <> 'Paid') = 0 THEN 'Paid' WHEN SUM(f.paid_amount) > 0 THEN 'Partial' ELSE 'Pending' END FROM fees f WHERE f.student_id = t.id) AS fee_status,
    EXISTS (SELECT 1 FROM users u WHERE u.student_id = t.id) AS has_login,
    (SELECT u.avatar_path FROM users u WHERE u.student_id = t.id) AS avatar_path`,
  searchable: ["t.name", "t.student_code", "t.phone", "t.email", "t.city"],
  sortable: { name: "t.name", studentCode: "t.student_code", joinedOn: "t.joined_on", status: "t.status", city: "t.city", createdAt: "t.created_at", attendancePct: "attendance_pct" },
  defaultSort: "-createdAt",
  filters: {
    status: { sql: "t.status = ?", schema: z.enum(STUDENT_STATUS) },
    batchId: { sql: "t.id IN (SELECT student_id FROM enrollments WHERE batch_id = ?)", schema: id },
    courseId: { sql: "t.id IN (SELECT e.student_id FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE b.course_id = ?)", schema: id },
  },
  scope: portalScope({
    trainer: "t.id IN (SELECT e.student_id FROM enrollments e JOIN batches b ON b.id = e.batch_id WHERE b.trainer_id = ?)",
    student: "t.id = ?",
  }),
  createSchema: z.object(studentFields),
  updateSchema: z.object(studentFields).partial(),
  async prepareCreate(d, _actor, conn) {
    return { ...d, studentCode: await nextCode(conn, "student"), joinedOn: d.joinedOn || todayLocal(), status: d.status || "Active" };
  },
  map(r, actor) {
    const out = { ...r, avatarUrl: avatarUrl(r.avatarPath), hasLogin: !!r.hasLogin, attendancePct: r.attendancePct == null ? null : Number(r.attendancePct) };
    delete out.avatarPath;
    if (!can(actor, "fees", "view")) delete out.feeStatus; // trainers do not see fee information
    return out;
  },
});

// ---------------- Staff ----------------
const staffFields = {
  name: requiredText(120, "Name"),
  email: optionalEmail,
  phone: optionalPhone,
  designation: requiredText(60, "Designation").optional(),
  isTrainer: bool.optional(),
  joinedOn: optionalDate,
  status: z.enum(["Active", "Inactive"]).optional(),
};

export const staff = createResource({
  table: "staff",
  label: "Staff member",
  columns: `t.*,
    (SELECT COUNT(*) FROM batches b WHERE b.trainer_id = t.id AND b.status <> 'Completed') AS active_batches,
    EXISTS (SELECT 1 FROM users u WHERE u.staff_id = t.id) AS has_login,
    (SELECT u.avatar_path FROM users u WHERE u.staff_id = t.id) AS avatar_path`,
  searchable: ["t.name", "t.staff_code", "t.email", "t.phone", "t.designation"],
  sortable: { name: "t.name", staffCode: "t.staff_code", designation: "t.designation", joinedOn: "t.joined_on", status: "t.status", activeBatches: "active_batches" },
  defaultSort: "name",
  filters: {
    status: { sql: "t.status = ?", schema: z.enum(["Active", "Inactive"]) },
    isTrainer: { sql: "t.is_trainer = ?", schema: bool },
    designation: { sql: "t.designation = ?", schema: z.string().max(60) },
  },
  scope: portalScope({ trainer: "t.id = ?", student: "t.id IN (SELECT b.trainer_id FROM batches b JOIN enrollments e ON e.batch_id = b.id WHERE e.student_id = ?)" }),
  createSchema: z.object(staffFields),
  updateSchema: z.object(staffFields).partial(),
  async prepareCreate(d, _actor, conn) {
    return { ...d, staffCode: await nextCode(conn, "staff"), designation: d.designation || "Instructor", isTrainer: d.isTrainer ?? true, status: d.status || "Active" };
  },
  map: ({ avatarPath, ...r }) => ({ ...r, avatarUrl: avatarUrl(avatarPath), hasLogin: !!r.hasLogin, activeBatches: Number(r.activeBatches) }),
});
