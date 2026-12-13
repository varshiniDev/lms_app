import { useNavigate } from "react-router-dom";
import { Layers, ClipboardCheck, Clock, Video, MapPin, Users, ChevronRight } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import StatCard from "../../components/common/StatCard";
import Badge from "../../components/common/Badge";
import { useDb, useLookup } from "../../hooks/useDb";
import { useLive } from "../../hooks/useLive";
import { buildTree, progress } from "../../lib/syllabus";
import { todayISO } from "../../lib/format";

// Attendance home: one card per batch. Click a card to mark attendance, close today's syllabus topics and post class notes.
export default function AttendanceCards() {
  const db = useDb(); const staff = useLookup("staff"); const courses = useLookup("courses"); const today = todayISO(); const live = useLive().data;
  const batches = db.batches.filter((b) => b.status === "Active");
  const info = batches.map((b) => {
    const roster = db.enrollments.filter((e) => e.batchId === b.id && e.status === "Active").length; const marked = db.attendance.filter((a) => a.batchId === b.id && a.date === today);
    const tree = buildTree(db.topics.filter((t) => t.courseId === b.courseId)); const closed = new Set(db.closures.filter((c) => c.batchId === b.id).map((c) => c.topicId)); const pr = progress(tree, closed);
    const todays = live.filter((l) => l.batchId === b.id); const closedToday = db.closures.filter((c) => c.batchId === b.id && c.date === today).length;
    return { b, roster, marked: marked.length, pr, todays, closedToday };
  });
  return (
    <div className="space-y-5 w-full">
      <PageHeader title="Attendance & class" subtitle="Pick a batch to mark attendance, tick the syllabus topics covered today and post notes for students" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Active batches" value={batches.length} icon={Layers} tone="purple" /><StatCard label="Attendance marked today" value={info.filter((i) => i.marked > 0).length} icon={ClipboardCheck} tone="green" />
        <StatCard label="Classes today" value={live.length} icon={Clock} tone="blue" /><StatCard label="Still pending today" value={live.filter((l) => !l.attendanceMarked && l.state !== "upcoming").length} icon={Clock} tone="red" hint="Class started, no attendance" />
      </div>
      {!batches.length && <div className="card p-10 text-center text-slate-400">No active batches yet. Create a batch first.</div>}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {info.map(({ b, roster, marked, pr, todays, closedToday }) => <BatchCard key={b.id} b={b} course={courses.get(b.courseId)?.name} instructor={staff.get(b.staffId)?.name} roster={roster} marked={marked} pr={pr} todays={todays} closedToday={closedToday} />)}
      </div>
    </div>
  );
}
function BatchCard({ b, course, instructor, roster, marked, pr, todays, closedToday }) {
  const nav = useNavigate();
  return (
    <button onClick={() => nav(`/attendance/${b.id}`)} className="card group flex flex-col gap-3 p-5 text-left transition hover:border-brand/60 hover:shadow-md">
      <div className="flex items-start justify-between gap-2"><div className="min-w-0"><div className="truncate text-lg font-extrabold text-slate-900">{b.name}</div><div className="truncate text-sm text-slate-500">{course}</div></div><Badge>{b.mode}</Badge></div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1"><Clock size={12} />{b.days || "-"} {b.startTime}{b.endTime ? `-${b.endTime}` : ""}</span>
        <span className="inline-flex items-center gap-1"><Users size={12} />{roster} students</span>
        {b.mode === "Online" ? <span className="inline-flex items-center gap-1"><Video size={12} />Google Meet</span> : <span className="inline-flex items-center gap-1"><MapPin size={12} />{b.room || "Classroom"}</span>}
        {instructor && <span>{instructor}</span>}
      </div>
      <div className="rounded-xl bg-slate-50 p-3 text-sm">
        {todays.length ? <div className="font-semibold text-slate-700">Class today at {todays[0].startTime} {todays[0].state === "live" ? <span className="ml-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-bold text-red-700">LIVE</span> : null}</div> : <div className="text-slate-400">No class scheduled today</div>}
        <div className="mt-1 flex flex-wrap gap-3 text-xs">
          <span className={marked ? "font-semibold text-emerald-700" : "font-semibold text-amber-600"}>{marked ? `Attendance marked (${marked}/${roster})` : "Attendance pending"}</span>
          <span className="text-slate-500">{closedToday} topics closed today</span>
        </div>
      </div>
      <div><div className="mb-1 flex justify-between text-xs"><span className="font-semibold text-slate-600">Syllabus progress</span><span className="text-slate-500">{pr.done}/{pr.total} topics - {pr.pct}%</span></div><div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${pr.pct}%` }} /></div></div>
      <div className="mt-auto flex items-center justify-end gap-1 text-sm font-semibold text-brand">Open class <ChevronRight size={16} className="transition group-hover:translate-x-1" /></div>
    </button>
  );
}
