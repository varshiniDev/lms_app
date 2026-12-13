// Fees, payments (with receipt numbers) and certificates (with a public verification code).
import crypto from "node:crypto";
import { z } from "zod";
import { query, queryOne, tx } from "../config/db.js";
import { createResource, portalScope } from "./crud.js";
import { camelRow } from "../utils/case.js";
import { nextCode } from "../utils/codes.js";
import { badRequest, conflict, notFound, validationError } from "../utils/errors.js";
import { todayLocal } from "../utils/dates.js";
import { id, optionalId, money, optionalDate, date, optionalText } from "../validators/common.js";
import { getAcademy } from "./settings.service.js";

const num = (v) => (v == null ? null : Number(v));
const round2 = (n) => Math.round(n * 100) / 100;
const feeStatusOf = (paid, total) => (paid <= 0 ? "Pending" : paid >= total ? "Paid" : "Partial");

// ---------------------------------------------------------------- Fees
const feeFields = {
  studentId: id,
  courseId: id,
  batchId: optionalId,
  totalAmount: money,
  dueDate: optionalDate,
  remarks: optionalText(255),
};

async function checkFeeLinks(d, conn) {
  if (d.batchId) {
    const b = await queryOne("SELECT course_id FROM batches WHERE id = ?", [d.batchId], conn);
    if (!b || b.course_id !== d.courseId) throw validationError([{ field: "batchId", message: "Choose a batch of this course." }]);
  }
}

export const fees = createResource({
  table: "fees",
  label: "Fee",
  from: "fees t JOIN students s ON s.id = t.student_id JOIN courses c ON c.id = t.course_id LEFT JOIN batches b ON b.id = t.batch_id",
  columns: `t.*, s.name AS student_name, s.student_code, s.phone AS student_phone, c.name AS course_name, b.name AS batch_name,
    (t.total_amount - t.paid_amount) AS balance,
    (SELECT COUNT(*) FROM payments p WHERE p.fee_id = t.id) AS payment_count`,
  searchable: ["s.name", "s.student_code", "s.phone", "c.name", "b.name"],
  sortable: { dueDate: "t.due_date", studentName: "s.name", totalAmount: "t.total_amount", balance: "balance", status: "t.status", createdAt: "t.created_at" },
  defaultSort: "-createdAt",
  filters: {
    status: { sql: "t.status = ?", schema: z.enum(["Pending", "Partial", "Paid"]) },
    unpaid: { sql: "t.status <> 'Paid'", schema: z.literal("true"), params: () => [] },
    overdue: { sql: "t.status <> 'Paid' AND t.due_date < ?", schema: z.literal("true"), params: () => [todayLocal()] },
    studentId: { sql: "t.student_id = ?", schema: id },
    courseId: { sql: "t.course_id = ?", schema: id },
    batchId: { sql: "t.batch_id = ?", schema: id },
  },
  // trainers have no fee screen; students see only their own
  scope: portalScope({ student: "t.student_id = ?" }),
  createSchema: z.object(feeFields),
  updateSchema: z.object(feeFields).partial(),
  async prepareCreate(d, actor, conn) {
    await checkFeeLinks(d, conn);
    return { ...d, paidAmount: 0, status: "Pending", createdBy: actor.id };
  },
  async prepareUpdate(d, existing, _actor, conn) {
    const merged = { ...existing, ...d };
    if ((d.studentId && d.studentId !== existing.studentId) && Number(existing.paymentCount) > 0) throw badRequest("Payments exist for this fee; the student cannot be changed.");
    await checkFeeLinks(merged, conn);
    const total = Number(merged.totalAmount);
    const paid = Number(existing.paidAmount);
    if (total < paid) throw validationError([{ field: "totalAmount", message: `Already paid ${paid}. The total cannot be lower than that.` }]);
    return { ...d, status: feeStatusOf(paid, total) };
  },
  map: (r) => ({ ...r, balance: num(r.balance), paymentCount: num(r.paymentCount) }),
});

