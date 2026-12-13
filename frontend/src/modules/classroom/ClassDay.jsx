// One class day: attendance, topics covered, notes & homework, recordings.
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, Ban, CalendarClock, Check, CheckCheck, ClipboardCheck, ListTree, NotebookPen, Pencil, PlayCircle, Plus, Save, Trash2, Video } from "lucide-react";
import api, { errMsg, fieldErrors, unwrap } from "../../services/api";
import { useFetch } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { fmtDateTime, fmtDay, fmtSlot, todayISO } from "../../lib/format";
import { Avatar, Badge, Card, EmptyState, ErrorState, PageHeader, Skeleton, Spinner, StatusBadge, Tabs } from "../../components/ui/ui";
import { Modal } from "../../components/ui/Modal";
import { Field, FormFields, Textarea, useForm } from "../../components/ui/Form";
import { toFormValues, toPayload } from "../../components/ui/ResourcePage";
import { CLASS_STATUS } from "../../config/options";
import { buildTree } from "../academics/CourseSyllabus";
import { AddRecordingModal, PlayerModal } from "./Recordings";

export default function ClassDay() {
  const { id } = useParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const ui = useToast();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || (user.kind === "student" ? "notes" : "attendance");
  const d = useFetch(`/class-days/${id}/detail`);
  const live = useFetch("/live/today");
  const [editing, setEditing] = useState(false);
  const c = d.data;
  const student = user.kind === "student";

  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  if (!c) return <div className="space-y-4"><Skeleton className="h-16 w-2/3" /><Skeleton className="h-12" /><Skeleton className="h-72" /></div>;

  const liveInfo = live.data?.classes?.find((x) => x.id === c.id);
  const meet = liveInfo?.meetLink;
  const tabs = [
    !student && can(user, "attendance", "view") && { key: "attendance", label: "Attendance", icon: ClipboardCheck, count: c.attendanceCount || undefined },
    { key: "topics", label: "Topics covered", icon: ListTree, count: c.closures.length || undefined },
    { key: "notes", label: "Notes & homework", icon: NotebookPen },
    can(user, "recordings", "view") && { key: "recordings", label: "Recordings", icon: PlayCircle, count: c.recordings.length || undefined },
  ].filter(Boolean);
  const active = tabs.some((t) => t.key === tab) ? tab : tabs[0].key;

  const remove = async () => {
    if (!(await ui.confirm({ title: "Delete this class?", text: "Only classes with no attendance, topics, notes or recording can be deleted.", confirmText: "Delete", danger: true }))) return;
    try { await api.delete(`/class-days/${c.id}`); ui.success("Class deleted."); nav("/classes"); } catch (x) { ui.error(x); }
  };

  return (
    <div className="page">
      <Link to="/classes" className="mb-3 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} /> All classes</Link>
      <PageHeader title={c.batchName} icon={CalendarClock}
        subtitle={`${fmtDay(c.sessionDate)} · ${fmtSlot(c.startTime, c.endTime)} · ${c.courseName}${c.title ? ` · ${c.title}` : ""}`}
        actions={<>
          {meet && liveInfo?.joinState !== "ended" && (liveInfo.canJoin || !student) && <a href={meet} target="_blank" rel="noreferrer" className={`btn ${liveInfo.canJoin ? "btn-accent" : "btn-ghost"}`}><Video size={16} /> {liveInfo.canJoin ? "Join class" : "Meet link"}</a>}
          {can(user, "schedule", "edit") && <button className="btn btn-ghost" onClick={() => setEditing(true)}><Pencil size={16} /> Edit class</button>}
          {can(user, "schedule", "delete") && <button className="btn btn-ghost !text-red-600" onClick={remove} aria-label="Delete class"><Trash2 size={16} /></button>}
        </>}>
        <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge value={c.status} />{c.kind === "Extra" && <Badge tone="orange">Extra class</Badge>}{student && c.myAttendance && <StatusBadge value={c.myAttendance.status} />}</div>
      </PageHeader>

      <div className="mb-4"><Tabs tabs={tabs} value={active} onChange={(k) => setSp({ tab: k }, { replace: true })} /></div>

      {active === "attendance" && <AttendanceTab c={c} onSaved={d.setData} />}
      {active === "topics" && <TopicsTab c={c} onSaved={d.setData} />}
      {active === "notes" && <NotesTab c={c} onSaved={d.setData} />}
      {active === "recordings" && <RecordingsTab c={c} reload={d.reload} />}

      {editing && <EditClassModal c={c} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); d.reload(); }} />}
    </div>
  );
}

