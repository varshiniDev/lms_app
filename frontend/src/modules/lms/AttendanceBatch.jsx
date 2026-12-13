import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowLeft, CheckCheck, Save, CheckCircle2, UserCheck, Clock, UserX, HelpCircle, Video, MapPin, StickyNote } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import StatCard from "../../components/common/StatCard";
import DataTable from "../../components/common/DataTable";
import { PersonCell } from "../../components/common/Avatar";
import SyllabusTree from "../../components/lms/SyllabusTree";
import { useDb } from "../../hooks/useDb";
import api, { errMsg } from "../../services/api";
import { refresh } from "../../services/store";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { can } from "../../lib/access";
import { studentAtt } from "../../lib/metrics";
import { allLeaves, buildTree, progress } from "../../lib/syllabus";
import { fmtDate, todayISO } from "../../lib/format";

const OPTS = [["Present", "P", "bg-emerald-500"], ["Late", "L", "bg-amber-500"], ["Absent", "A", "bg-red-500"]];
// One class day for one batch:  1) mark attendance  ->  2) tick syllabus topics covered  ->  3) post notes for students
export default function AttendanceBatch() {
  const { batchId } = useParams(); const bid = Number(batchId); const db = useDb(); const toast = useToast(); const { user } = useAuth(); const topicsRef = useRef(null);
  const batch = db.batches.find((b) => b.id === bid); const [date, setDate] = useState(todayISO()); const [draft, setDraft] = useState({}); const [sel, setSel] = useState(new Set()); const [note, setNote] = useState({ content: "", homework: "" }); const [busy, setBusy] = useState("");
  const canMark = can(user, "attendance", "add"), canClose = can(user, "syllabus", "add"), canNote = can(user, "notes", "add");
  const course = batch && db.courses.find((c) => c.id === batch.courseId);
  const roster = db.enrollments.filter((e) => e.batchId === bid && e.status === "Active").map((e) => db.students.find((s) => s.id === e.studentId)).filter(Boolean);
  const saved = db.attendance.filter((a) => a.batchId === bid && a.date === date); const marked = saved.length > 0;
  const roots = buildTree(db.topics.filter((t) => t.courseId === batch?.courseId)); const closures = new Map(db.closures.filter((c) => c.batchId === bid).map((c) => [c.topicId, c]));
  const todayClosed = db.closures.filter((c) => c.batchId === bid && c.date === date).map((c) => c.topicId); const pr = progress(roots, new Set([...closures.keys(), ...sel]));
  const next = allLeaves(roots).find((l) => !closures.has(l.id) && !sel.has(l.id))?.id;
  const existingNote = db.notes.find((n) => n.batchId === bid && n.date === date);
  // load what is already saved for this date
  useEffect(() => { setDraft(Object.fromEntries(saved.map((a) => [a.studentId, a.status]))); /* eslint-disable-next-line */ }, [bid, date]);
  useEffect(() => { setSel(new Set(todayClosed)); /* eslint-disable-next-line */ }, [bid, date, db.closures.length]);
  useEffect(() => { setNote({ content: existingNote?.content || "", homework: existingNote?.homework || "" }); /* eslint-disable-next-line */ }, [bid, date, existingNote?.id]);
  if (user?.kind === "student") return <Navigate to="/attendance" replace />;
  if (!batch) return <p className="p-10 text-center text-slate-500">Batch not found. <Link className="text-brand" to="/attendance">Back to batches</Link></p>;

  const rows = roster.map((s) => ({ id: s.id, name: s.name, studentCode: s.studentCode, status: draft[s.id] || "Not marked", overall: studentAtt(db.attendance.filter((a) => a.batchId === bid), s.id).pct }));
  const count = (st) => rows.filter((r) => r.status === st).length;
  const saveAttendance = async () => {
    setBusy("att");
    try { await api.post("/attendance/bulk/", { batchId: bid, date, entries: roster.filter((s) => draft[s.id]).map((s) => ({ studentId: s.id, status: draft[s.id] })) }); await refresh("attendance"); toast("Attendance saved - now tick today's syllabus topics"); setTimeout(() => topicsRef.current?.scrollIntoView?.({ behavior: "smooth", block: "start" }), 200); }
    catch (e) { toast(errMsg(e), "error"); } finally { setBusy(""); }
  };
  const finish = async () => {
    setBusy("fin");
    try {
      if (canClose) { await api.post("/closures/sync/", { batchId: bid, date, topicIds: [...sel] }); await refresh("closures"); }
      if (canNote && (note.content.trim() || note.homework.trim())) { await api.post("/notes/upsert/", { batchId: bid, date, content: note.content, homework: note.homework }); await refresh("notes"); }
      toast("Class closed: topics saved and notes posted to students");
    } catch (e) { toast(errMsg(e), "error"); } finally { setBusy(""); }
  };
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const toggleMany = (ids, on) => setSel((s) => { const n = new Set(s); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; });
  const columns = [
    { key: "name", label: "Student", render: (r) => <PersonCell name={r.name} sub={r.studentCode} />, export: (r) => r.name }, { key: "studentCode", label: "Student ID", exportOnly: true },
    { key: "overall", label: "Batch attendance", render: (r) => <b className={r.overall < 75 ? "text-red-600" : "text-emerald-600"}>{r.overall}%</b>, export: (r) => `${r.overall}%` },
    { key: "status", label: `Status on ${fmtDate(date)}`, sortable: false, render: (r) => <div className="flex gap-1.5">{OPTS.map(([st, ch, c]) => <button key={st} title={st} disabled={!canMark} onClick={() => setDraft((d) => ({ ...d, [r.id]: st }))} className={`h-8 w-8 rounded-lg text-xs font-bold transition ${r.status === st ? `${c} text-white` : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>{ch}</button>)}</div>, export: (r) => r.status },
  ];
  return (
    <div className="space-y-5 w-full">
      <PageHeader title={batch.name} subtitle={`${course?.name || ""} - ${batch.days || ""} ${batch.startTime || ""}${batch.endTime ? `-${batch.endTime}` : ""} - ${batch.mode === "Online" ? "Online (Google Meet)" : `Offline${batch.room ? `, ${batch.room}` : ""}`}`}>
        <Link to="/attendance" className="btn btn-ghost"><ArrowLeft size={16} />All batches</Link>
        {batch.mode === "Online" && batch.meetLink && <a href={batch.meetLink} target="_blank" rel="noreferrer" className="btn btn-ghost"><Video size={16} />Open Google Meet</a>}
        {batch.mode === "Offline" && batch.room && <span className="inline-flex items-center gap-1 text-sm text-slate-600"><MapPin size={14} />{batch.room}</span>}
        <input type="date" className="input !w-auto" value={date} max={todayISO()} onChange={(e) => e.target.value && setDate(e.target.value)} />
      </PageHeader>

      <section className="space-y-4">
        <div className="flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm font-bold text-white">1</span><h2 className="text-lg font-bold text-slate-900">Mark attendance</h2>{marked && <span className="inline-flex items-center gap-1 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} />Saved for {fmtDate(date)}</span>}</div>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Present" value={count("Present")} icon={UserCheck} tone="green" /><StatCard label="Late" value={count("Late")} icon={Clock} tone="yellow" /><StatCard label="Absent" value={count("Absent")} icon={UserX} tone="red" /><StatCard label="Not marked" value={count("Not marked")} icon={HelpCircle} tone="blue" /></div>
        <DataTable columns={columns} rows={rows} exportName={`attendance-${batch.name}-${date}`} exportTitle={`Attendance - ${batch.name} - ${date}`} emptyText="No active students in this batch" initialSize={25} maxH="calc(100vh - 480px)"
          toolbar={canMark ? <><button className="btn btn-ghost" onClick={() => setDraft(Object.fromEntries(roster.map((s) => [s.id, "Present"])))}><CheckCheck size={16} />All present</button><button className="btn btn-primary" disabled={busy === "att"} onClick={saveAttendance}><Save size={16} />{busy === "att" ? "Saving..." : "Save attendance"}</button></> : null} />
      </section>

      <section ref={topicsRef} className={marked ? "space-y-4" : "pointer-events-none space-y-4 opacity-40"}>
        <div className="flex flex-wrap items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm font-bold text-white">2</span><h2 className="text-lg font-bold text-slate-900">Syllabus covered today</h2>{!marked && <span className="text-sm text-slate-500">Save attendance first to unlock this step.</span>}</div>
        <div className="card p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-sm"><span className="text-slate-600">Tick the topics finished on <b>{fmtDate(date)}</b>. Topics closed on earlier days are locked. The highlighted topic is next in the syllabus.</span>
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">{sel.size} selected today - batch {pr.done}/{pr.total} ({pr.pct}%)</span></div>
          <SyllabusTree key={`${bid}-${roots.length}`} roots={roots} mode="closure" closures={closures} selected={sel} today={date} next={next} onToggle={toggle} onToggleMany={toggleMany} defaultOpen={false} />
        </div>
      </section>

      <section className={marked ? "space-y-4" : "pointer-events-none space-y-4 opacity-40"}>
        <div className="flex items-center gap-2"><span className="grid h-7 w-7 place-items-center rounded-full bg-brand text-sm font-bold text-white">3</span><h2 className="text-lg font-bold text-slate-900">Class notes for students</h2><StickyNote size={16} className="text-slate-400" />{existingNote && <span className="text-xs text-slate-500">Posted by {existingNote.postedByName}</span>}</div>
        <div className="card grid gap-4 p-4 sm:p-5 lg:grid-cols-2">
          <div><label className="label">What was taught today / notes</label><textarea className="input" rows={6} disabled={!canNote} value={note.content} onChange={(e) => setNote((n) => ({ ...n, content: e.target.value }))} placeholder="Summary, key points, code snippets, links..." /></div>
          <div><label className="label">Homework / practice (optional)</label><textarea className="input" rows={6} disabled={!canNote} value={note.homework} onChange={(e) => setNote((n) => ({ ...n, homework: e.target.value }))} placeholder="Tasks students should complete before the next class" /></div>
        </div>
        <div className="flex justify-end"><button className="btn btn-primary !h-11" disabled={busy === "fin" || !marked || (!canClose && !canNote)} onClick={finish}><CheckCircle2 size={18} />{busy === "fin" ? "Saving..." : "Close class: save topics & post notes"}</button></div>
      </section>
    </div>
  );
}
