import { Router } from "express";
import { authenticate, requireAdmin, requirePermission } from "../middleware/auth.js";
import { ok, created } from "../middleware/validate.js";
import { id } from "../validators/common.js";
import { crudRouter } from "./crudRouter.js";
import authRoutes from "./auth.routes.js";
import { students, staff } from "../services/people.service.js";
import { courses } from "../services/courses.service.js";
import { batches, enrollments } from "../services/batches.service.js";
import * as syllabus from "../services/syllabus.service.js";
import { roles, users, updateUser, unlockUser } from "../services/admin.service.js";
import { getLookups } from "../services/lookups.service.js";
import { query } from "../config/db.js";

const router = Router();

router.get("/health", async (_req, res) => {
  await query("SELECT 1");
  ok(res, { status: "ok", time: new Date().toISOString() });
});

router.use("/auth", authRoutes);

// Everything below needs a valid sign-in.
router.use(authenticate);

router.get("/lookups", async (req, res) => ok(res, await getLookups(req.actor, req.query.include)));

router.use("/students", crudRouter(students, "students"));
router.use("/staff", crudRouter(staff, "staff"));
router.use("/batches", crudRouter(batches, "batches"));
router.use("/enrollments", crudRouter(enrollments, "enrollment"));

// Courses + syllabus tree (syllabus writes need the Courses screen's edit rights, as before)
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

// Administrator only
const userRouter = Router();
userRouter.use(requireAdmin);
userRouter.patch("/:id", async (req, res) => ok(res, await updateUser(req.actor, id.parse(req.params.id), req.body)));
userRouter.post("/:id/unlock", async (req, res) => ok(res, await unlockUser(id.parse(req.params.id))));
const adminOnly = (resource) => {
  const r = Router();
  r.use(requireAdmin);
  // requireAdmin already passed, so the screen check inside crudRouter is satisfied by isAdmin.
  return crudRouter(resource, "dashboard", { router: r });
};
router.use("/roles", adminOnly(roles));
router.use("/users", crudRouter(users, "dashboard", { router: userRouter }));

export default router;
