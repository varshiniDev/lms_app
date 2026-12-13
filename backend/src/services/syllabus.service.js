// Course syllabus tree: modules (parent NULL) -> topics -> sub-topics. Numbering (1, 1.1, 1.1.1) comes from position.
import { z } from "zod";
import { query, queryOne, tx } from "../config/db.js";
import { camelRows, camelRow } from "../utils/case.js";
import { badRequest, notFound, validationError } from "../utils/errors.js";
import { requiredText, optionalText, optionalId, id } from "../validators/common.js";
import { courses } from "./courses.service.js";

const TOPIC_RE = /^\s*(\d+(?:\.\d+)+)[.)]?\s+(.+?)\s*$/; // 1.1 Title / 2.3.1 Title
const MODULE_RE = /^\s*(\d+)[.)]\s*(.+?)\s*$/; //           1. Title
const COUNT_RE = /^\s*\d+\s+topics?\s*$/i; //               "12 topics" lines are ignored
const MAX_LINES = 3000;

/** "1. Module" / "1.1 Topic" / "1.1.1 Sub-topic" lines -> [{ depth, title }]; anything else is counted as skipped. */
export function parseOutline(text) {
  const items = [];
  let skipped = 0;
  for (const line of String(text).split(/\r?\n/)) {
    if (!line.trim() || COUNT_RE.test(line)) continue;
    const t = TOPIC_RE.exec(line);
    if (t) { items.push({ depth: t[1].split(".").length - 1, title: t[2] }); continue; }
    const m = MODULE_RE.exec(line);
    if (m) { items.push({ depth: 0, title: m[2] }); continue; }
    skipped += 1;
  }
  return { items, skipped };
}

/** The course must be visible to this login (trainers/students: only their own courses). */
async function visibleCourse(actor, courseId, conn) {
  const row = await courses.fetchRow(courseId, actor, conn);
  if (!row) throw notFound("Course");
  return row;
}

export async function listTopics(actor, courseId) {
  await visibleCourse(actor, courseId);
  return camelRows(await query("SELECT id, course_id, parent_id, position, title, planned_minutes, description FROM syllabus_topics WHERE course_id = ? ORDER BY parent_id IS NOT NULL, parent_id, position, id", [courseId]));
}

const topicFields = { title: requiredText(250, "Title"), plannedMinutes: z.coerce.number().int().min(0).max(10000).optional(), description: optionalText(5000) };
const createTopicSchema = z.object({ ...topicFields, parentId: optionalId });
const updateTopicSchema = z.object(topicFields).partial();

export async function createTopic(actor, courseId, body) {
  const d = createTopicSchema.parse(body ?? {});
  return tx(async (conn) => {
    await visibleCourse(actor, courseId, conn);
    if (d.parentId) {
      const p = await queryOne("SELECT course_id FROM syllabus_topics WHERE id = ?", [d.parentId], conn);
      if (!p || p.course_id !== courseId) throw validationError([{ field: "parentId", message: "The parent item is not part of this course." }]);
    }
    const { next } = await queryOne("SELECT COALESCE(MAX(position) + 1, 0) AS next FROM syllabus_topics WHERE course_id = ? AND parent_id <=> ?", [courseId, d.parentId ?? null], conn);
    const r = await query("INSERT INTO syllabus_topics (course_id, parent_id, position, title, planned_minutes, description) VALUES (?, ?, ?, ?, ?, ?)",
      [courseId, d.parentId ?? null, next, d.title, d.plannedMinutes ?? 0, d.description ?? null], conn);
    return camelRow(await queryOne("SELECT * FROM syllabus_topics WHERE id = ?", [r.insertId], conn));
  });
}

async function topicOf(actor, courseId, topicId, conn) {
  await visibleCourse(actor, courseId, conn);
  const t = await queryOne("SELECT * FROM syllabus_topics WHERE id = ? AND course_id = ?", [topicId, courseId], conn);
  if (!t) throw notFound("Syllabus item");
  return t;
}

