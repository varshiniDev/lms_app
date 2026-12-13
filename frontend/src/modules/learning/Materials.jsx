// Study materials: links or uploaded files (PDF, slides, code...). Files download only after a permission check.
import { useState } from "react";
import { Download, ExternalLink, FileUp, Library, Link2, Plus } from "lucide-react";
import api, { errMsg, fieldErrors } from "../../services/api";
import { downloadFile } from "../../services/files";
import { useFetch, useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { bytes, fmtDate } from "../../lib/format";
import { MATERIAL_KINDS, toOptions } from "../../config/options";
import ResourcePage from "../../components/ui/ResourcePage";
import { Drawer } from "../../components/ui/Modal";
import { Field, Input, Select, Textarea } from "../../components/ui/Form";
import { Badge, Spinner } from "../../components/ui/ui";

export const open = async (m, ui) => {
  if (m.source === "Link") { window.open(m.url, "_blank", "noopener"); return; }
  try { await downloadFile(`/materials/${m.id}/file`, m.originalName); } catch (x) { ui.error(x); }
};

export default function Materials() {
  const { user } = useAuth();
  const ui = useToast();
  const { courses = [], batches = [] } = useLookups("courses,batches");
  const [editing, setEditing] = useState(null);
  const [version, setVersion] = useState(0);

  const columns = [
    { key: "title", label: "Material", sortable: true, primary: true, render: (r) => (
      <div className="flex items-center gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${r.source === "Upload" ? "bg-accent-50 text-accent-600" : "bg-brand-50 text-brand-600"}`}>{r.source === "Upload" ? <FileUp size={17} /> : <Link2 size={17} />}</span>
        <div className="min-w-0"><p className="truncate font-semibold text-slate-800">{r.title}</p><p className="truncate text-xs text-slate-500">{r.source === "Upload" ? `${r.originalName} · ${bytes(r.sizeBytes)}` : r.url}</p></div>
      </div>), export: (r) => r.title },
    { key: "kind", label: "Type", sortable: true, render: (r) => <Badge tone="blue">{r.kind}</Badge> },
    { key: "courseName", label: "Course", sortable: true },
    { key: "batchName", label: "For", render: (r) => r.batchName || "All batches of the course" },
    { key: "createdAt", label: "Added", sortable: true, render: (r) => fmtDate(r.createdAt) },
  ];

  return (
    <>
      <ResourcePage key={version} title="Study materials" subtitle="Slides, notes, code and links shared with each course or batch." icon={Library}
        path="/materials" screen="materials" columns={columns} fields={[]} exportName="materials" searchPlaceholder="Search title, file name, course..."
        filters={[{ key: "courseId", label: "Course", options: toOptions(courses) }, { key: "batchId", label: "Batch", options: toOptions(batches) }, { key: "kind", label: "Type", options: MATERIAL_KINDS }]}
        headerActions={() => can(user, "materials", "add") && <button className="btn btn-accent" onClick={() => setEditing({})}><Plus size={17} /> Add material</button>}
        onRowClick={(r) => open(r, ui)} emptyText="Share slides, PDFs, code files or useful links with your batches."
        rowActions={(r) => <>
          <button className="btn btn-primary !h-8 !px-2.5 !text-xs" onClick={() => open(r, ui)}>{r.source === "Upload" ? <><Download size={14} /> Download</> : <><ExternalLink size={14} /> Open</>}</button>
          {can(user, "materials", "edit") && <button className="btn btn-ghost !h-8 !px-2.5 !text-xs" onClick={() => setEditing(r)}>Edit</button>}
        </>}
      />
      {editing && <MaterialForm row={editing} courses={courses} batches={batches} trainer={user.kind === "trainer"} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); setVersion((v) => v + 1); }} />}
    </>
  );
}

