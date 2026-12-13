import { Link, useNavigate } from "react-router-dom";
import { AlertTriangle, CalendarDays, ClipboardList, FileText, GraduationCap, Layers, Megaphone } from "lucide-react";
import { fmtDateTime, fmtDay, fmtSlot, greeting } from "../../lib/format";
import { Avatar, Card, CardHeader, EmptyState, Progress, StatCard, StatusBadge } from "../../components/ui/ui";
import TodayClasses from "../classroom/TodayClasses";
import { Welcome } from "./Dashboard";

export default function TrainerDashboard({ data, user }) {
  const nav = useNavigate();
  const c = data.counts;
  return (
    <>
      <Welcome title={`${greeting()}, ${(user.linkedName || user.fullName).split(" ")[0]}`} text={`${c.classesThisWeek} classes this week across ${c.activeBatches} active batch${c.activeBatches === 1 ? "" : "es"}.`} />
      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="My batches" value={c.activeBatches} hint={`${c.upcomingBatches} upcoming`} icon={Layers} onClick={() => nav("/batches")} />
        <StatCard label="My students" value={c.students} icon={GraduationCap} tone="tech" onClick={() => nav("/students")} />
        <StatCard label="Attendance pending" value={c.pendingAttendance} hint="Classes in the last 14 days" icon={ClipboardList} tone={c.pendingAttendance ? "rose" : "emerald"} onClick={() => nav("/attendance")} />
        <StatCard label="To grade" value={c.toGrade} hint="Assignment submissions" icon={FileText} tone="accent" onClick={() => nav("/assignments")} />
      </div>
      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2"><TodayClasses title="My classes today" /></div>
        <Card>
          <CardHeader title="Attendance to mark" icon={ClipboardList} />
          {data.pendingAttendanceClasses.length ? <ul className="divide-y divide-slate-100">{data.pendingAttendanceClasses.map((s) => (
            <li key={s.id}><Link to={`/classes/${s.id}?tab=attendance`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50"><div><p className="text-sm font-semibold text-slate-800">{s.batchName}</p><p className="text-xs text-slate-500">{fmtDay(s.sessionDate)} · {fmtSlot(s.startTime)}</p></div><span className="btn btn-accent !h-8 !px-3 !text-xs">Mark</span></Link></li>
          ))}</ul> : <EmptyState compact icon={ClipboardList} title="All caught up" text="Every past class has attendance." />}
        </Card>
      </div>
      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="My batches" icon={Layers} />
          <div className="space-y-4 p-5">{data.batches.length ? data.batches.map((b) => (
            <div key={b.id}>
              <div className="mb-1.5 flex items-center justify-between gap-2"><Link to={`/syllabus?batchId=${b.id}`} className="truncate text-sm font-semibold text-slate-800 hover:text-brand-700">{b.name}</Link><StatusBadge value={b.status} /></div>
              <Progress value={b.syllabusPct} label={`${b.topicsClosed}/${b.topicsTotal} topics · ${b.enrolled} students${b.attendancePct != null ? ` · ${b.attendancePct}% att.` : ""}`} />
            </div>
          )) : <EmptyState compact icon={Layers} title="No batches assigned yet" />}</div>
        </Card>
        <Card>
          <CardHeader title="Recent submissions" icon={FileText} action={<Link to="/assignments" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
          {data.recentSubmissions.length ? <ul className="divide-y divide-slate-100">{data.recentSubmissions.map((s) => (
            <li key={s.id}><Link to={`/assignments/${s.assignmentId}`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50"><Avatar name={s.studentName} size={32} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{s.studentName}</p><p className="truncate text-xs text-slate-500">{s.assignmentTitle} · {fmtDateTime(s.submittedAt)}</p></div><StatusBadge value={s.status} /></Link></li>
          ))}</ul> : <EmptyState compact title="No submissions yet" />}
        </Card>
        <Card>
          <CardHeader title="Students at risk" subtitle="Attendance < 75% or average < 50%" icon={AlertTriangle} action={<Link to="/monitoring" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
          {data.atRisk.length ? <ul className="divide-y divide-slate-100">{data.atRisk.map((s) => (
            <li key={`${s.batchId}-${s.studentId}`} className="flex items-center gap-3 px-5 py-3"><Avatar name={s.name} size={32} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{s.name}</p><p className="truncate text-xs text-slate-500">{s.batchName} · {s.attendancePct ?? "—"}% att. · avg {s.avgScore ?? "—"}%</p></div></li>
          ))}</ul> : <EmptyState compact title="Nobody at risk" text="Great work!" />}
        </Card>
      </div>
      {data.announcements.length > 0 && <Announcements items={data.announcements} />}
      <p className="mt-6 text-center text-xs text-slate-400"><CalendarDays size={12} className="mr-1 inline" /> Open any class to mark attendance, tick topics, add notes and the recording.</p>
    </>
  );
}

export function Announcements({ items }) {
  return (
    <Card className="mt-6">
      <CardHeader title="Announcements" icon={Megaphone} action={<Link to="/announcements" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
      <ul className="divide-y divide-slate-100">{items.map((a) => (
        <li key={a.id} className="px-5 py-3.5"><p className="font-semibold text-slate-800">{a.title}</p><p className="mt-0.5 line-clamp-2 whitespace-pre-line text-sm text-slate-600">{a.message}</p></li>
      ))}</ul>
    </Card>
  );
}