// ---------------------------------------------------------------- Attendance
function AttendanceTab({ c, onSaved }) {
  const { user } = useAuth();
  const ui = useToast();
  const editable = can(user, "attendance", "add") && c.status !== "Cancelled" && c.sessionDate <= todayISO();
  const initial = useMemo(() => Object.fromEntries(c.roster.map((r) => [r.studentId, r.status || ""])), [c.roster]);
  const [marks, setMarks] = useState(initial);
  const [busy, setBusy] = useState(false);
  useEffect(() => setMarks(initial), [initial]);
  const dirty = c.roster.some((r) => (marks[r.studentId] || "") !== (initial[r.studentId] || ""));
  const counts = ["Present", "Late", "Absent"].map((s) => [s, Object.values(marks).filter((v) => v === s).length]);
  const unmarked = c.roster.filter((r) => !marks[r.studentId]).length;

  const save = async () => {
    setBusy(true);
    try {
      const records = c.roster.filter((r) => (marks[r.studentId] || "") !== (initial[r.studentId] || "")).map((r) => ({ studentId: r.studentId, status: marks[r.studentId] || null }));
      onSaved(unwrap(await api.put(`/class-days/${c.id}/attendance`, { records })));
      ui.success("Attendance saved.");
    } catch (x) { ui.error(x); } finally { setBusy(false); }
  };

  if (!c.roster.length) return <Card><EmptyState icon={ClipboardCheck} title="No students in this batch yet" text="Enroll students in the batch to mark attendance." /></Card>;
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row sm:items-center">
        <div className="flex flex-wrap gap-2">
          {counts.map(([s, n]) => <span key={s} className="inline-flex items-center gap-1"><StatusBadge value={s} /><b className="text-sm text-slate-700">{n}</b></span>)}
          {unmarked > 0 && <Badge>{unmarked} not marked</Badge>}
        </div>
        {editable && (
          <div className="flex gap-2 sm:ml-auto">
            <button className="btn btn-ghost" onClick={() => setMarks(Object.fromEntries(c.roster.map((r) => [r.studentId, "Present"])))}><CheckCheck size={16} /> All present</button>
            <button className="btn btn-primary" onClick={save} disabled={busy || !dirty}>{busy ? <Spinner size={16} /> : <Save size={16} />} Save attendance</button>
          </div>
        )}
      </div>
      {!editable && <p className="border-b border-slate-100 bg-amber-50 px-4 py-2 text-sm text-amber-800">{c.status === "Cancelled" ? "This class was cancelled." : c.sessionDate > todayISO() ? "Attendance opens on the day of the class." : "You can view attendance only."}</p>}
      <ul className="divide-y divide-slate-100">
        {c.roster.map((r) => (
          <li key={r.studentId} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar name={r.name} size={36} />
              <div className="min-w-0"><p className="truncate font-medium text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.studentCode} · {r.enrollmentMode || "—"}{r.enrollmentStatus && r.enrollmentStatus !== "Active" ? ` · ${r.enrollmentStatus}` : ""}</p></div>
            </div>
            <div className="flex gap-1.5" role="radiogroup" aria-label={`Attendance for ${r.name}`}>
              {[["Present", "P", "bg-emerald-500"], ["Late", "L", "bg-amber-500"], ["Absent", "A", "bg-rose-500"]].map(([s, short, color]) => (
                <button key={s} role="radio" aria-checked={marks[r.studentId] === s} disabled={!editable} title={s}
                  onClick={() => setMarks((m) => ({ ...m, [r.studentId]: m[r.studentId] === s ? "" : s }))}
                  className={`h-10 min-w-[3.25rem] rounded-xl px-3 text-sm font-bold transition disabled:cursor-not-allowed ${marks[r.studentId] === s ? `${color} text-white shadow` : "border border-slate-200 bg-white text-slate-500 hover:border-slate-300"}`}>
                  <span className="sm:hidden">{short}</span><span className="hidden sm:inline">{s}</span>
                </button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {c.attendanceMarkedAt && <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">Last saved {fmtDateTime(c.attendanceMarkedAt)}{c.attendanceMarkedByName ? ` by ${c.attendanceMarkedByName}` : ""}</p>}
    </Card>
  );
}

// ---------------------------------------------------------------- Topics covered
function TopicsTab({ c, onSaved }) {
  const { user } = useAuth();
  const ui = useToast();
  const editable = can(user, "syllabus", "add") && user.kind !== "student";
  const progress = useFetch(editable ? `/batches/${c.batchId}/progress` : null);
  const tree = useMemo(() => buildTree(progress.data?.topics), [progress.data]);
  const initial = useMemo(() => new Set(c.closures.map((x) => x.topicId)), [c.closures]);
  const [sel, setSel] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [openMods, setOpenMods] = useState({});
  useEffect(() => setSel(new Set(initial)), [initial]);
  const dirty = sel.size !== initial.size || [...sel].some((x) => !initial.has(x));

  const save = async () => {
    setBusy(true);
    try { onSaved(unwrap(await api.put(`/class-days/${c.id}/topics`, { topics: [...sel].map((topicId) => ({ topicId })) }))); ui.success("Topics saved."); progress.reload(); }
    catch (x) { ui.error(x); } finally { setBusy(false); }
  };

  if (!editable) {
    return (
      <Card className="p-5">
        {c.closures.length ? <ul className="space-y-2">{c.closures.map((t) => <li key={t.topicId} className="flex items-start gap-2.5"><span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-emerald-500 text-white"><Check size={13} /></span><div><p className="font-medium text-slate-800">{t.title}</p>{t.parentTitle && <p className="text-xs text-slate-500">{t.parentTitle}</p>}</div></li>)}</ul>
          : <EmptyState compact icon={ListTree} title="No topics recorded for this class" />}
      </Card>
    );
  }
  const otherClass = (t) => t.closedSessionId && t.closedSessionId !== c.id;
  const renderNode = (n, depth) => {
    const leaf = !n.children.length;
    if (depth === 0) {
      const leaves = []; const collect = (x) => (x.children.length ? x.children.forEach(collect) : leaves.push(x)); collect(n);
      const done = leaves.filter((x) => sel.has(x.id) || otherClass(x)).length;
      const isOpen = openMods[n.id] ?? leaves.some((x) => sel.has(x.id));
      return (
        <li key={n.id} className="rounded-2xl border border-slate-100">
          <button className="flex w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setOpenMods((o) => ({ ...o, [n.id]: !isOpen }))} aria-expanded={isOpen}>
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-800 text-xs font-bold text-white">{n.num}</span>
            <span className="flex-1 font-semibold text-slate-800">{n.title}</span>
            <span className="text-xs font-semibold text-slate-500">{done}/{leaves.length}</span>
          </button>
          {isOpen && <ul className="space-y-0.5 border-t border-slate-100 px-2 py-2">{n.children.map((ch) => renderNode(ch, 1))}</ul>}
        </li>
      );
    }
    if (!leaf) return <li key={n.id}><p className="px-3 pb-1 pt-2 text-sm font-semibold text-slate-700">{n.num} {n.title}</p><ul className="ml-3 space-y-0.5">{n.children.map((ch) => renderNode(ch, depth + 1))}</ul></li>;
    const elsewhere = otherClass(n);
    return (
      <li key={n.id}>
        <label className={`flex items-start gap-3 rounded-xl px-3 py-2 ${elsewhere ? "opacity-60" : "cursor-pointer hover:bg-slate-50"}`}>
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-emerald-600" disabled={elsewhere} checked={elsewhere || sel.has(n.id)}
            onChange={(e) => setSel((s) => { const x = new Set(s); if (e.target.checked) x.add(n.id); else x.delete(n.id); return x; })} />
          <span className="text-sm text-slate-700"><span className="mr-1.5 text-xs font-semibold text-slate-400">{n.num}</span>{n.title}
            {elsewhere && <span className="ml-2 text-xs text-slate-500">(covered {fmtDay(n.closedOn)})</span>}</span>
        </label>
      </li>
    );
  };
  return (
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
        <p className="text-sm text-slate-600">Tick the topics taught in this class. <b>{sel.size}</b> selected{progress.data ? ` · batch progress ${progress.data.percent}%` : ""}.</p>
        <button className="btn btn-primary sm:ml-auto" onClick={save} disabled={busy || !dirty}>{busy ? <Spinner size={16} /> : <Save size={16} />} Save topics</button>
      </div>
      <div className="p-4">
        {progress.loading && !progress.data ? <Skeleton className="h-64" /> : !tree.length ? <EmptyState compact icon={ListTree} title="This course has no syllabus yet" text="Add the syllabus on the Courses screen first." />
          : <ul className="space-y-2">{tree.map((m) => renderNode(m, 0))}</ul>}
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Notes & homework
function NotesTab({ c, onSaved }) {
  const { user } = useAuth();
  const ui = useToast();
  const editable = can(user, "notes", "edit") && user.kind !== "student";
  const [v, setV] = useState({ notes: c.notes || "", homework: c.homework || "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => setV({ notes: c.notes || "", homework: c.homework || "" }), [c.notes, c.homework]);
  const dirty = v.notes !== (c.notes || "") || v.homework !== (c.homework || "");
  const save = async () => {
    setBusy(true);
    try { onSaved(unwrap(await api.put(`/class-days/${c.id}/notes`, v))); ui.success("Notes saved."); } catch (x) { ui.error(x); } finally { setBusy(false); }
  };
  if (!editable) {
    return (
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-5 lg:col-span-2"><h3 className="mb-2 font-semibold text-slate-900">Class notes</h3>{c.notes ? <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{c.notes}</p> : <p className="text-sm text-slate-400">No notes for this class yet.</p>}</Card>
        <Card className="border-accent-100 bg-accent-50/40 p-5"><h3 className="mb-2 font-semibold text-slate-900">Homework</h3>{c.homework ? <p className="whitespace-pre-wrap text-sm text-slate-700">{c.homework}</p> : <p className="text-sm text-slate-400">No homework.</p>}</Card>
      </div>
    );
  }
  return (
    <Card className="space-y-4 p-5">
      <Field label="Class notes" hint="What was taught, links shared, key points to revise." htmlFor="n-notes"><Textarea id="n-notes" rows={10} value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
      <Field label="Homework" htmlFor="n-hw"><Textarea id="n-hw" rows={4} value={v.homework} onChange={(e) => setV({ ...v, homework: e.target.value })} /></Field>
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500">{c.notesUpdatedAt ? `Last saved ${fmtDateTime(c.notesUpdatedAt)}` : "Not saved yet"}</p>
        <button className="btn btn-primary" onClick={save} disabled={busy || !dirty}>{busy ? <Spinner size={16} /> : <Save size={16} />} Save notes</button>
      </div>
    </Card>
  );
}

// ---------------------------------------------------------------- Recordings
function RecordingsTab({ c, reload }) {
  const { user } = useAuth();
  const [adding, setAdding] = useState(false);
  const [playing, setPlaying] = useState(null);
  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-3 border-b border-slate-100 p-4">
        <p className="text-sm text-slate-600">Recordings play inside the LMS with the viewer's name watermarked.</p>
        {can(user, "recordings", "add") && <button className="btn btn-accent ml-auto" onClick={() => setAdding(true)}><Plus size={16} /> Add recording</button>}
      </div>
      {c.recordings.length ? (
        <ul className="divide-y divide-slate-100">
          {c.recordings.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><PlayCircle size={20} /></span>
              <div className="min-w-0 flex-1"><p className="truncate font-medium text-slate-800">{r.title || "Class recording"}</p><p className="text-xs text-slate-500">{r.provider.replace("_", " ")}{r.durationSeconds ? ` · ${Math.round(r.durationSeconds / 60)} min` : ""}</p></div>
              <StatusBadge value={r.status} />
              {r.status === "ready" && <button className="btn btn-primary !h-9" onClick={() => setPlaying(r.id)}><PlayCircle size={16} /> Play</button>}
            </li>
          ))}
        </ul>
      ) : <EmptyState compact icon={PlayCircle} title="No recording yet" text={user.kind === "student" ? "The recording appears here after the class." : "Paste the class video link (YouTube unlisted or Google Drive) after the class."} />}
      {adding && <AddRecordingModal sessionId={c.id} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
      {playing && <PlayerModal id={playing} onClose={() => setPlaying(null)} />}
    </Card>
  );
}

// ---------------------------------------------------------------- Edit class
function EditClassModal({ c, onClose, onSaved }) {
  const ui = useToast();
  const fields = [
    { name: "sessionDate", label: "Date", type: "date", required: true },
    { name: "status", label: "Status", type: "select", options: CLASS_STATUS, placeholder: false },
    { name: "startTime", label: "Starts", type: "time", required: true },
    { name: "endTime", label: "Ends", type: "time" },
    { name: "title", label: "Title", full: true },
    { name: "meetLink", label: "Different Meet link (optional)", type: "url", full: true },
  ];
  const form = useForm(toFormValues(fields, c));
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try { await api.patch(`/class-days/${c.id}`, toPayload(fields, form.values, "edit")); ui.success("Class updated."); onSaved(); }
    catch (x) { form.setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  const cancel = async () => {
    if (!(await ui.confirm({ title: "Cancel this class?", text: "Students will see it as cancelled.", confirmText: "Cancel class", danger: true }))) return;
    try { await api.patch(`/class-days/${c.id}`, { status: "Cancelled" }); ui.success("Class cancelled."); onSaved(); } catch (x) { ui.error(x); }
  };
  return (
    <Modal open onClose={onClose} title="Edit class" subtitle="Moving a class to another date or time turns it into a one-off class."
      footer={<>{c.status !== "Cancelled" && <button className="btn btn-ghost !text-red-600 sm:mr-auto" onClick={cancel}><Ban size={16} /> Cancel class</button>}
        <button className="btn btn-ghost" onClick={onClose}>Close</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner size={16} />} Save</button></>}>
      <form onSubmit={save} noValidate><FormFields fields={fields} form={form} mode="edit" /><button type="submit" hidden /></form>
    </Modal>
  );
}

