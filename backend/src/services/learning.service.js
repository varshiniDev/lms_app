// Study materials, assignments (+ student submissions and grading), assessments (+ results).
import { z } from "zod";
import { query, queryOne, tx } from "../config/db.js";
import { createResource, portalScope } from "./crud.js";
import { batchScope, visibleBatch, isActiveIn, gradeOf } from "./access.js";
import { can } from "./actor.service.js";
import { camelRow, camelRows } from "../utils/case.js";
import { badRequest, forbidden, notFound, validationError } from "../utils/errors.js";
import { todayLocal, utcNowSql } from "../utils/dates.js";
import { id, optionalId, requiredText, optionalText, date, optionalUrl, bool } from "../validators/common.js";
import { courses } from "./courses.service.js";
import { fileColumns, removeStored } from "../utils/uploads.js";

const num = (v) => (v == null ? null : Number(v));

// ---------------------------------------------------------------- Materials
const KINDS = ["Video", "PDF", "Slides", "Link", "Code", "Document"];
const materialFields = {
  courseId: id,
  batchId: optionalId, // empty = for every batch of the course
  title: requiredText(200, "Title"),
  kind: z.enum(KINDS).optional(),
  url: optionalUrl,
  description: optionalText(5000),
};

const guessKind = (name) => {
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (ext === "pdf") return "PDF";
  if (["ppt", "pptx", "odp"].includes(ext)) return "Slides";
  if (["py", "ipynb", "js", "jsx", "ts", "tsx", "html", "css", "json", "sql", "java", "c", "cpp", "h", "cs", "php", "go", "rb", "kt", "dart", "zip"].includes(ext)) return "Code";
  return "Document";
};

/** Stored file of a material the actor can see. */
export async function materialFile(actor, materialId) {
  const m = await materials.fetchRow(materialId, actor);
  if (!m || !m.file_path) throw notFound("File");
  return { filePath: m.file_path, originalName: m.original_name };
}

async function checkMaterialTarget(d, actor, conn) {
  const course = await courses.fetchRow(d.courseId, actor, conn);
  if (!course) throw validationError([{ field: "courseId", message: "Choose a valid course." }]);
  if (d.batchId) {
    const b = await visibleBatch(actor, d.batchId, conn).catch(() => null);
    if (!b || b.course_id !== d.courseId) throw validationError([{ field: "batchId", message: "Choose a batch of this course." }]);
  } else if (actor.kind === "trainer") {
    // trainers share material with their own batches only
    throw validationError([{ field: "batchId", message: "Choose which of your batches this material is for." }]);
  }
}

