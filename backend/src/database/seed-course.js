// Loads the academy's course catalogue (course + syllabus tree) from src/database/seeds/courses/*.txt.
// Usage: npm run db:seed-courses                 (all course files)
//        node src/database/seed-course.js FILE... (only the given files)
//
// File format: "@code:", "@name:", "@level:", "@weeks:", "@description:" header lines, then an indented
// outline (2 spaces per level): module (week) -> topic -> sub-topic. Numbering 1 / 1.1 / 1.1.1 is generated.
// Safe to re-run: a course is matched by its code; its details are updated and its syllabus replaced,
// unless a batch has already closed topics of it in class (then that course is skipped, never overwritten).
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { queryOne, closePool } from "../config/db.js";
import { loadActor } from "../services/actor.service.js";
import { courses } from "../services/courses.service.js";
import { importOutline } from "../services/syllabus.service.js";

const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "seeds/courses");

export function parseCourseFile(text) {
  const meta = {};
  const lines = [];
  const counters = [];
  for (const raw of text.split(/\r?\n/)) {
    const m = raw.match(/^@(\w+):\s*(.*)$/);
    if (m) { meta[m[1]] = m[2].trim(); continue; }
    if (!raw.trim()) continue;
    const indent = raw.match(/^ */)[0].length;
    if (indent % 2) throw new Error(`Indent must be a multiple of 2 spaces: "${raw}"`);
    const depth = indent / 2;
    if (depth > counters.length) throw new Error(`Skipped a level at: "${raw}"`);
    counters.length = depth + 1;
    counters[depth] = (counters[depth] || 0) + 1;
    const num = counters.join(".");
    lines.push(depth === 0 ? `${num}. ${raw.trim()}` : `${num} ${raw.trim()}`);
  }
  for (const k of ["code", "name"]) if (!meta[k]) throw new Error(`Missing @${k}`);
  return { meta, outline: lines.join("\n") };
}

export async function seedCourses({ log = console.log, files: only } = {}) {
  const admin = await queryOne("SELECT u.id FROM users u JOIN roles r ON r.id = u.role_id WHERE r.kind = 'admin' AND u.is_active = 1 ORDER BY u.id LIMIT 1");
  if (!admin) throw new Error("No active administrator. Run npm run db:bootstrap first.");
  const actor = await loadActor(admin.id);
  const files = only?.length ? only : fs.readdirSync(dir).filter((f) => f.endsWith(".txt")).sort().map((f) => path.join(dir, f));

  for (const file of files) {
    const { meta, outline } = parseCourseFile(fs.readFileSync(file, "utf8"));
    const details = {
      name: meta.name, description: meta.description || null,
      durationWeeks: Number(meta.weeks || 12), level: meta.level || "Beginner",
    };
    let course = await queryOne("SELECT id FROM courses WHERE code = ?", [meta.code]);
    if (course) {
      const used = await queryOne("SELECT COUNT(*) AS n FROM topic_closures tc JOIN syllabus_topics t ON t.id = tc.topic_id WHERE t.course_id = ?", [course.id]);
      if (Number(used.n) > 0) { log(`SKIPPED ${meta.code}: topics already covered in classes; edit this syllabus in the app.`); continue; }
      await courses.update(actor, course.id, details); // fee and status set in the app are kept
    } else {
      course = await courses.create(actor, { code: meta.code, ...details, fee: 0 });
    }
    const r = await importOutline(actor, course.id, { text: outline, mode: "replace" });
    log(`${meta.code.padEnd(7)} ${meta.name}: ${r.modules} weeks, ${r.topics} topics and sub-topics${r.skipped ? `, ${r.skipped} lines skipped` : ""}`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  seedCourses({ files: process.argv.slice(2) }).catch((e) => { console.error(e.message); process.exitCode = 1; }).finally(() => closePool());
}
