// Syllabus tree helpers. Topics arrive flat from the API (parentId + position); numbering 1 / 1.1 / 1.2 is derived from the order.
export function buildTree(topics) {
  const by = new Map(topics.map((t) => [t.id, { ...t, children: [] }])); const roots = [];
  by.forEach((n) => { const p = n.parentId && by.get(n.parentId); (p ? p.children : roots).push(n); });
  const sort = (a) => { a.sort((x, y) => x.position - y.position || x.id - y.id); a.forEach((n) => sort(n.children)); };
  const number = (list, prefix, depth) => list.forEach((n, i) => { n.num = prefix ? `${prefix}.${i + 1}` : `${i + 1}`; n.depth = depth; number(n.children, n.num, depth + 1); });
  sort(roots); number(roots, "", 0); return roots;
}
export const leaves = (n) => (n.children.length ? n.children.flatMap(leaves) : [n]);   // closable items = nodes without children
export const allLeaves = (roots) => roots.flatMap(leaves);
export const flatten = (roots) => roots.flatMap((n) => [n, ...flatten(n.children)]);
export function progress(roots, closedIds) { const ls = allLeaves(roots); const done = ls.filter((l) => closedIds.has(l.id)).length; return { done, total: ls.length, pct: ls.length ? Math.round((done / ls.length) * 100) : 0 }; }
export const nodeProgress = (n, closedIds) => { const ls = leaves(n); const done = ls.filter((l) => closedIds.has(l.id)).length; return { done, total: ls.length, pct: ls.length ? Math.round((done / ls.length) * 100) : 0 }; };
export function batchProgress(db, b) {
  const roots = buildTree(db.topics.filter((t) => t.courseId === b.courseId));
  return progress(roots, new Set(db.closures.filter((c) => c.batchId === b.id).map((c) => c.topicId)));
}
