import { Router } from "express";
import { authenticate, requireAdmin, requirePermission } from "../middleware/auth.js";
import { ok, created } from "../middleware/validate.js";
import { id } from "../validators/common.js";
import { notFound } from "../utils/errors.js";
import { crudRouter } from "./crudRouter.js";
import authRoutes from "./auth.routes.js";
import { students, staff } from "../services/people.service.js";
import { courses } from "../services/courses.service.js";
import { batches, enrollments } from "../services/batches.service.js";
import * as syllabus from "../services/syllabus.service.js";
import { roles, users, updateUser, unlockUser } from "../services/admin.service.js";
import { getLookups } from "../services/lookups.service.js";
import * as classday from "../services/classdays.service.js";
import { recordings, playRecording, recordingViewers } from "../services/recordings.service.js";
import * as learning from "../services/learning.service.js";
import * as finance from "../services/finance.service.js";
import { announcements } from "../services/announcements.service.js";
import { getAcademy, saveAcademy } from "../services/settings.service.js";
import { dashboard, monitoring, studentTimeline } from "../services/insights.service.js";
import { listReports, runReport } from "../services/reports.service.js";
import { singleUpload, discardUpload, sendStored, avatarUpload, AVATAR_DIR, AVATAR_NAME_RE } from "../utils/uploads.js";
import { setAvatar, clearAvatar } from "../services/avatar.service.js";
import path from "node:path";
import fs from "node:fs";
import { query } from "../config/db.js";
import { env } from "../config/env.js";

const router = Router();
const pid = (req, name = "id") => id.parse(req.params[name]);

router.get("/health", async (_req, res) => {
  await query("SELECT 1");
  ok(res, { status: "ok", time: new Date().toISOString() });
});

router.use("/auth", authRoutes);

// Public: anyone can check a certificate with the code printed on it.
router.get("/public/certificates/:code", async (req, res) => ok(res, await finance.verifyCertificate(req.params.code)));
router.get("/public/academy", async (_req, res) => {
  const a = await getAcademy();
  ok(res, { name: a.name, tagline: a.tagline, website: a.website });
});
// Public: names of active programmes (shown on the sign-in page). No prices or internal data.
router.get("/public/courses", async (_req, res) => {
  ok(res, await query("SELECT code, name, duration_weeks AS durationWeeks FROM courses WHERE status = 'Active' ORDER BY id LIMIT 50"));
});

// Public: profile pictures (random 32-hex file names, so they cannot be listed or guessed).
router.get("/public/avatars/:file", (req, res, next) => {
  const name = String(req.params.file);
  const full = path.join(AVATAR_DIR(), name);
  if (!AVATAR_NAME_RE.test(name) || !fs.existsSync(full)) return next(notFound("Picture"));
  res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
  res.setHeader("X-Content-Type-Options", "nosniff");
  return res.sendFile(full, { dotfiles: "allow" });
});

// Everything below needs a valid sign-in.
router.use(authenticate);

// My profile picture
router.put("/me/avatar", avatarUpload, async (req, res) => ok(res, await setAvatar(req.actor.id, req.file)));
router.delete("/me/avatar", async (req, res) => ok(res, await clearAvatar(req.actor.id)));

router.get("/lookups", async (req, res) => ok(res, await getLookups(req.actor, req.query.include)));
router.get("/dashboard", requirePermission("dashboard", "view"), async (req, res) => ok(res, await dashboard(req.actor)));
router.get("/settings/academy", async (_req, res) => ok(res, await getAcademy()));
router.put("/settings/academy", requireAdmin, async (req, res) => ok(res, await saveAcademy(req.actor, req.body)));
router.get("/settings/uploads", async (_req, res) => ok(res, { maxUploadMb: env.MAX_UPLOAD_MB }));

router.use("/students", crudRouter(students, "students"));
router.use("/staff", crudRouter(staff, "staff"));
router.use("/enrollments", crudRouter(enrollments, "enrollment"));