function MaterialForm({ row, courses, batches, trainer, onClose, onSaved }) {
  const ui = useToast();
  const limits = useFetch("/settings/uploads");
  const isEdit = !!row.id;
  const [source, setSource] = useState(row.source || "Upload");
  const [v, setV] = useState({ title: row.title || "", courseId: row.courseId ? String(row.courseId) : "", batchId: row.batchId ? String(row.batchId) : "", kind: row.kind || "", url: row.url || "", description: row.description || "" });
  const [file, setFile] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const courseBatches = batches.filter((b) => !v.courseId || String(b.courseId) === v.courseId);
  const max = limits.data?.maxUploadMb || 25;

  const save = async (e) => {
    e?.preventDefault();
    if (file && file.size > max * 1048576) { setErrors({ file: `The file is larger than ${max} MB.` }); return; }
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("title", v.title); fd.append("courseId", v.courseId); fd.append("batchId", v.batchId); fd.append("description", v.description);
      if (v.kind) fd.append("kind", v.kind);
      if (source === "Link") fd.append("url", v.url);
      if (source === "Upload" && file) fd.append("file", file);
      if (isEdit) await api.patch(`/materials/${row.id}`, fd); else await api.post("/materials", fd);
      ui.success(isEdit ? "Material updated." : "Material added.");
      onSaved();
    } catch (x) { setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };

  return (
    <Drawer open onClose={onClose} title={isEdit ? "Edit material" : "Add study material"}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner size={16} />} {isEdit ? "Save" : "Add"}</button></>}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <div className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-100 p-1">
          {[["Upload", "Upload a file", FileUp], ["Link", "Share a link", Link2]].map(([k, l, I]) => (
            <button type="button" key={k} onClick={() => setSource(k)} className={`flex items-center justify-center gap-2 rounded-xl py-2 text-sm font-semibold transition ${source === k ? "bg-white text-brand-800 shadow" : "text-slate-500"}`}><I size={16} /> {l}</button>
          ))}
        </div>
        <Field label="Title" required error={errors.title} htmlFor="m-t"><Input id="m-t" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} error={errors.title} /></Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Course" required error={errors.courseId} htmlFor="m-c"><Select id="m-c" value={v.courseId} onChange={(e) => setV({ ...v, courseId: e.target.value, batchId: "" })} options={toOptions(courses)} error={errors.courseId} /></Field>
          <Field label="Batch" error={errors.batchId} htmlFor="m-b" hint={trainer ? "Choose one of your batches" : "Empty = every batch of the course"}><Select id="m-b" value={v.batchId} onChange={(e) => setV({ ...v, batchId: e.target.value })} options={toOptions(courseBatches)} placeholder={trainer ? "Select..." : "All batches"} error={errors.batchId} /></Field>
        </div>
        {source === "Upload" ? (
          <Field label={isEdit && row.originalName ? `Replace file (current: ${row.originalName})` : "File"} required={!isEdit} error={errors.file || errors.url} hint={`PDF, Office, images, code or zip · up to ${max} MB`} htmlFor="m-f">
            <label htmlFor="m-f" className="flex cursor-pointer flex-col items-center justify-center gap-1 rounded-2xl border-2 border-dashed border-slate-200 px-4 py-6 text-center transition hover:border-brand-300 hover:bg-brand-50/40">
              <FileUp size={24} className="text-brand-400" />
              <span className="text-sm font-semibold text-slate-700">{file ? file.name : "Choose a file"}</span>
              <span className="text-xs text-slate-500">{file ? bytes(file.size) : "or drop it here"}</span>
              <input id="m-f" type="file" className="sr-only" onChange={(e) => { setFile(e.target.files?.[0] || null); setErrors({ ...errors, file: undefined }); }} />
            </label>
          </Field>
        ) : (
          <Field label="Link" required error={errors.url} htmlFor="m-u"><Input id="m-u" type="url" placeholder="https://..." value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} error={errors.url} /></Field>
        )}
        <Field label="Type" htmlFor="m-k" hint="Detected automatically for uploads if left empty"><Select id="m-k" value={v.kind} onChange={(e) => setV({ ...v, kind: e.target.value })} options={MATERIAL_KINDS} placeholder="Automatic" /></Field>
        <Field label="Description" htmlFor="m-d"><Textarea id="m-d" rows={3} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
        <button type="submit" hidden />
      </form>
    </Drawer>
  );
}
