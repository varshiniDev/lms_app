import { Router } from "express";
import { requirePermission } from "../middleware/auth.js";
import { ok, created } from "../middleware/validate.js";
import { id as idSchema } from "../validators/common.js";

/** Standard REST routes for a resource, guarded by screen permissions:
 *  GET / (list) · GET /:id · POST / · PATCH /:id · DELETE /:id */
export function crudRouter(resource, screen, { readOnly = false, router = Router() } = {}) {
  const pid = (req) => idSchema.parse(req.params.id);
  router.get("/", requirePermission(screen, "view"), async (req, res) => {
    const { rows, meta } = await resource.list(req.actor, req.query);
    ok(res, rows, meta);
  });
  router.get("/:id", requirePermission(screen, "view"), async (req, res) => ok(res, await resource.get(req.actor, pid(req))));
  if (!readOnly) {
    router.post("/", requirePermission(screen, "add"), async (req, res) => created(res, await resource.create(req.actor, req.body)));
    router.patch("/:id", requirePermission(screen, "edit"), async (req, res) => ok(res, await resource.update(req.actor, pid(req), req.body)));
    router.delete("/:id", requirePermission(screen, "delete"), async (req, res) => ok(res, await resource.remove(req.actor, pid(req))));
  }
  return router;
}
