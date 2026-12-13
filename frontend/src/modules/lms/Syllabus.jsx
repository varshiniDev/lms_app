import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Plus, ClipboardPaste, ListTree, Layers, Clock } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import StatCard from "../../components/common/StatCard";
import ExportMenu from "../../components/common/ExportMenu";
import Modal from "../../components/common/Modal";
import FormFields from "../../components/common/FormFields";
import SyllabusTree from "../../components/lms/SyllabusTree";
import SyllabusImportModal from "./SyllabusImportModal";
import { useDb } from "../../hooks/useDb";
import { insert, update, remove, refresh } from "../../services/store";
import { errMsg } from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { can } from "../../lib/access";
import { allLeaves, buildTree, flatten } from "../../lib/syllabus";

// Course syllabus as a tree. Admin: add / edit / delete / reorder / paste an outline. Everyone else: read-only.
export default function Syllabus() {
  const { id } = useParams(); const cid = Number(id); const db = useDb(); const toast = useToast(); const { user } = useAuth();
  const course = db.courses.find((c) => c.id === cid); const canEdit = can(user, "courses", "edit");
  const roots = buildTree(db.topics.filter((t) => t.courseId === cid)); const [modal, setModal] = useState(null); const [v, setV] = useState({}); const [busy, setBusy] = useState(false); const [imp, setImp] = useState(false);
  if (!course) return <p className="p-10 text-center text-slate-500">Course not found. <Link className="text-brand" to="/courses">Back to courses</Link></p>;
  const leafCount = allLeaves(roots).length; const hours = Math.round(db.topics.filter((t) => t.courseId === cid).reduce((a, t) => a + (t.minutes || 0), 0) / 60);
  const rows = flatten(roots).map((n) => ({ num: n.num, level: n.depth === 0 ? "Module" : "Topic", title: n.title, minutes: n.minutes || "" }));
  const open = (mode, node, parent) => { setV(mode === "edit" ? { title: node.title, minutes: node.minutes || "", description: node.description || "" } : { title: "", minutes: "", description: "" }); setModal({ mode, node, parent }); };
  const save = async (e) => {
    e.preventDefault(); if (!v.title.trim()) return; setBusy(true);
    try {
      if (modal.mode === "edit") await update("topics", modal.node.id, { title: v.title, minutes: Number(v.minutes || 0), description: v.description });
      else { const sibs = db.topics.filter((t) => t.courseId === cid && (t.parentId || null) === (modal.parent?.id || null)); await insert("topics", { courseId: cid, parentId: modal.parent?.id || null, position: sibs.reduce((m, t) => Math.max(m, t.position + 1), 0), title: v.title, minutes: Number(v.minutes || 0), description: v.description }); }
      toast("Syllabus saved"); setModal(null);
    } catch (x) { toast(errMsg(x), "error"); } finally { setBusy(false); }
  };
  const del = async () => { setBusy(true); try { await remove("topics", modal.node.id); toast("Deleted"); } catch (x) { toast(errMsg(x), "error"); } finally { setBusy(false); setModal(null); } };
  const move = async (siblings, idx, dir) => {
    const order = [...siblings]; const [it] = order.splice(idx, 1); order.splice(idx + dir, 0, it);
    try { await Promise.all(order.map((n, i) => (n.position !== i ? update("topics", n.id, { position: i }) : null)).filter(Boolean)); await refresh("topics"); } catch (x) { toast(errMsg(x), "error"); }
  };
  return (
    <div className="space-y-5 w-full">
      <PageHeader title={`Syllabus - ${course.name}`} subtitle={`${course.code} - ${roots.length} modules, ${leafCount} topics`}>
        <Link to="/courses" className="btn btn-ghost"><ArrowLeft size={16} />Courses</Link>
        <ExportMenu columns={[{ key: "num", label: "No." }, { key: "level", label: "Type" }, { key: "title", label: "Title" }, { key: "minutes", label: "Minutes" }]} rows={rows} filename={`syllabus-${course.code}`} title={`Syllabus - ${course.name}`} />
        {canEdit && <button className="btn btn-ghost" onClick={() => setImp(true)}><ClipboardPaste size={16} />Paste outline</button>}
        {canEdit && <button className="btn btn-primary" onClick={() => open("add", null, null)}><Plus size={16} />Add module</button>}
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3"><StatCard label="Modules" value={roots.length} icon={Layers} tone="purple" /><StatCard label="Topics" value={leafCount} icon={ListTree} tone="blue" /><StatCard label="Planned hours" value={hours || "-"} icon={Clock} tone="yellow" hint="From topic minutes" /></div>
      <div className="card p-4 sm:p-5"><SyllabusTree roots={roots} mode={canEdit ? "edit" : "view"} onAdd={(n) => open("add", null, n)} onEdit={(n) => open("edit", n)} onDelete={(n) => setModal({ mode: "delete", node: n })} onMove={move} /></div>
      {(modal?.mode === "add" || modal?.mode === "edit") && (
        <Modal size="sm" title={modal.mode === "edit" ? "Edit item" : modal.parent ? `Add sub-topic under ${modal.parent.num} ${modal.parent.title}` : "Add module"} onClose={() => setModal(null)} footer={<><button className="btn btn-ghost" onClick={() => setModal(null)}>Cancel</button><button form="topic-form" disabled={busy} className="btn btn-primary">{busy ? "Saving..." : "Save"}</button></>}>
          <form id="topic-form" onSubmit={save}><FormFields fields={[{ key: "title", label: "Title", required: true, full: true }, { key: "minutes", label: "Planned minutes", type: "number" }, { key: "description", label: "Description", type: "textarea" }]} values={v} onChange={(k, x) => setV((s) => ({ ...s, [k]: x }))} /></form>
        </Modal>
      )}
      {modal?.mode === "delete" && <Modal size="sm" title="Delete from syllabus?" onClose={() => setModal(null)} footer={<><button className="btn btn-ghost" onClick={() => setModal(null)}>Cancel</button><button className="btn btn-danger" disabled={busy} onClick={del}>Delete</button></>}><p className="text-sm text-slate-600"><b>{modal.node.num} {modal.node.title}</b>{modal.node.children.length ? ` and its ${modal.node.children.length} sub-items` : ""} will be removed, together with any closure history of these topics.</p></Modal>}
      {imp && <SyllabusImportModal course={course} onClose={() => setImp(false)} />}
    </div>
  );
}