// Batches + per-batch progress / timeline / monitoring
const batchRouter = Router();
batchRouter.get("/:id/progress", requirePermission("syllabus", "view"), async (req, res) => ok(res, await classday.batchProgress(req.actor, pid(req))));
batchRouter.get("/:id/timeline", requirePermission("schedule", "view"), async (req, res) => ok(res, await studentTimeline(req.actor, { batchId: pid(req), studentId: req.query.studentId })));
batchRouter.get("/:id/class-on/:date", requirePermission("schedule", "view"), async (req, res) => ok(res, await classday.classDayOn(req.actor, pid(req), req.params.date)));
router.use("/batches", crudRouter(batches, "batches", { router: batchRouter }));

// Courses + syllabus tree (syllabus writes need the Courses screen's rights, as before)
const courseRouter = Router();
const cid = (req) => id.parse(req.params.courseId);
const tid = (req) => id.parse(req.params.topicId);
courseRouter.get("/:courseId/syllabus", requirePermission("courses", "view"), async (req, res) => ok(res, await syllabus.listTopics(req.actor, cid(req))));
courseRouter.post("/:courseId/syllabus", requirePermission("courses", "add"), async (req, res) => created(res, await syllabus.createTopic(req.actor, cid(req), req.body)));
courseRouter.patch("/:courseId/syllabus/:topicId", requirePermission("courses", "edit"), async (req, res) => ok(res, await syllabus.updateTopic(req.actor, cid(req), tid(req), req.body)));
courseRouter.delete("/:courseId/syllabus/:topicId", requirePermission("courses", "delete"), async (req, res) => ok(res, await syllabus.deleteTopic(req.actor, cid(req), tid(req))));
courseRouter.post("/:courseId/syllabus-reorder", requirePermission("courses", "edit"), async (req, res) => ok(res, await syllabus.reorder(req.actor, cid(req), req.body)));
courseRouter.post("/:courseId/syllabus-import", requirePermission("courses", "edit"), async (req, res) => ok(res, await syllabus.importOutline(req.actor, cid(req), req.body)));
router.use("/courses", crudRouter(courses, "courses", { router: courseRouter }));

// Class days (schedule) and what happens in each class
router.get("/live/today", requirePermission("schedule", "view"), async (req, res) => ok(res, await classday.todaysClasses(req.actor, { date: req.query.date })));
router.get("/live/upcoming", requirePermission("schedule", "view"), async (req, res) => ok(res, await classday.upcomingClasses(req.actor, Math.min(Number(req.query.days) || 7, 31))));
const classRouter = Router();
classRouter.get("/:id/detail", requirePermission("schedule", "view"), async (req, res) => ok(res, await classday.getClassDay(req.actor, pid(req))));
classRouter.put("/:id/attendance", requirePermission("attendance", "add"), async (req, res) => ok(res, await classday.saveAttendance(req.actor, pid(req), req.body)));
classRouter.put("/:id/topics", requirePermission("syllabus", "add"), async (req, res) => ok(res, await classday.saveTopics(req.actor, pid(req), req.body)));
classRouter.put("/:id/notes", requirePermission("notes", "edit"), async (req, res) => ok(res, await classday.saveNotes(req.actor, pid(req), req.body)));
router.use("/class-days", crudRouter(classday.classDays, "schedule", { router: classRouter }));

// Recordings
const recRouter = Router();
recRouter.get("/:id/play", requirePermission("recordings", "view"), async (req, res) => ok(res, await playRecording(req.actor, pid(req))));
recRouter.get("/:id/viewers", requirePermission("recordings", "edit"), async (req, res) => ok(res, await recordingViewers(req.actor, pid(req))));
router.use("/recordings", crudRouter(recordings, "recordings", { router: recRouter }));

// Study materials (multipart: optional "file" + fields, or JSON with a link)
const matRouter = Router();
const withUpload = (folder, handler) => [singleUpload(folder), async (req, res) => {
  try { await handler(req, res); } catch (err) { discardUpload(req); throw err; }
}];
matRouter.post("/", requirePermission("materials", "add"), ...withUpload("materials", async (req, res) => created(res, await learning.materials.create(req.actor, req.body, req.file))));
matRouter.patch("/:id", requirePermission("materials", "edit"), ...withUpload("materials", async (req, res) => ok(res, await learning.materials.update(req.actor, pid(req), req.body, req.file))));
matRouter.get("/:id/file", requirePermission("materials", "view"), async (req, res) => {
  const f = await learning.materialFile(req.actor, pid(req));
  sendStored(res, f.filePath, f.originalName);
});
router.use("/materials", crudRouter(learning.materials, "materials", { router: matRouter }));