export async function updateTopic(actor, courseId, topicId, body) {
  const d = updateTopicSchema.parse(body ?? {});
  return tx(async (conn) => {
    await topicOf(actor, courseId, topicId, conn);
    const sets = []; const vals = [];
    if (d.title !== undefined) { sets.push("title = ?"); vals.push(d.title); }
    if (d.plannedMinutes !== undefined) { sets.push("planned_minutes = ?"); vals.push(d.plannedMinutes); }
    if (d.description !== undefined) { sets.push("description = ?"); vals.push(d.description); }
    if (!sets.length) throw badRequest("Nothing to update.");
    await query(`UPDATE syllabus_topics SET ${sets.join(", ")} WHERE id = ?`, [...vals, topicId], conn);
    return camelRow(await queryOne("SELECT * FROM syllabus_topics WHERE id = ?", [topicId], conn));
  });
}

/** Deletes the item, its sub-items and their closure history (database cascades). */
export async function deleteTopic(actor, courseId, topicId) {
  return tx(async (conn) => {
    await topicOf(actor, courseId, topicId, conn);
    await query("DELETE FROM syllabus_topics WHERE id = ?", [topicId], conn);
    return { id: topicId, deleted: true };
  });
}

const reorderSchema = z.object({ parentId: optionalId, orderedIds: z.array(id).min(1).max(500) });
/** Set the order of all children of one parent (or of the modules when parentId is null). */
export async function reorder(actor, courseId, body) {
  const { parentId = null, orderedIds } = reorderSchema.parse(body ?? {});
  return tx(async (conn) => {
    await visibleCourse(actor, courseId, conn);
    const siblings = (await query("SELECT id FROM syllabus_topics WHERE course_id = ? AND parent_id <=> ?", [courseId, parentId], conn)).map((r) => r.id);
    if (siblings.length !== orderedIds.length || !orderedIds.every((x) => siblings.includes(x))) {
      throw badRequest("The list must contain exactly the items under this parent.");
    }
    for (const [pos, tid] of orderedIds.entries()) await query("UPDATE syllabus_topics SET position = ? WHERE id = ?", [pos, tid], conn);
    return { reordered: orderedIds.length };
  });
}

const importSchema = z.object({ text: z.string().min(1, "Paste the outline").max(200_000), mode: z.enum(["append", "replace"]).default("append") });
/** Paste a numbered outline and the whole tree is created in one transaction. mode=replace clears the old tree first. */
export async function importOutline(actor, courseId, body) {
  const { text, mode } = importSchema.parse(body ?? {});
  const { items, skipped: skippedLines } = parseOutline(text);
  if (!items.length) throw badRequest("No numbered lines found. Use '1. Module name' and '1.1 Topic name'.");
  if (items.length > MAX_LINES) throw badRequest(`An outline can have at most ${MAX_LINES} items.`);
  return tx(async (conn) => {
    await visibleCourse(actor, courseId, conn);
    if (mode === "replace") await query("DELETE FROM syllabus_topics WHERE course_id = ? AND parent_id IS NULL", [courseId], conn);
    const { base } = await queryOne("SELECT COALESCE(MAX(position) + 1, 0) AS base FROM syllabus_topics WHERE course_id = ? AND parent_id IS NULL", [courseId], conn);
    const last = new Map(); const counter = new Map();
    let modules = 0; let topics = 0; let skipped = skippedLines;
    for (const { depth, title } of items) {
      const parent = depth ? last.get(depth - 1) : null;
      if (depth && !parent) { skipped += 1; continue; }
      const key = parent ?? "root";
      const pos = counter.has(key) ? counter.get(key) : key === "root" ? base : 0;
      counter.set(key, pos + 1);
      const r = await query("INSERT INTO syllabus_topics (course_id, parent_id, position, title) VALUES (?, ?, ?, ?)", [courseId, parent ?? null, pos, title.slice(0, 250)], conn);
      last.set(depth, r.insertId);
      for (const k of [...last.keys()]) if (k > depth) last.delete(k);
      if (depth === 0) modules += 1; else topics += 1;
    }
    return { modules, topics, skipped };
  });
}