export const materials = createResource({
  table: "materials",
  label: "Material",
  from: "materials t JOIN courses c ON c.id = t.course_id LEFT JOIN batches b ON b.id = t.batch_id LEFT JOIN users u ON u.id = t.uploaded_by",
  columns: "t.*, c.name AS course_name, b.name AS batch_name, u.full_name AS uploaded_by_name",
  searchable: ["t.title", "t.description", "c.name", "b.name", "t.original_name"],
  sortable: { title: "t.title", kind: "t.kind", createdAt: "t.created_at", courseName: "c.name" },
  defaultSort: "-createdAt",
  filters: {
    courseId: { sql: "t.course_id = ?", schema: id },
    batchId: { sql: "(t.batch_id = ? OR t.batch_id IS NULL)", schema: id },
    kind: { sql: "t.kind = ?", schema: z.enum(KINDS) },
    source: { sql: "t.source = ?", schema: z.enum(["Link", "Upload"]) },
  },
  scope: portalScope({
    trainer: "(t.batch_id IN (SELECT id FROM batches WHERE trainer_id = ?) OR (t.batch_id IS NULL AND t.course_id IN (SELECT course_id FROM batches WHERE trainer_id = ?)))",
    student: "(t.batch_id IN (SELECT batch_id FROM enrollments WHERE student_id = ?) OR (t.batch_id IS NULL AND t.course_id IN (SELECT b2.course_id FROM enrollments e2 JOIN batches b2 ON b2.id = e2.batch_id WHERE e2.student_id = ?)))",
  }),
  createSchema: z.object(materialFields),
  updateSchema: z.object(materialFields).partial(),
  // `file` is the uploaded file (multipart "file" field), if any
  async prepareCreate(d, actor, conn, file) {
    await checkMaterialTarget(d, actor, conn);
    if (!file && !d.url) throw validationError([{ field: "url", message: "Add a link or upload a file." }]);
    const fileCols = fileColumns(file);
    return {
      kind: file ? guessKind(file.originalname) : "Link", ...d, uploadedBy: actor.id,
      ...(fileCols ? { source: "Upload", url: null, ...fileCols } : { source: "Link" }),
    };
  },
  async prepareUpdate(d, existing, actor, conn, file) {
    await checkMaterialTarget({ ...existing, ...d }, actor, conn);
    const fileCols = fileColumns(file);
    if (fileCols) return { ...d, source: "Upload", url: null, ...fileCols };
    if (d.url) return { ...d, source: "Link", filePath: null, originalName: null, mimeType: null, sizeBytes: null };
    if (d.url === null && existing.source === "Link") throw validationError([{ field: "url", message: "Add a link or upload a file." }]);
    return d;
  },
  afterDelete: (existing) => removeStored(existing.filePath),
  async afterWrite(record, _actor, conn, { isNew, before }) {
    if (isNew || !before?.filePath) return;
    const now = await queryOne("SELECT file_path FROM materials WHERE id = ?", [record.id], conn);
    if (now.file_path !== before.filePath) removeStored(before.filePath); // replaced by a new file or a link
  },
  map: (r) => {
    const out = { ...r, hasFile: !!r.filePath };
    delete out.filePath; // never reveal server paths
    return out;
  },
});

// ---------------------------------------------------------------- Assignments
const assignmentFields = {
  batchId: id,
  title: requiredText(200, "Title"),
  description: optionalText(10000),
  dueDate: date,
  maxMarks: z.coerce.number().int().min(1).max(1000).optional(),
  status: z.enum(["Open", "Closed"]).optional(),
  acceptsFiles: bool.optional(),
};

export const assignments = createResource({
  table: "assignments",
  label: "Assignment",
  from: "assignments t JOIN batches b ON b.id = t.batch_id JOIN courses c ON c.id = b.course_id",
  columns: (actor) => (actor?.kind === "student"
    ? {
      // the student's own submission
      sql: `t.*, b.name AS batch_name, c.name AS course_name,
        (SELECT s.id FROM assignment_submissions s WHERE s.assignment_id = t.id AND s.student_id = ?) AS my_submission_id,
        (SELECT s.status FROM assignment_submissions s WHERE s.assignment_id = t.id AND s.student_id = ?) AS my_status,
        (SELECT s.marks FROM assignment_submissions s WHERE s.assignment_id = t.id AND s.student_id = ?) AS my_marks,
        (SELECT s.submitted_at FROM assignment_submissions s WHERE s.assignment_id = t.id AND s.student_id = ?) AS my_submitted_at,
        (SELECT s.is_late FROM assignment_submissions s WHERE s.assignment_id = t.id AND s.student_id = ?) AS my_is_late`,
      params: Array(5).fill(actor.studentId),
    }
    : {
      sql: `t.*, b.name AS batch_name, c.name AS course_name,
        (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id = t.batch_id AND e.status = 'Active') AS student_count,
        (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = t.id) AS submission_count,
        (SELECT COUNT(*) FROM assignment_submissions s WHERE s.assignment_id = t.id AND s.status = 'Submitted') AS to_grade_count`,
      params: [],
    }),
  searchable: ["t.title", "b.name", "c.name"],
  sortable: { dueDate: "t.due_date", title: "t.title", batchName: "b.name", status: "t.status", createdAt: "t.created_at" },
  defaultSort: "-dueDate",
  filters: {
    batchId: { sql: "t.batch_id = ?", schema: id },
    status: { sql: "t.status = ?", schema: z.enum(["Open", "Closed"]) },
    toGrade: { sql: "EXISTS (SELECT 1 FROM assignment_submissions s WHERE s.assignment_id = t.id AND s.status = 'Submitted')", schema: z.literal("true"), params: () => [] },
  },
  scope: batchScope("t.batch_id"),
  createSchema: z.object(assignmentFields),
  updateSchema: z.object(assignmentFields).partial(),
  async prepareCreate(d, actor, conn) {
    await visibleBatch(actor, d.batchId, conn);
    return { maxMarks: 100, status: "Open", acceptsFiles: true, ...d, createdBy: actor.id };
  },
  async prepareUpdate(d, existing, actor, conn) {
    if (d.batchId && d.batchId !== existing.batchId) await visibleBatch(actor, d.batchId, conn);
    if (d.maxMarks !== undefined) {
      const top = await queryOne("SELECT MAX(marks) AS m FROM assignment_submissions WHERE assignment_id = ?", [existing.id], conn);
      if (top.m != null && Number(top.m) > d.maxMarks) throw validationError([{ field: "maxMarks", message: `A student already has ${Number(top.m)} marks; maximum cannot be lower.` }]);
    }
    return d;
  },
  map: (r) => ({
    ...r,
    studentCount: num(r.studentCount), submissionCount: num(r.submissionCount), toGradeCount: num(r.toGradeCount),
    myMarks: num(r.myMarks),
  }),
});

