// Announcements. Staff with the Announcements screen manage them; everyone else sees only what is
// live today and meant for them (audience + batch).
import { z } from "zod";
import { createResource } from "./crud.js";
import { visibleBatch } from "./access.js";
import { can } from "./actor.service.js";
import { todayLocal } from "../utils/dates.js";
import { validationError } from "../utils/errors.js";
import { id, optionalId, requiredText, optionalDate } from "../validators/common.js";

const AUDIENCE = ["Everyone", "Students", "Staff"];

const fields = {
  title: requiredText(200, "Title"),
  message: requiredText(10000, "Message"),
  audience: z.enum(AUDIENCE).optional(),
  batchId: optionalId,
  publishOn: optionalDate,
  expiresOn: optionalDate,
  status: z.enum(["Active", "Closed"]).optional(),
};

const LIVE = "t.status = 'Active' AND t.publish_on <= ? AND (t.expires_on IS NULL OR t.expires_on >= ?)";

export const announcements = createResource({
  table: "announcements",
  label: "Announcement",
  from: "announcements t LEFT JOIN batches b ON b.id = t.batch_id LEFT JOIN users u ON u.id = t.created_by",
  columns: "t.*, b.name AS batch_name, u.full_name AS created_by_name",
  searchable: ["t.title", "t.message", "b.name"],
  sortable: { publishOn: "t.publish_on", title: "t.title", status: "t.status", createdAt: "t.created_at" },
  defaultSort: "-publishOn",
  filters: {
    status: { sql: "t.status = ?", schema: z.enum(["Active", "Closed"]) },
    audience: { sql: "t.audience = ?", schema: z.enum(AUDIENCE) },
    batchId: { sql: "t.batch_id = ?", schema: id },
    live: { sql: LIVE, schema: z.literal("true"), params: () => [todayLocal(), todayLocal()] },
  },
  scope(actor) {
    const today = todayLocal();
    if (actor.kind === "student") {
      return {
        sql: `${LIVE} AND t.audience IN ('Everyone','Students') AND (t.batch_id IS NULL OR t.batch_id IN (SELECT batch_id FROM enrollments WHERE student_id = ? AND status = 'Active'))`,
        params: [today, today, actor.studentId],
      };
    }
    if (actor.kind === "trainer") {
      // general staff notices, plus anything posted to the trainer's own batches
      return {
        sql: `${LIVE} AND ((t.batch_id IS NULL AND t.audience IN ('Everyone','Staff')) OR t.batch_id IN (SELECT id FROM batches WHERE trainer_id = ?))`,
        params: [today, today, actor.staffId],
      };
    }
    if (!can(actor, "announcements", "add")) {
      return { sql: `${LIVE} AND t.audience IN ('Everyone','Staff')`, params: [today, today] };
    }
    return null;
  },
  createSchema: z.object(fields),
  updateSchema: z.object(fields).partial(),
  async prepareCreate(d, actor, conn) {
    const out = { audience: "Everyone", status: "Active", ...d, publishOn: d.publishOn || todayLocal(), createdBy: actor.id };
    await check(out, actor, conn);
    return out;
  },
  async prepareUpdate(d, existing, actor, conn) {
    await check({ ...existing, ...d }, actor, conn);
    return d;
  },
});

async function check(d, actor, conn) {
  if (d.expiresOn && d.expiresOn < d.publishOn) throw validationError([{ field: "expiresOn", message: "The end date cannot be before the publish date." }]);
  if (d.batchId) await visibleBatch(actor, d.batchId, conn).catch(() => { throw validationError([{ field: "batchId", message: "Choose a valid batch." }]); });
}
