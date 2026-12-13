import { z } from "zod";
import { createResource, portalScope } from "./crud.js";
import { requiredText, optionalText, money } from "../validators/common.js";

const LEVELS = ["Beginner", "Intermediate", "Advanced"];
const fields = {
  name: requiredText(150, "Course name"),
  code: requiredText(30, "Code").regex(/^[A-Za-z0-9_-]+$/, "Use letters, numbers, - or _ only").transform((s) => s.toUpperCase()),
  description: optionalText(5000),
  durationWeeks: z.coerce.number().int().min(1, "At least 1 week").max(260).optional(),
  fee: money.optional(),
  level: z.enum(LEVELS).optional(),
  status: z.enum(["Active", "Inactive"]).optional(),
};

export const courses = createResource({
  table: "courses",
  label: "Course",
  columns: `t.*,
    (SELECT COUNT(*) FROM syllabus_topics s WHERE s.course_id = t.id AND s.parent_id IS NULL) AS module_count,
    (SELECT COUNT(*) FROM syllabus_topics s WHERE s.course_id = t.id AND s.parent_id IS NOT NULL
        AND NOT EXISTS (SELECT 1 FROM syllabus_topics c WHERE c.parent_id = s.id)) AS topic_count,
    (SELECT COUNT(*) FROM batches b WHERE b.course_id = t.id) AS batch_count`,
  searchable: ["t.name", "t.code", "t.description"],
  sortable: { name: "t.name", code: "t.code", fee: "t.fee", level: "t.level", status: "t.status", durationWeeks: "t.duration_weeks", createdAt: "t.created_at" },
  defaultSort: "name",
  filters: {
    status: { sql: "t.status = ?", schema: z.enum(["Active", "Inactive"]) },
    level: { sql: "t.level = ?", schema: z.enum(LEVELS) },
  },
  scope: portalScope({
    trainer: "t.id IN (SELECT course_id FROM batches WHERE trainer_id = ?)",
    student: "t.id IN (SELECT b.course_id FROM batches b JOIN enrollments e ON e.batch_id = b.id WHERE e.student_id = ?)",
  }),
  createSchema: z.object(fields),
  updateSchema: z.object(fields).partial(),
  map: (r) => ({ ...r, moduleCount: Number(r.moduleCount), topicCount: Number(r.topicCount), batchCount: Number(r.batchCount) }),
});
