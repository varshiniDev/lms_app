import { Link, useNavigate } from "react-router-dom";
import { Award, BadgeCheck, BookOpen, CalendarDays, CheckCircle2, FileText, PlayCircle, Wallet } from "lucide-react";
import { fmtDate, fmtDay, fmtSlot, greeting, money } from "../../lib/format";
import { Badge, Card, CardHeader, EmptyState, Progress, StatCard } from "../../components/ui/ui";
import TodayClasses from "../classroom/TodayClasses";
import { GradeBadge } from "../learning/Assessments";
import { Welcome } from "./Dashboard";
import { Announcements } from "./TrainerDashboard";

export default function StudentDashboard({ data, user }) {
  const nav = useNavigate();
  const active = data.batches.filter((b) => b.status !== "Completed");
  const main = active[0] || data.batches[0];
  return (
    <>
      <Welcome title={`${greeting()}, ${(data.profile?.name || user.fullName).split(" ")[0]}!`}
        text={main ? `You're ${main.syllabusPct}% through ${main.courseName}. Keep going!` : "Welcome to Foundix Academy."}>
        {main && <Link to={`/syllabus?batchId=${main.id}`} className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2.5 text-sm font-semibold text-white shadow-lg shadow-accent/30 transition hover:bg-accent-600"><BookOpen size={16} /> Continue learning</Link>}
      </Welcome>

      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Attendance" value={data.attendance.pct == null ? "—" : `${data.attendance.pct}%`} hint={`${data.attendance.present} of ${data.attendance.total} classes`} icon={CheckCircle2} tone={data.attendance.pct != null && data.attendance.pct < 75 ? "rose" : "emerald"} onClick={() => nav("/attendance")} />
        <StatCard label="Pending assignments" value={data.pendingAssignments.length} icon={FileText} tone="accent" onClick={() => nav("/assignments")} />
        <StatCard label="Average score" value={data.avgScorePct == null ? "—" : `${data.avgScorePct}%`} icon={Award} tone="violet" onClick={() => nav("/assessments")} />
        {data.fees ? <StatCard label="Fee balance" value={money(data.fees.balance)} hint={data.fees.nextDue ? `Next due ${fmtDate(data.fees.nextDue)}` : data.fees.total ? "All paid" : "No fee records"} icon={Wallet} tone="brand" onClick={() => nav("/fees")} />
          : <StatCard label="Certificates" value={data.certificates.length} icon={BadgeCheck} tone="brand" />}
      </div>

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2"><TodayClasses student title="Today's classes" /></div>
        <Card>
          <CardHeader title="My courses" icon={BookOpen} />
          <div className="space-y-4 p-5">{data.batches.length ? data.batches.map((b) => (
            <Link key={b.id} to={`/syllabus?batchId=${b.id}`} className="block rounded-2xl border border-slate-100 p-4 transition hover:border-brand-200 hover:bg-brand-50/30">
              <p className="font-semibold text-slate-800">{b.courseName}</p>
              <p className="mb-2 text-xs text-slate-500">{b.name}{b.trainerName ? ` · ${b.trainerName}` : ""}</p>
              <Progress value={b.syllabusPct} label={`${b.topicsClosed} of ${b.topicsTotal} topics`} />
            </Link>
          )) : <EmptyState compact title="Not enrolled yet" text="The academy office will enroll you in a batch." />}</div>
        </Card>
      </div>

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Pending assignments" icon={FileText} action={<Link to="/assignments" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
          {data.pendingAssignments.length ? <ul className="divide-y divide-slate-100">{data.pendingAssignments.map((a) => (
            <li key={a.id}><Link to={`/assignments/${a.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-slate-50"><div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-800">{a.title}</p><p className="text-xs text-slate-500">Due {fmtDate(a.dueDate)}</p></div>{a.myStatus === "Returned" ? <Badge tone="violet">Resubmit</Badge> : <Badge tone="orange">To do</Badge>}</Link></li>
          ))}</ul> : <EmptyState compact icon={CheckCircle2} title="Nothing pending" text="You're all caught up." />}
        </Card>
        <Card>
          <CardHeader title="Latest recordings" icon={PlayCircle} action={<Link to="/recordings" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
          {data.recordings.length ? <ul className="divide-y divide-slate-100">{data.recordings.map((r) => (
            <li key={r.id}><Link to={`/classes/${r.sessionId}?tab=recordings`} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><PlayCircle size={18} /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{r.title || r.sessionTitle || "Class recording"}</p><p className="text-xs text-slate-500">{fmtDay(r.sessionDate)}</p></div>{r.myViews ? <Badge tone="green">Watched</Badge> : <Badge tone="orange">New</Badge>}</Link></li>
          ))}</ul> : <EmptyState compact icon={PlayCircle} title="No recordings yet" />}
        </Card>
        <Card>
          <CardHeader title="Recent results" icon={Award} action={<Link to="/assessments" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
          {data.results.length ? <ul className="divide-y divide-slate-100">{data.results.slice(0, 5).map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-5 py-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{r.title}</p><p className="text-xs text-slate-500">{r.kind} · {fmtDate(r.assessedOn)}</p></div><span className="text-sm font-semibold">{r.marks}/{r.maxMarks}</span><GradeBadge grade={r.grade} /></li>
          ))}</ul> : <EmptyState compact icon={Award} title="No results yet" />}
        </Card>
      </div>

      {data.upcoming.length > 0 && (
        <Card className="mt-6">
          <CardHeader title="Coming up this week" icon={CalendarDays} />
          <div className="no-scrollbar flex gap-3 overflow-x-auto p-4">{data.upcoming.map((u) => (
            <Link key={u.id} to={`/classes/${u.id}`} className="w-44 shrink-0 rounded-2xl border border-slate-100 p-3.5 transition hover:border-brand-200"><p className="text-xs font-bold uppercase text-accent-600">{fmtDay(u.sessionDate)}</p><p className="mt-1 truncate font-semibold text-slate-800">{u.batchName}</p><p className="text-xs text-slate-500">{fmtSlot(u.startTime, u.endTime)}</p></Link>
          ))}</div>
        </Card>
      )}
      {data.certificates.length > 0 && (
        <Card className="mt-6"><CardHeader title="My certificates" icon={BadgeCheck} action={<Link to="/certificates" className="text-sm font-semibold text-brand-600 hover:text-accent">Download</Link>} />
          <ul className="divide-y divide-slate-100">{data.certificates.map((c) => <li key={c.id} className="flex justify-between px-5 py-3 text-sm"><span className="font-semibold text-slate-800">{c.courseName}</span><span className="text-slate-500">{c.certificateNo} · {fmtDate(c.issuedOn)}</span></li>)}</ul></Card>
      )}
      {data.announcements.length > 0 && <Announcements items={data.announcements} />}
    </>
  );
}
