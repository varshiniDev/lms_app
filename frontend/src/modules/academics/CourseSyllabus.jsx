// Course syllabus tree editor: modules (weeks) -> topics -> sub-topics. Add, rename, delete, reorder, import outline.
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowDown, ArrowLeft, ArrowUp, BookOpen, ChevronDown, ChevronRight, FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import api, { errMsg, fieldErrors, unwrap } from "../../services/api";
import { useFetch } from "../../hooks/useApi";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { can } from "../../lib/access";
import { Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, Spinner } from "../../components/ui/ui";
import { Modal } from "../../components/ui/Modal";
import { Field, Input, Textarea } from "../../components/ui/Form";

export function buildTree(rows = []) {
  const byParent = new Map();
  rows.forEach((r) => { const k = r.parentId ?? 0; if (!byParent.has(k)) byParent.set(k, []); byParent.get(k).push(r); });
  byParent.forEach((list) => list.sort((a, b) => a.position - b.position || a.id - b.id));
  const walk = (pid, prefix) => (byParent.get(pid) || []).map((n, i) => {
    const num = prefix ? `${prefix}.${i + 1}` : `${i + 1}`;
    return { ...n, num, children: walk(n.id, num) };
  });
  return walk(0, "");
}
const countLeaves = (n) => (n.children.length ? n.children.reduce((a, c) => a + countLeaves(c), 0) : 1);

export default function CourseSyllabus() {
  const { id } = useParams();
  const { user } = useAuth();
  const ui = useToast();
  const course = useFetch(`/courses/${id}`);
  const topics = useFetch(`/courses/${id}/syllabus`);
  const tree = useMemo(() => buildTree(topics.data), [topics.data]);
  const [open, setOpen] = useState({});
  const [edit, setEdit] = useState(null); // { mode, parentId?, node? }
  const [importing, setImporting] = useState(false);
  const mayAdd = can(user, "courses", "add");
  const mayEdit = can(user, "courses", "edit");
  const mayDelete = can(user, "courses", "delete");
  const allOpen = tree.length > 0 && tree.every((m) => open[m.id]);

  const move = async (node, siblings, dir) => {
    const i = siblings.findIndex((s) => s.id === node.id);
    const j = i + dir;
    if (j < 0 || j >= siblings.length) return;
    const ids = siblings.map((s) => s.id);
    [ids[i], ids[j]] = [ids[j], ids[i]];
    try { await api.post(`/courses/${id}/syllabus-reorder`, { parentId: node.parentId ?? null, orderedIds: ids }); topics.reload(); } catch (x) { ui.error(x); }
  };
  const remove = async (node) => {
    const ok = await ui.confirm({ title: `Delete "${node.title}"?`, text: node.children.length ? "Its topics and sub-topics are deleted too." : "This cannot be undone.", confirmText: "Delete", danger: true });
    if (!ok) return;
    try { await api.delete(`/courses/${id}/syllabus/${node.id}`); ui.success("Deleted."); topics.reload(); } catch (x) { ui.error(x); }
  };

  const Node = ({ node, siblings, depth }) => {
    const isOpen = depth > 0 || open[node.id];
    return (
      <li>
        <div className={`group flex items-center gap-2 rounded-xl px-2 py-2 hover:bg-slate-50 ${depth === 0 ? "bg-white" : ""}`}>
          {depth === 0 ? (
            <button onClick={() => setOpen((o) => ({ ...o, [node.id]: !o[node.id] }))} className="flex min-w-0 flex-1 items-center gap-2.5 text-left" aria-expanded={!!open[node.id]}>
              {open[node.id] ? <ChevronDown size={18} className="shrink-0 text-slate-400" /> : <ChevronRight size={18} className="shrink-0 text-slate-400" />}
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-800 text-xs font-bold text-white">{node.num}</span>
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{node.title}</span>
              <Badge tone="blue">{countLeaves(node)} topics</Badge>
            </button>
          ) : (
            <div className="flex min-w-0 flex-1 items-start gap-2.5" style={{ paddingLeft: depth * 22 }}>
              <span className={`mt-0.5 shrink-0 rounded-md px-1.5 py-0.5 text-[11px] font-bold ${depth === 1 ? "bg-accent-50 text-accent-700" : "bg-slate-100 text-slate-500"}`}>{node.num}</span>
              <span className={`min-w-0 flex-1 ${depth === 1 ? "font-medium text-slate-800" : "text-sm text-slate-600"}`}>{node.title}</span>
            </div>
          )}
          {(mayAdd || mayEdit || mayDelete) && (
            <div className="flex shrink-0 items-center opacity-100 transition sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
              {mayAdd && depth < 2 && <button className="icon-btn text-brand-600" title={depth === 0 ? "Add topic" : "Add sub-topic"} aria-label="Add child" onClick={() => setEdit({ mode: "create", parentId: node.id })}><Plus size={15} /></button>}
              {mayEdit && <button className="icon-btn text-slate-500" title="Move up" aria-label="Move up" onClick={() => move(node, siblings, -1)}><ArrowUp size={15} /></button>}
              {mayEdit && <button className="icon-btn text-slate-500" title="Move down" aria-label="Move down" onClick={() => move(node, siblings, 1)}><ArrowDown size={15} /></button>}
              {mayEdit && <button className="icon-btn text-slate-500" title="Rename" aria-label="Rename" onClick={() => setEdit({ mode: "edit", node })}><Pencil size={15} /></button>}
              {mayDelete && <button className="icon-btn text-red-500" title="Delete" aria-label="Delete" onClick={() => remove(node)}><Trash2 size={15} /></button>}
            </div>
          )}
        </div>
        {isOpen && node.children.length > 0 && <ul className={depth === 0 ? "mb-2 ml-3 border-l-2 border-brand-100 pl-2" : ""}>{node.children.map((c) => <Node key={c.id} node={c} siblings={node.children} depth={depth + 1} />)}</ul>}
      </li>
    );
  };

  if (course.error) return <ErrorState message={course.error} onRetry={course.reload} />;
  const c = course.data;
  const leaves = tree.reduce((a, m) => a + countLeaves(m), 0);

  return (
    <div className="page">
      <Link to="/courses" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} /> All courses</Link>
      <PageHeader title={c ? c.name : "Loading..."} subtitle={c ? `${c.code} · ${c.level} · ${c.durationWeeks} weeks` : ""} icon={BookOpen}
        actions={<>
          {tree.length > 0 && <button className="btn btn-ghost" onClick={() => setOpen(allOpen ? {} : Object.fromEntries(tree.map((m) => [m.id, true])))}>{allOpen ? "Collapse all" : "Expand all"}</button>}
          {mayEdit && <button className="btn btn-ghost" onClick={() => setImporting(true)}><FileUp size={16} /> Import outline</button>}
          {mayAdd && <button className="btn btn-accent" onClick={() => setEdit({ mode: "create", parentId: null })}><Plus size={16} /> Add module</button>}
        </>} />
      {c?.description && <p className="-mt-2 mb-5 max-w-3xl text-sm text-slate-600">{c.description}</p>}
      <Card className="p-3 sm:p-4">
        {topics.loading && !topics.data ? <div className="space-y-2">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
          : topics.error ? <ErrorState message={topics.error} onRetry={topics.reload} />
            : !tree.length ? <EmptyState icon={BookOpen} title="No syllabus yet" text="Add modules one by one, or paste a numbered outline with Import outline." />
              : <>
                <p className="mb-2 px-2 text-xs font-semibold uppercase tracking-wide text-slate-400">{tree.length} modules · {leaves} topics</p>
                <ul className="space-y-1">{tree.map((m) => <Node key={m.id} node={m} siblings={tree} depth={0} />)}</ul>
              </>}
      </Card>
      {edit && <TopicModal courseId={id} edit={edit} onClose={() => setEdit(null)} onSaved={(saved) => { setEdit(null); if (saved?.parentId) setOpen((o) => ({ ...o, [saved.parentId]: true })); topics.reload(); }} />}
      {importing && <ImportModal courseId={id} hasTopics={tree.length > 0} onClose={() => setImporting(false)} onDone={() => { setImporting(false); topics.reload(); }} />}
    </div>
  );
}