async function visibleAssignment(actor, assignmentId, conn) {
  const a = await assignments.fetchRow(assignmentId, actor, conn);
  if (!a) throw notFound("Assignment");
  return camelRow(a);
}

const submissionOut = (s) => {
  const out = camelRow(s);
  out.hasFile = !!out.filePath;
  out.marks = num(out.marks);
  delete out.filePath;
  return out;
};

/** Staff: every active student of the batch with their submission (or none). Students: their own. */
export async function listSubmissions(actor, assignmentId) {
  const a = await visibleAssignment(actor, assignmentId);
  if (actor.kind === "student") {
    const s = await queryOne("SELECT * FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?", [assignmentId, actor.studentId]);
    return { assignment: assignments.cfg.map(a), submissions: s ? [submissionOut(s)] : [] };
  }
  const rows = await query(
    `SELECT st.id AS student_id, st.name AS student_name, st.student_code, sub.id, sub.status, sub.submitted_at, sub.is_late, sub.answer_text,
            sub.file_path, sub.original_name, sub.size_bytes, sub.marks, sub.feedback, sub.graded_at
       FROM students st
       LEFT JOIN enrollments e ON e.student_id = st.id AND e.batch_id = ?
       LEFT JOIN assignment_submissions sub ON sub.student_id = st.id AND sub.assignment_id = ?
      WHERE e.status = 'Active' OR sub.id IS NOT NULL
      ORDER BY st.name`, [a.batchId, assignmentId]);
  return { assignment: assignments.cfg.map(a), submissions: rows.map(submissionOut) };
}

const submitBody = z.object({ answerText: optionalText(20000) });

