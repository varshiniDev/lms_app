// Parse req.body / req.query / req.params with a Zod schema; invalid input becomes a 400 with field details.
export const parseBody = (schema, req) => schema.parse(req.body ?? {});
export const parseQuery = (schema, req) => schema.parse(req.query ?? {});

/** Express wraps async handlers in v5, so thrown errors reach the error handler. */
export const ok = (res, data, meta) => res.json(meta ? { data, meta } : { data });
export const created = (res, data) => res.status(201).json({ data });
