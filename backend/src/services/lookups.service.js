// Small id/name lists for dropdowns. Readable by every login, but limited to what that login may see and
// to non-sensitive fields only (no phone numbers or emails) - fixes the old "lookup" data exposure.
import { z } from "zod";
import { query } from "../config/db.js";
import { camelRows } from "../utils/case.js";
import { students, staff } from "./people.service.js";
import { courses } from "./courses.service.js";
import { batches } from "./batches.service.js";

const KINDS = ["students", "trainers", "staff", "courses", "batches", "roles"];
const MAX = 2000;

async function scopedList(resource, actor, cols, extraWhere = "", order = "t.name") {
  const { where, params } = resource.scoped(actor);
  if (extraWhere) where.push(extraWhere);
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const from = resource.cfg.from || `${resource.cfg.table} t`;
  return camelRows(await query(`SELECT ${cols} FROM ${from} ${w} ORDER BY ${order} LIMIT ${MAX}`, params));
}

const loaders = {
  students: (a) => scopedList(students, a, "t.id, t.name, t.student_code, t.status"),
  staff: (a) => scopedList(staff, a, "t.id, t.name, t.staff_code, t.designation, t.is_trainer, t.status"),
  trainers: (a) => scopedList(staff, a, "t.id, t.name, t.staff_code", "t.is_trainer = 1 AND t.status = 'Active'"),
  courses: (a) => scopedList(courses, a, "t.id, t.name, t.code, t.fee, t.status"),
  batches: (a) => scopedList(batches, a, "t.id, t.name, t.course_id, t.status, t.mode, t.capacity", "", "t.start_date DESC"),
  roles: async (a) => (a.isAdmin ? camelRows(await query("SELECT id, name, kind, is_system FROM roles ORDER BY id")) : []),
};

export async function getLookups(actor, rawInclude) {
  const include = z.string().max(200).optional().parse(rawInclude);
  const wanted = include ? include.split(",").map((s) => s.trim()).filter((k) => KINDS.includes(k)) : KINDS;
  const out = {};
  for (const k of wanted) out[k] = await loaders[k](actor);
  return out;
}