/** A student submits (or re-submits before grading) their work: text and/or one file. */
export async function submitAssignment(actor, assignmentId, body, file) {
  if (actor.kind !== "student") throw forbidden("Only students submit assignments. Staff can record a submission from the grading screen.");
  const d = submitBody.parse(body ?? {});
  const fileCols = file ? fileColumns(file) : null;
  const replaced = await tx(async (conn) => {
    const a = await visibleAssignment(actor, assignmentId, conn);
    if (!(await isActiveIn(actor.studentId, a.batchId, conn))) throw forbidden("You are not an active student of this batch.");
    if (a.status !== "Open") throw badRequest("This assignment is closed.");
    if (file && !a.acceptsFiles) throw badRequest("This assignment does not accept files. Type your answer instead.");
    const existing = await queryOne("SELECT * FROM assignment_submissions WHERE assignment_id = ? AND student_id = ? FOR UPDATE", [assignmentId, actor.studentId], conn);
    if (existing && existing.status === "Graded") throw badRequest("This submission was already graded. Ask your trainer to return it if you need to resubmit.");
    if (!d.answerText && !file && !existing?.file_path) throw validationError([{ field: "answerText", message: "Type an answer or attach a file." }]);
    const isLate = todayLocal() > a.dueDate;
    const values = {
      answer_text: d.answerText ?? null,
      status: "Submitted",
      submitted_at: utcNowSql(),
      is_late: isLate,
      ...(fileCols ? { file_path: fileCols.filePath, original_name: fileCols.originalName, mime_type: fileCols.mimeType, size_bytes: fileCols.sizeBytes } : {}),
    };
    if (existing) {
      const cols = Object.keys(values);
      await query(`UPDATE assignment_submissions SET ${cols.map((c) => `\`${c}\` = ?`).join(", ")} WHERE id = ?`, [...Object.values(values), existing.id], conn);
      return fileCols && existing.file_path ? existing.file_path : null;
    }
    await query(
      `INSERT INTO assignment_submissions (assignment_id, student_id, ${Object.keys(values).map((c) => `\`${c}\``).join(", ")}) VALUES (?, ?, ?)`,
      [assignmentId, actor.studentId, Object.values(values)], conn);
    return null;
  });
  if (replaced) removeStored(replaced);
  return listSubmissions(actor, assignmentId);
}

const gradeBody = z.object({
  marks: z.coerce.number().min(0).max(1000).nullable().optional(),
  feedback: optionalText(5000),
  status: z.enum(["Submitted", "Graded", "Returned"]).optional(),
  answerText: optionalText(20000), // staff recording an offline / paper submission
});

/** Staff: record an offline submission and/or grade a student's work. */
export async function gradeSubmission(actor, assignmentId, studentId, body) {
  const d = gradeBody.parse(body ?? {});
  await tx(async (conn) => {
    const a = await visibleAssignment(actor, assignmentId, conn);
    if (d.marks != null && d.marks > a.maxMarks) throw validationError([{ field: "marks", message: `Marks cannot be more than ${a.maxMarks}.` }]);
    let sub = await queryOne("SELECT * FROM assignment_submissions WHERE assignment_id = ? AND student_id = ? FOR UPDATE", [assignmentId, studentId], conn);
    if (!sub) {
      if (!(await isActiveIn(studentId, a.batchId, conn))) throw badRequest("This student is not an active student of the batch.");
      await query(
        "INSERT INTO assignment_submissions (assignment_id, student_id, status, submitted_at, is_late, answer_text) VALUES (?, ?, 'Submitted', ?, ?, ?)",
        [assignmentId, studentId, utcNowSql(), todayLocal() > a.dueDate, d.answerText ?? null], conn);
      sub = await queryOne("SELECT * FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?", [assignmentId, studentId], conn);
    }
    const marks = d.marks === undefined ? sub.marks : d.marks;
    const status = d.status ?? (marks != null ? "Graded" : sub.status);
    if (status === "Graded" && marks == null) throw validationError([{ field: "marks", message: "Enter marks to grade this submission." }]);
    await query(
      `UPDATE assignment_submissions SET marks = ?, feedback = ?, status = ?, graded_by = ?, graded_at = ?,
              answer_text = COALESCE(?, answer_text) WHERE id = ?`,
      [marks, d.feedback === undefined ? sub.feedback : d.feedback, status, marks != null ? actor.id : sub.graded_by,
        marks != null ? utcNowSql() : sub.graded_at, d.answerText ?? null, sub.id], conn);
  });
  return listSubmissions(actor, assignmentId);
}

/** Staff: remove a submission (e.g. recorded by mistake). Also deletes its file. */
export async function deleteSubmission(actor, assignmentId, studentId) {
  const file = await tx(async (conn) => {
    await visibleAssignment(actor, assignmentId, conn);
    const sub = await queryOne("SELECT id, file_path FROM assignment_submissions WHERE assignment_id = ? AND student_id = ?", [assignmentId, studentId], conn);
    if (!sub) throw notFound("Submission");
    await query("DELETE FROM assignment_submissions WHERE id = ?", [sub.id], conn);
    return sub.file_path;
  });
  if (file) removeStored(file);
  return { deleted: true };
}

/** A submission's file, after checking the actor may see it. */
export async function submissionFile(actor, submissionId) {
  const sub = await queryOne("SELECT id, assignment_id, student_id, file_path, original_name FROM assignment_submissions WHERE id = ?", [submissionId]);
  if (!sub || !sub.file_path) throw notFound("File");
  if (actor.kind === "student" && sub.student_id !== actor.studentId) throw notFound("File");
  await visibleAssignment(actor, sub.assignment_id);
  if (actor.kind !== "student" && !can(actor, "assignments", "view")) throw forbidden();
  return { filePath: sub.file_path, originalName: sub.original_name };
}

// ---------------------------------------------------------------- Assessments
const ASSESS_KINDS = ["Test", "Quiz", "Exam", "Project", "Viva"];
const assessmentFields = {
  batchId: id,
  title: requiredText(150, "Title"),
  kind: z.enum(ASSESS_KINDS).optional(),
  assessedOn: date,
  maxMarks: z.coerce.number().int().min(1).max(1000).optional(),
};

export const assessments = createResource({
  table: "assessments",
  label: "Assessment",
  from: "assessments t JOIN batches b ON b.id = t.batch_id JOIN courses c ON c.id = b.course_id",
  columns: (actor) => (actor?.kind === "student"
    ? {
      sql: `t.*, b.name AS batch_name, c.name AS course_name,
        (SELECT r.marks FROM assessment_results r WHERE r.assessment_id = t.id AND r.student_id = ?) AS my_marks,
        (SELECT r.grade FROM assessment_results r WHERE r.assessment_id = t.id AND r.student_id = ?) AS my_grade,
        (SELECT r.remarks FROM assessment_results r WHERE r.assessment_id = t.id AND r.student_id = ?) AS my_remarks`,
      params: Array(3).fill(actor.studentId),
    }
    : {
      sql: `t.*, b.name AS batch_name, c.name AS course_name,
        (SELECT COUNT(*) FROM assessment_results r WHERE r.assessment_id = t.id) AS result_count,
        (SELECT COUNT(*) FROM enrollments e WHERE e.batch_id = t.batch_id AND e.status = 'Active') AS student_count,
        (SELECT ROUND(AVG(100 * r.marks / t.max_marks)) FROM assessment_results r WHERE r.assessment_id = t.id) AS avg_pct`,
      params: [],
    }),
  searchable: ["t.title", "b.name", "c.name"],
  sortable: { assessedOn: "t.assessed_on", title: "t.title", kind: "t.kind", batchName: "b.name" },
  defaultSort: "-assessedOn",
  filters: {
    batchId: { sql: "t.batch_id = ?", schema: id },
    kind: { sql: "t.kind = ?", schema: z.enum(ASSESS_KINDS) },
    from: { sql: "t.assessed_on >= ?", schema: date },
    to: { sql: "t.assessed_on <= ?", schema: date },
  },
  scope: batchScope("t.batch_id"),
  createSchema: z.object(assessmentFields),
  updateSchema: z.object(assessmentFields).partial(),
  async prepareCreate(d, actor, conn) {
    await visibleBatch(actor, d.batchId, conn);
    return { kind: "Test", maxMarks: 100, ...d, createdBy: actor.id };
  },
  async prepareUpdate(d, existing, actor, conn) {
    if (d.batchId && d.batchId !== existing.batchId) {
      const n = await queryOne("SELECT COUNT(*) AS n FROM assessment_results WHERE assessment_id = ?", [existing.id], conn);
      if (Number(n.n)) throw badRequest("Results are already entered; the batch cannot be changed.");
      await visibleBatch(actor, d.batchId, conn);
    }
    if (d.maxMarks !== undefined) {
      const top = await queryOne("SELECT MAX(marks) AS m FROM assessment_results WHERE assessment_id = ?", [existing.id], conn);
      if (top.m != null && Number(top.m) > d.maxMarks) throw validationError([{ field: "maxMarks", message: `A student already has ${Number(top.m)} marks; maximum cannot be lower.` }]);
    }
    return d;
  },
  async afterWrite(record, _actor, conn, { isNew, before }) {
    // grades depend on max marks
    if (!isNew && before && before.maxMarks !== record.maxMarks) {
      const rows = await query("SELECT id, marks FROM assessment_results WHERE assessment_id = ?", [record.id], conn);
      for (const r of rows) await query("UPDATE assessment_results SET grade = ? WHERE id = ?", [gradeOf(Number(r.marks), record.maxMarks), r.id], conn);
    }
  },
  map: (r) => ({
    ...r, resultCount: num(r.resultCount), studentCount: num(r.studentCount), avgPct: num(r.avgPct), myMarks: num(r.myMarks),
  }),
});

async function visibleAssessment(actor, assessmentId, conn) {
  const a = await assessments.fetchRow(assessmentId, actor, conn);
  if (!a) throw notFound("Assessment");
  return camelRow(a);
}

export async function listResults(actor, assessmentId) {
  const a = await visibleAssessment(actor, assessmentId);
  if (actor.kind === "student") {
    const r = await queryOne("SELECT marks, grade, remarks FROM assessment_results WHERE assessment_id = ? AND student_id = ?", [assessmentId, actor.studentId]);
    return { assessment: assessments.cfg.map(a), results: r ? [{ studentId: actor.studentId, ...camelRow(r), marks: num(r.marks) }] : [] };
  }
  const rows = camelRows(await query(
    `SELECT st.id AS student_id, st.name AS student_name, st.student_code, r.marks, r.grade, r.remarks
       FROM students st
       LEFT JOIN enrollments e ON e.student_id = st.id AND e.batch_id = ?
       LEFT JOIN assessment_results r ON r.student_id = st.id AND r.assessment_id = ?
      WHERE e.status = 'Active' OR r.id IS NOT NULL ORDER BY st.name`, [a.batchId, assessmentId]));
  return { assessment: assessments.cfg.map(a), results: rows.map((r) => ({ ...r, marks: num(r.marks) })) };
}

const resultsBody = z.object({
  results: z.array(z.object({
    studentId: id,
    marks: z.coerce.number().min(0).max(1000).nullable(), // null removes the result
    remarks: optionalText(200),
  })).max(500),
});

/** Bulk save marks for an assessment (grades computed here). */
export async function saveResults(actor, assessmentId, body) {
  const { results } = resultsBody.parse(body ?? {});
  await tx(async (conn) => {
    const a = await visibleAssessment(actor, assessmentId, conn);
    const errors = [];
    results.forEach((r, i) => { if (r.marks != null && r.marks > a.maxMarks) errors.push({ field: `results.${i}.marks`, message: `Marks cannot be more than ${a.maxMarks}.` }); });
    if (errors.length) throw validationError(errors);
    const ids = [...new Set(results.map((r) => r.studentId))];
    if (ids.length !== results.length) throw badRequest("Each student can appear only once.");
    if (ids.length) {
      const allowed = await query(
        `SELECT s.id FROM students s LEFT JOIN enrollments e ON e.student_id = s.id AND e.batch_id = ?
           LEFT JOIN assessment_results r ON r.student_id = s.id AND r.assessment_id = ?
          WHERE s.id IN (?) AND (e.status = 'Active' OR r.id IS NOT NULL)`, [a.batchId, assessmentId, ids], conn);
      const ok = new Set(allowed.map((r) => r.id));
      const bad = ids.filter((x) => !ok.has(x));
      if (bad.length) throw validationError(bad.map((x) => ({ field: "studentId", message: `Student #${x} is not enrolled in this batch.` })));
    }
    const del = results.filter((r) => r.marks === null).map((r) => r.studentId);
    const save = results.filter((r) => r.marks !== null);
    if (del.length) await query("DELETE FROM assessment_results WHERE assessment_id = ? AND student_id IN (?)", [assessmentId, del], conn);
    if (save.length) {
      await query(
        `INSERT INTO assessment_results (assessment_id, student_id, marks, grade, remarks) VALUES ?
         ON DUPLICATE KEY UPDATE marks = VALUES(marks), grade = VALUES(grade), remarks = VALUES(remarks)`,
        [save.map((r) => [assessmentId, r.studentId, r.marks, gradeOf(r.marks, a.maxMarks), r.remarks ?? null])], conn);
    }
  });
  return listResults(actor, assessmentId);
}
