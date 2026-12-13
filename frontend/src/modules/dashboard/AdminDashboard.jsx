import { Link, useNavigate } from "react-router-dom";
import { Activity, AlertTriangle, BadgeCheck, BookOpen, CalendarPlus, ClipboardList, GraduationCap, IndianRupee, Layers, Megaphone, UserPlus, Users, Wallet } from "lucide-react";
import { can } from "../../lib/access";
import { fmtDate, greeting, money, relTime } from "../../lib/format";
import { Avatar, Card, CardHeader, EmptyState, Progress, StatCard, StatusBadge } from "../../components/ui/ui";
import { BarList, MonthArea, MonthBars } from "../../components/ui/Charts";
import TodayClasses from "../classroom/TodayClasses";
import { Welcome } from "./Dashboard";

const ACT_ICON = { student: GraduationCap, enrollment: UserPlus, payment: IndianRupee, certificate: BadgeCheck, class: ClipboardList, recording: Activity };

export default function AdminDashboard({ data, user }) {
  const nav = useNavigate();
  const c = data.counts;
  const f = data.fees;
  const quick = [
    can(user, "students", "add") && { label: "Add student", icon: GraduationCap, to: "/students" },
    can(user, "enrollment", "add") && { label: "Enroll", icon: UserPlus, to: "/enrollments" },
    can(user, "fees", "add") && { label: "Record payment", icon: Wallet, to: "/fees" },
    can(user, "announcements", "add") && { label: "Announce", icon: Megaphone, to: "/announcements" },
  ].filter(Boolean);

  return (
    <>
      <Welcome title={`${greeting()}, ${(user.linkedName || user.fullName).split(" ")[0]}`} text={`${c.activeBatches} active batches, ${c.activeStudents} active students${data.pendingAttendance ? ` · ${data.pendingAttendance} classes need attendance` : ""}.`}>
        {quick.map((q) => <button key={q.label} onClick={() => nav(q.to)} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white/10 px-3.5 py-2 text-sm font-semibold text-white ring-1 ring-white/15 backdrop-blur transition hover:bg-white/20"><q.icon size={16} /> {q.label}</button>)}
      </Welcome>

      <div className="stagger grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatCard label="Active students" value={c.activeStudents} hint={`${c.newStudentsThisMonth} joined this month`} icon={GraduationCap} onClick={() => nav("/students")} />
        <StatCard label="Active courses" value={c.activeCourses} hint={`${c.certificatesIssued} certificates issued`} icon={BookOpen} tone="tech" onClick={() => nav("/courses")} />
        <StatCard label="Batches" value={c.activeBatches} hint={`${c.upcomingBatches} upcoming · ${c.activeEnrollments} enrollments`} icon={Layers} tone="violet" onClick={() => nav("/batches")} />
        <StatCard label="Trainers" value={c.trainers} icon={Users} tone="emerald" onClick={() => nav("/staff")} />
        {f && <>
          <StatCard label="Collected this month" value={money(f.collectedThisMonth)} hint={`${money(f.collectedAllTime)} all time`} icon={IndianRupee} tone="accent" onClick={() => nav("/fees")} />
          <StatCard label="Outstanding fees" value={money(f.outstanding)} hint={`${f.pendingCount} fee records unpaid`} icon={Wallet} tone="brand" onClick={() => nav("/fees")} />
          <StatCard label="Overdue" value={money(f.overdueAmount)} hint={`${f.overdueCount} past the due date`} icon={AlertTriangle} tone="rose" onClick={() => nav("/fees")} />
          <StatCard label="Classes need attendance" value={data.pendingAttendance} hint="Last 14 days" icon={ClipboardList} tone="violet" onClick={() => nav("/attendance")} />
        </>}
      </div>

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        {f ? (
          <Card className="xl:col-span-2"><CardHeader title="Fee collections" subtitle="Last 6 months" icon={IndianRupee} /><div className="p-4"><MonthBars data={data.collectionsByMonth} format={money} /></div></Card>
        ) : (
          <Card className="xl:col-span-2"><CardHeader title="New enrollments" subtitle="Last 6 months" icon={UserPlus} /><div className="p-4"><MonthArea data={data.enrollmentsByMonth} /></div></Card>
        )}
        <TodayClasses />
      </div>

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        {f && <Card><CardHeader title="New enrollments" subtitle="Last 6 months" icon={UserPlus} /><div className="p-4"><MonthArea data={data.enrollmentsByMonth} height={200} /></div></Card>}
        <Card className={f ? "" : "xl:col-span-2"}>
          <CardHeader title="Batch progress" subtitle="Syllabus covered and attendance" icon={Layers} action={<Link to="/batches" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
          <div className="space-y-4 p-5">
            {data.batches.length ? data.batches.slice(0, 6).map((b) => (
              <div key={b.id}>
                <div className="mb-1.5 flex items-center justify-between gap-2"><Link to={`/syllabus?batchId=${b.id}`} className="truncate text-sm font-semibold text-slate-800 hover:text-brand-700">{b.name}</Link><StatusBadge value={b.status} /></div>
                <Progress value={b.syllabusPct} label={`Syllabus · ${b.enrolled} students${b.attendancePct != null ? ` · ${b.attendancePct}% attendance` : ""}`} />
              </div>
            )) : <EmptyState compact icon={Layers} title="No running batches" action={can(user, "batches", "add") && <button className="btn btn-accent" onClick={() => nav("/batches")}><CalendarPlus size={16} /> Create a batch</button>} />}
          </div>
        </Card>
        {f && data.collectionsByMode.length > 0 ? (
          <Card><CardHeader title="Payment modes" subtitle="This month" icon={Wallet} /><div className="p-5"><BarList items={data.collectionsByMode.map((m) => ({ label: `${m.mode} (${m.count})`, value: m.amount }))} format={money} /></div></Card>
        ) : (
          <Card><CardHeader title="Course performance" icon={BookOpen} /><CoursePerf rows={data.coursePerformance} /></Card>
        )}
      </div>

      {f && data.collectionsByMode.length > 0 && <Card className="mt-6"><CardHeader title="Course performance" subtitle="Running batches, students, attendance and average score" icon={BookOpen} /><CoursePerf rows={data.coursePerformance} /></Card>}

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 xl:grid-cols-3">
        <Card>
          <CardHeader title="Recent students" icon={GraduationCap} action={<Link to="/students" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
          {data.recentStudents.length ? <ul className="divide-y divide-slate-100">{data.recentStudents.map((s) => (
            <li key={s.id} className="flex items-center gap-3 px-5 py-3"><Avatar name={s.name} size={34} /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{s.name}</p><p className="truncate text-xs text-slate-500">{s.batchNames || "Not enrolled yet"}</p></div><span className="text-xs text-slate-400">{fmtDate(s.joinedOn)}</span></li>
          ))}</ul> : <EmptyState compact title="No students yet" />}
        </Card>
        {f ? (
          <Card>
            <CardHeader title="Overdue fees" icon={AlertTriangle} action={<Link to="/fees" className="text-sm font-semibold text-brand-600 hover:text-accent">All</Link>} />
            {data.overdueFees.length ? <ul className="divide-y divide-slate-100">{data.overdueFees.map((o) => (
              <li key={o.id} className="flex items-center gap-3 px-5 py-3"><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-slate-800">{o.studentName}</p><p className="truncate text-xs text-slate-500">{o.courseName} · due {fmtDate(o.dueDate)}</p></div><b className="text-sm text-red-600">{money(o.balance)}</b></li>
            ))}</ul> : <EmptyState compact icon={BadgeCheck} title="No overdue fees" />}
          </Card>
        ) : null}
        <Card className={f ? "" : "xl:col-span-2"}>
          <CardHeader title="Recent activity" icon={Activity} />
          {data.activity.length ? <ul className="space-y-0.5 p-3">{data.activity.map((a, i) => { const I = ACT_ICON[a.type] || Activity; return (
            <li key={`${a.type}-${a.refId}-${i}`} className="flex items-start gap-3 rounded-xl px-2 py-2"><span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><I size={15} /></span><div className="min-w-0"><p className="text-sm text-slate-700">{a.text}</p><p className="text-xs text-slate-400">{relTime(a.happenedAt)}</p></div></li>
          ); })}</ul> : <EmptyState compact title="No activity yet" />}
        </Card>
      </div>
    </>
  );
}

function CoursePerf({ rows }) {
  if (!rows.length) return <EmptyState compact title="No active courses" />;
  return (<>
    <ul className="divide-y divide-slate-100 md:hidden">
      {(rows.some((r) => r.students || r.runningBatches) ? rows.filter((r) => r.students || r.runningBatches) : rows.slice(0, 3)).map((r) => (
        <li key={r.id} className="px-4 py-3">
          <p className="font-semibold text-slate-800">{r.name}</p>
          <p className="mt-0.5 text-xs text-slate-500">{r.runningBatches} batches · {r.students} students · attendance {r.attendancePct == null ? "—" : `${r.attendancePct}%`} · avg score {r.avgScorePct == null ? "—" : `${r.avgScorePct}%`}</p>
        </li>
      ))}
    </ul>
    <div className="hidden overflow-x-auto md:block">
      <table className="w-full min-w-[520px]">
        <thead><tr><th className="th">Course</th><th className="th">Running batches</th><th className="th">Students</th><th className="th">Attendance</th><th className="th">Avg score</th></tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.id}><td className="td border-b border-slate-100 font-medium text-slate-800">{r.name}</td><td className="td border-b border-slate-100">{r.runningBatches}</td><td className="td border-b border-slate-100">{r.students}</td>
            <td className="td border-b border-slate-100">{r.attendancePct == null ? "—" : `${r.attendancePct}%`}</td><td className="td border-b border-slate-100">{r.avgScorePct == null ? "—" : `${r.avgScorePct}%`}</td></tr>
        ))}</tbody>
      </table>
    </div>
  </>);
}