// Assignments + submissions
const asgRouter = Router();
asgRouter.get("/:id/submissions", requirePermission("assignments", "view"), async (req, res) => ok(res, await learning.listSubmissions(req.actor, pid(req))));
asgRouter.post("/:id/submit", requirePermission("assignments", "view"), ...withUpload("submissions", async (req, res) => ok(res, await learning.submitAssignment(req.actor, pid(req), req.body, req.file))));
asgRouter.put("/:id/submissions/:studentId", requirePermission("assignments", "edit"), async (req, res) => ok(res, await learning.gradeSubmission(req.actor, pid(req), pid(req, "studentId"), req.body)));
asgRouter.delete("/:id/submissions/:studentId", requirePermission("assignments", "delete"), async (req, res) => ok(res, await learning.deleteSubmission(req.actor, pid(req), pid(req, "studentId"))));
router.use("/assignments", crudRouter(learning.assignments, "assignments", { router: asgRouter }));
router.get("/submissions/:id/file", async (req, res) => {
  const f = await learning.submissionFile(req.actor, pid(req));
  sendStored(res, f.filePath, f.originalName);
});

// Assessments + results
const assRouter = Router();
assRouter.get("/:id/results", requirePermission("assessments", "view"), async (req, res) => ok(res, await learning.listResults(req.actor, pid(req))));
assRouter.put("/:id/results", requirePermission("assessments", "edit"), async (req, res) => ok(res, await learning.saveResults(req.actor, pid(req), req.body)));
router.use("/assessments", crudRouter(learning.assessments, "assessments", { router: assRouter }));

// Fees, payments, certificates
const feeRouter = Router();
feeRouter.post("/:id/payments", requirePermission("fees", "add"), async (req, res) => created(res, await finance.addPayment(req.actor, pid(req), req.body)));
router.use("/fees", crudRouter(finance.fees, "fees", { router: feeRouter }));
const payRouter = Router();
payRouter.get("/:id/receipt", requirePermission("fees", "view"), async (req, res) => ok(res, await finance.receipt(req.actor, pid(req))));
payRouter.delete("/:id", requirePermission("fees", "delete"), async (req, res) => ok(res, await finance.deletePayment(req.actor, pid(req))));
router.use("/payments", crudRouter(finance.payments, "fees", { router: payRouter, readOnly: true }));
const certRouter = Router();
certRouter.get("/:id/document", requirePermission("certificates", "view"), async (req, res) => ok(res, await finance.certificateDocument(req.actor, pid(req))));
router.use("/certificates", crudRouter(finance.certificates, "certificates", { router: certRouter }));

router.use("/announcements", crudRouter(announcements, "announcements"));

// Monitoring and reports
router.get("/monitoring", requirePermission("monitoring", "view"), async (req, res) => ok(res, await monitoring(req.actor, { batchId: req.query.batchId })));
router.get("/reports", requirePermission("reports", "view"), async (req, res) => ok(res, listReports(req.actor)));
router.get("/reports/:reportId", requirePermission("reports", "view"), async (req, res) => ok(res, await runReport(req.actor, req.params.reportId, req.query)));

// Administrator only
const userRouter = Router();
userRouter.use(requireAdmin);
userRouter.patch("/:id", async (req, res) => ok(res, await updateUser(req.actor, pid(req), req.body)));
userRouter.post("/:id/unlock", async (req, res) => ok(res, await unlockUser(pid(req))));
userRouter.put("/:id/avatar", avatarUpload, async (req, res) => ok(res, await setAvatar(pid(req), req.file)));
userRouter.delete("/:id/avatar", async (req, res) => ok(res, await clearAvatar(pid(req))));
const adminOnly = (resource) => {
  const r = Router();
  r.use(requireAdmin);
  // requireAdmin already passed, so the screen check inside crudRouter is satisfied by isAdmin.
  return crudRouter(resource, "dashboard", { router: r });
};
router.use("/roles", adminOnly(roles));
router.use("/users", crudRouter(users, "dashboard", { router: userRouter }));

export default router;
