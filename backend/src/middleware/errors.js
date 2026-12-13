import { ZodError } from "zod";
import { ApiError } from "../utils/errors.js";
import { logger } from "../config/logger.js";
import { env } from "../config/env.js";

// Friendly messages for database rule violations, keyed by constraint / key name in 001_initial_schema.
const DUPLICATE = {
  uq_users_username: ["username", "This username is already taken."],
  uq_users_student: ["studentId", "This student already has a login."],
  uq_users_staff: ["staffId", "This staff member already has a login."],
  uq_roles_name: ["name", "A user level with this name already exists."],
  uq_courses_code: ["code", "A course with this code already exists."],
  uq_batches_name: ["name", "A batch with this name already exists."],
  uq_enrollments_student_batch: ["studentId", "This student is already enrolled in this batch."],
  uq_sessions_batch_slot: ["sessionDate", "This batch already has a class at that date and time."],
  uq_attendance_session_student: ["studentId", "Attendance for this student is already recorded for this class."],
  uq_closures_batch_topic: ["topicId", "This topic is already closed for this batch."],
  uq_submissions_assignment_student: ["studentId", "This student has already submitted this assignment."],
  uq_results_assessment_student: ["studentId", "This student already has a result for this assessment."],
};
const IN_USE = {
  fk_batches_course: "This course has batches. Remove or move those batches first.",
  fk_fees_course: "This course has fee records and cannot be deleted. Mark it Inactive instead.",
  fk_certificates_course: "Certificates were issued for this course, so it cannot be deleted. Mark it Inactive instead.",
  fk_fees_student: "This student has fee records, so the student cannot be deleted. Mark the student as Dropped instead.",
  fk_certificates_student: "This student has certificates, so the student cannot be deleted. Mark the student as Dropped instead.",
  fk_payments_fee: "Payments were recorded against this fee, so it cannot be deleted.",
  fk_users_role: "Logins still use this user level. Move them to another level first.",
};
const BAD_REFERENCE = {
  fk_batches_course: ["courseId", "Choose a valid course."],
  fk_batches_trainer: ["trainerId", "Choose a valid trainer."],
  fk_enrollments_student: ["studentId", "Choose a valid student."],
  fk_enrollments_batch: ["batchId", "Choose a valid batch."],
  fk_users_role: ["roleId", "Choose a valid user level."],
  fk_users_student: ["studentId", "Choose a valid student."],
  fk_users_staff: ["staffId", "Choose a valid staff member."],
  fk_topics_course: ["courseId", "Choose a valid course."],
  fk_topics_parent: ["parentId", "Choose a valid parent topic."],
  fk_fees_student: ["studentId", "Choose a valid student."],
  fk_fees_course: ["courseId", "Choose a valid course."],
  fk_fees_batch: ["batchId", "Choose a valid batch."],
  fk_certificates_student: ["studentId", "Choose a valid student."],
  fk_certificates_course: ["courseId", "Choose a valid course."],
  fk_materials_course: ["courseId", "Choose a valid course."],
  fk_materials_batch: ["batchId", "Choose a valid batch."],
  fk_assignments_batch: ["batchId", "Choose a valid batch."],
  fk_assessments_batch: ["batchId", "Choose a valid batch."],
  fk_announcements_batch: ["batchId", "Choose a valid batch."],
  fk_attendance_student: ["studentId", "Choose a valid student."],
  fk_submissions_student: ["studentId", "Choose a valid student."],
  fk_results_student: ["studentId", "Choose a valid student."],
};

// MariaDB/MySQL: "... CONSTRAINT `fk_fees_student` FOREIGN KEY ..." and "Duplicate entry 'x' for key '[table.]uq_name'".
// Case-sensitive on purpose: the message also contains the lowercase words "constraint fails".
const constraintName = (msg) => (msg.match(/CONSTRAINT `([A-Za-z0-9_]+)`/) || msg.match(/for key '(?:[A-Za-z0-9_]+\.)?([A-Za-z0-9_]+)'/) || [])[1];

function fromDbError(err) {
  const name = constraintName(err.sqlMessage || err.message || "");
  switch (err.code) {
    case "ER_DUP_ENTRY": {
      const [field, message] = DUPLICATE[name] || [undefined, "This record already exists."];
      return new ApiError(409, "DUPLICATE", message, field ? [{ field, message }] : undefined);
    }
    case "ER_ROW_IS_REFERENCED":
    case "ER_ROW_IS_REFERENCED_2":
      return new ApiError(409, "IN_USE", IN_USE[name] || "Other records still use this record. Remove or reassign them first.");
    case "ER_NO_REFERENCED_ROW":
    case "ER_NO_REFERENCED_ROW_2": {
      const [field, message] = BAD_REFERENCE[name] || [undefined, "A selected item no longer exists."];
      return new ApiError(400, "INVALID_REFERENCE", message, field ? [{ field, message }] : undefined);
    }
    case "ER_CONSTRAINT_FAILED": // MariaDB CHECK
    case "ER_CHECK_CONSTRAINT_VIOLATED": // MySQL CHECK
      return new ApiError(400, "RULE_VIOLATION", "Some values break a data rule. Please check the form.");
    case "ER_DATA_TOO_LONG":
    case "ER_TRUNCATED_WRONG_VALUE":
    case "WARN_DATA_TRUNCATED":
    case "ER_TRUNCATED_WRONG_VALUE_FOR_FIELD":
      return new ApiError(400, "INVALID_VALUE", "A value is too long or not allowed.");
    default:
      return null;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: "NOT_FOUND", message: `No API route for ${req.method} ${req.originalUrl}` } });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, _next) {
  let e = err;
  if (err instanceof ZodError) {
    e = new ApiError(400, "VALIDATION_ERROR", "Please correct the highlighted fields.",
      err.issues.map((i) => ({ field: i.path.join(".") || undefined, message: i.message })));
  } else if (err?.type === "entity.parse.failed") {
    e = new ApiError(400, "BAD_JSON", "The request body is not valid JSON.");
  } else if (err?.type === "entity.too.large") {
    e = new ApiError(413, "TOO_LARGE", "The request is too large.");
  } else if (!(err instanceof ApiError) && err?.code && err?.sqlMessage) {
    e = fromDbError(err) || err;
  }

  if (e instanceof ApiError) {
    if (e.status >= 500) (req.log || logger).error({ err }, e.message);
    return res.status(e.status).json({ error: { code: e.code, message: e.message, ...(e.details ? { details: e.details } : {}) } });
  }

  (req.log || logger).error({ err }, "Unhandled error");
  return res.status(500).json({ error: { code: "SERVER_ERROR", message: "Something went wrong on the server. Please try again.", ...(env.isProd ? {} : { debug: String(err?.message || err) }) } });
}