// ---------------------------------------------------------------- Payments
export const payments = createResource({
  table: "payments",
  label: "Payment",
  from: "payments t JOIN fees f ON f.id = t.fee_id JOIN students s ON s.id = f.student_id JOIN courses c ON c.id = f.course_id LEFT JOIN users u ON u.id = t.received_by",
  columns: "t.*, f.student_id, s.name AS student_name, s.student_code, c.name AS course_name, f.total_amount, u.full_name AS received_by_name",
  searchable: ["t.receipt_no", "t.reference_no", "s.name", "s.student_code", "c.name"],
  sortable: { paidOn: "t.paid_on", amount: "t.amount", receiptNo: "t.receipt_no", studentName: "s.name", mode: "t.mode" },
  defaultSort: "-paidOn",
  filters: {
    feeId: { sql: "t.fee_id = ?", schema: id },
    studentId: { sql: "f.student_id = ?", schema: id },
    mode: { sql: "t.mode = ?", schema: z.enum(["UPI", "Card", "Cash", "Bank Transfer", "Cheque"]) },
    from: { sql: "t.paid_on >= ?", schema: date },
    to: { sql: "t.paid_on <= ?", schema: date },
  },
  scope: portalScope({ student: "f.student_id = ?" }),
});

const paymentBody = z.object({
  amount: money.refine((n) => n > 0, "Amount must be more than 0"),
  mode: z.enum(["UPI", "Card", "Cash", "Bank Transfer", "Cheque"]).optional(),
  referenceNo: optionalText(100),
  paidOn: optionalDate,
  remarks: optionalText(255),
});

async function recalcFee(feeId, conn) {
  const f = await queryOne("SELECT total_amount FROM fees WHERE id = ? FOR UPDATE", [feeId], conn);
  const p = await queryOne("SELECT COALESCE(SUM(amount), 0) AS paid, MAX(paid_on) AS last FROM payments WHERE fee_id = ?", [feeId], conn);
  const paid = round2(Number(p.paid));
  await query("UPDATE fees SET paid_amount = ?, status = ?, last_payment_on = ? WHERE id = ?", [paid, feeStatusOf(paid, Number(f.total_amount)), p.last, feeId], conn);
}