function TopicModal({ courseId, edit, onClose, onSaved }) {
  const ui = useToast();
  const [v, setV] = useState({ title: edit.node?.title || "", description: edit.node?.description || "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try {
      const body = { title: v.title, description: v.description };
      const saved = unwrap(edit.mode === "create" ? await api.post(`/courses/${courseId}/syllabus`, { ...body, parentId: edit.parentId }) : await api.patch(`/courses/${courseId}/syllabus/${edit.node.id}`, body));
      ui.success("Saved."); onSaved({ ...saved, parentId: edit.parentId });
    } catch (x) { setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={edit.mode === "edit" ? "Rename" : edit.parentId ? "Add topic" : "Add module"}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner size={16} />} Save</button></>}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <Field label="Title" required error={errors.title} htmlFor="t-title"><Input id="t-title" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} error={errors.title} placeholder={edit.parentId ? "e.g. Functions and scope" : "e.g. Week 1 - Python Foundations"} /></Field>
        <Field label="Description (optional)" htmlFor="t-desc"><Textarea id="t-desc" rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ImportModal({ courseId, hasTopics, onClose, onDone }) {
  const ui = useToast();
  const [text, setText] = useState("");
  const [mode, setMode] = useState("append");
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (mode === "replace" && hasTopics && !(await ui.confirm({ title: "Replace the whole syllabus?", text: "All current modules and topics are deleted first.", confirmText: "Replace", danger: true }))) return;
    setBusy(true);
    try { const r = unwrap(await api.post(`/courses/${courseId}/syllabus-import`, { text, mode })); ui.success(`Imported ${r.modules} modules and ${r.topics} topics${r.skipped ? ` (${r.skipped} lines skipped)` : ""}.`); onDone(); } catch (x) { ui.error(x); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Import syllabus outline" size="lg"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={run} disabled={busy || !text.trim()}>{busy && <Spinner size={16} />} Import</button></>}>
      <p className="mb-3 text-sm text-slate-600">Paste a numbered outline. Lines like <code className="chip">1. Module</code>, <code className="chip">1.1 Topic</code> and <code className="chip">1.1.1 Sub-topic</code> are recognised; other lines are skipped.</p>
      <Textarea rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder={"1. Week 1 - Python Foundations\n1.1 Setup and first programs\n1.1.1 Installing Python\n1.2 Variables and data types\n2. Week 2 - Functions"} className="font-mono text-xs" />
      <div className="mt-3 flex gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="radio" checked={mode === "append"} onChange={() => setMode("append")} className="accent-brand-700" /> Add after existing modules</label>
        <label className="flex items-center gap-2"><input type="radio" checked={mode === "replace"} onChange={() => setMode("replace")} className="accent-brand-700" /> Replace everything</label>
      </div>
    </Modal>
  );
}