/** Record a payment against a fee: locks the fee row, checks the balance, assigns the next receipt number. */
export async function addPayment(actor, feeId, body) {
  const d = paymentBody.parse(body ?? {});
  const paymentId = await tx(async (conn) => {
    const f = await queryOne("SELECT id, total_amount, paid_amount FROM fees WHERE id = ? FOR UPDATE", [feeId], conn);
    if (!f) throw notFound("Fee");
    const balance = round2(Number(f.total_amount) - Number(f.paid_amount));
    if (balance <= 0) throw conflict("This fee is already fully paid.");
    if (d.amount > balance) throw validationError([{ field: "amount", message: `Only ${balance} is due on this fee.` }]);
    const paidOn = d.paidOn || todayLocal();
    if (paidOn > todayLocal()) throw validationError([{ field: "paidOn", message: "The payment date cannot be in the future." }]);
    const receiptNo = await nextCode(conn, "receipt");
    const r = await query(
      "INSERT INTO payments (fee_id, receipt_no, amount, mode, reference_no, paid_on, remarks, received_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      [feeId, receiptNo, d.amount, d.mode || "UPI", d.referenceNo ?? null, paidOn, d.remarks ?? null, actor.id], conn);
    await recalcFee(feeId, conn);
    return r.insertId;
  });
  return receipt(actor, paymentId);
}

/** Remove a payment entered by mistake; the fee's paid amount and status are recalculated. */
export async function deletePayment(actor, paymentId) {
  return tx(async (conn) => {
    const p = await payments.fetchRow(paymentId, actor, conn);
    if (!p) throw notFound("Payment");
    await query("DELETE FROM payments WHERE id = ?", [paymentId], conn);
    await recalcFee(p.fee_id, conn);
    return { id: paymentId, deleted: true };
  });
}

/** Everything needed to print a receipt. */
export async function receipt(actor, paymentId) {
  const p = await payments.get(actor, paymentId);
  const f = await queryOne(
    `SELECT f.total_amount, f.paid_amount, f.status, f.due_date, b.name AS batch_name, s.phone, s.email, s.city
       FROM fees f JOIN students s ON s.id = f.student_id LEFT JOIN batches b ON b.id = f.batch_id WHERE f.id = ?`, [p.feeId]);
  return {
    ...p,
    fee: { totalAmount: num(f.total_amount), paidAmount: num(f.paid_amount), balance: round2(Number(f.total_amount) - Number(f.paid_amount)), status: f.status, dueDate: f.due_date, batchName: f.batch_name },
    student: { name: p.studentName, code: p.studentCode, phone: f.phone, email: f.email, city: f.city },
    academy: await getAcademy(),
  };
}

// ---------------------------------------------------------------- Certificates
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const verificationCode = () => Array.from(crypto.randomBytes(12), (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");

const certFields = {
  studentId: id,
  courseId: id,
  batchId: optionalId,
  issuedOn: optionalDate,
  grade: optionalText(10),
  remarks: optionalText(200),
};

async function checkCertificate(d, conn) {
  const e = await queryOne(
    `SELECT e.batch_id FROM enrollments e JOIN batches b ON b.id = e.batch_id
      WHERE e.student_id = ? AND b.course_id = ? ${d.batchId ? "AND e.batch_id = ?" : ""} LIMIT 1`,
    d.batchId ? [d.studentId, d.courseId, d.batchId] : [d.studentId, d.courseId], conn);
  if (!e) throw validationError([{ field: d.batchId ? "batchId" : "courseId", message: "This student was not enrolled in this course/batch." }]);
  return e.batch_id;
}

export const certificates = createResource({
  table: "certificates",
  label: "Certificate",
  from: "certificates t JOIN students s ON s.id = t.student_id JOIN courses c ON c.id = t.course_id LEFT JOIN batches b ON b.id = t.batch_id",
  columns: "t.*, s.name AS student_name, s.student_code, c.name AS course_name, c.duration_weeks, b.name AS batch_name, b.start_date AS batch_start, b.end_date AS batch_end",
  searchable: ["t.certificate_no", "s.name", "s.student_code", "c.name"],
  sortable: { issuedOn: "t.issued_on", certificateNo: "t.certificate_no", studentName: "s.name", courseName: "c.name" },
  defaultSort: "-issuedOn",
  filters: {
    studentId: { sql: "t.student_id = ?", schema: id },
    courseId: { sql: "t.course_id = ?", schema: id },
    batchId: { sql: "t.batch_id = ?", schema: id },
  },
  scope: portalScope({
    trainer: "t.batch_id IN (SELECT id FROM batches WHERE trainer_id = ?)",
    student: "t.student_id = ?",
  }),
  createSchema: z.object(certFields),
  updateSchema: z.object({ issuedOn: date.optional(), grade: optionalText(10), remarks: optionalText(200) }),
  async prepareCreate(d, actor, conn) {
    const batchId = await checkCertificate(d, conn);
    const dup = await queryOne("SELECT certificate_no FROM certificates WHERE student_id = ? AND course_id = ?", [d.studentId, d.courseId], conn);
    if (dup) throw conflict(`This student already has certificate ${dup.certificate_no} for this course.`);
    return {
      ...d, batchId: d.batchId ?? batchId, issuedOn: d.issuedOn || todayLocal(),
      certificateNo: await nextCode(conn, "certificate"), verificationCode: verificationCode(), issuedBy: actor.id,
    };
  },
});

/** Certificate with academy details for the printable PDF. */
export async function certificateDocument(actor, certId) {
  return { ...(await certificates.get(actor, certId)), academy: await getAcademy() };
}

/** Public check: anyone with the code printed on the certificate can confirm it is genuine. */
export async function verifyCertificate(code) {
  const clean = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean.length !== 12) return { valid: false };
  const r = await queryOne(
    `SELECT t.certificate_no, t.issued_on, t.grade, s.name AS student_name, c.name AS course_name
       FROM certificates t JOIN students s ON s.id = t.student_id JOIN courses c ON c.id = t.course_id WHERE t.verification_code = ?`, [clean]);
  if (!r) return { valid: false };
  const academy = await getAcademy();
  return { valid: true, ...camelRow(r), academyName: academy.name };
}
