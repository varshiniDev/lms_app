import { useState } from "react";
import { Eye, TrendingUp, TrendingDown, Minus, Percent, Award, AlertTriangle, ListChecks } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import StatCard from "../../components/common/StatCard";
import DataTable from "../../components/common/DataTable";
import Modal from "../../components/common/Modal";
import Badge from "../../components/common/Badge";
import { PersonCell } from "../../components/common/Avatar";
import { ChartCard, Lines, Donut } from "../../components/charts/Charts";
import { useDb } from "../../hooks/useDb";
import { useAuth } from "../../context/AuthContext";
import { attStats } from "../../lib/metrics";
import { batchProgress } from "../../lib/syllabus";
import { fmtDate, pct, sum } from "../../lib/format";

const statusOf = (avg, tests, att) => ((tests && avg < 50) || (att.total && att.pct < 75) ? "At risk" : avg >= 80 && (att.pct >= 90 || !att.total) ? "Excellent" : "On track");
function metrics(db, s, batchId) {
  const tests = db.assessments.filter((a) => a.studentId === s.id && a.batchId === batchId).sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id); const ps = tests.map((t) => pct(t.marks, t.maxMarks));
  const att = attStats(db.attendance.filter((a) => a.studentId === s.id && a.batchId === batchId)); const avg = ps.length ? Math.round(sum(ps) / ps.length) : 0;
  const last = ps.length ? ps[ps.length - 1] : null; const trend = ps.length > 1 ? ps[ps.length - 1] - ps[ps.length - 2] : 0;
  return { s, tests, ps, att, avg, last, trend, status: statusOf(avg, ps.length, att) };
}
function Detail({ m, db, batch }) {
  const prog = batchProgress(db, batch);
  const batchAvg = (title) => { const x = db.assessments.filter((a) => a.batchId === batch.id && a.title === title); return x.length > 1 ? Math.round(sum(x, (a) => pct(a.marks, a.maxMarks)) / x.length) : null; };
  const chart = m.tests.map((t, i) => ({ name: `${i + 1}. ${t.title}`.slice(0, 16), "Score %": m.ps[i], "Batch average %": batchAvg(t.title) }));
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Attendance" value={m.att.total ? `${m.att.pct}%` : "-"} icon={Percent} tone={m.att.total && m.att.pct < 75 ? "red" : "green"} /><StatCard label="Average score" value={m.ps.length ? `${m.avg}%` : "-"} icon={Award} tone="purple" hint={`${m.tests.length} tests`} />
        <StatCard label="Last score" value={m.last == null ? "-" : `${m.last}%`} icon={m.trend >= 0 ? TrendingUp : TrendingDown} tone={m.trend < 0 ? "red" : "blue"} hint={m.ps.length > 1 ? `${m.trend >= 0 ? "+" : ""}${m.trend} vs previous` : ""} /><StatCard label="Syllabus covered (batch)" value={`${prog.pct}%`} icon={ListChecks} tone="yellow" hint={`${prog.done}/${prog.total} topics`} /></div>
      <div className="grid gap-4 xl:grid-cols-3">
        <ChartCard title="Score trend" subtitle="Each assessment (%)" className="xl:col-span-2"><Lines data={chart} series={[{ key: "Score %", color: "#FF5A44" }, ...(chart.some((c) => c["Batch average %"] != null) ? [{ key: "Batch average %", color: "#94A3B8" }] : [])]} /></ChartCard>
        <ChartCard title="Attendance"><Donut data={[{ name: "Present", value: m.att.present, color: "#4F9D85" }, { name: "Late", value: m.att.late, color: "#F2B84B" }, { name: "Absent", value: m.att.absent, color: "#FF5A44" }]} center={{ value: m.att.total ? `${m.att.pct}%` : "-", label: "attendance" }} /></ChartCard>
      </div>
      <div className="card overflow-auto"><table className="w-full min-w-max"><thead><tr>{["Assessment", "Date", "Marks", "%", "Grade"].map((h) => <th key={h} className="th">{h}</th>)}</tr></thead><tbody className="divide-y divide-slate-100">
        {[...m.tests].reverse().map((t) => <tr key={t.id}><td className="td font-medium">{t.title}</td><td className="td">{fmtDate(t.date)}</td><td className="td">{t.marks}/{t.maxMarks}</td><td className="td">{pct(t.marks, t.maxMarks)}%</td><td className="td"><Badge tone={t.grade === "F" ? "red" : "green"}>{t.grade}</Badge></td></tr>)}
        {!m.tests.length && <tr><td colSpan={5} className="py-8 text-center text-sm text-slate-400">No assessments yet.</td></tr>}</tbody></table></div>
    </div>
  );
}
// Admin/trainer: batch-wise student monitoring table.  Student: their own progress.
export default function Monitoring() {
  const db = useDb(); const { user } = useAuth(); const student = user?.kind === "student"; const batches = db.batches; const [sel, setSel] = useState(""); const [view, setView] = useState(null);
  const batch = batches.find((b) => b.id === Number(sel)) || batches.find((b) => b.status === "Active") || batches[0];
  if (!batch) return <div className="space-y-5"><PageHeader title={student ? "My progress" : "Progress monitoring"} /><div className="card p-10 text-center text-slate-400">No batches yet.</div></div>;
  const roster = db.enrollments.filter((e) => e.batchId === batch.id && e.status === "Active").map((e) => db.students.find((s) => s.id === e.studentId)).filter(Boolean);
  const rows = roster.map((s) => { const m = metrics(db, s, batch.id); return { id: s.id, m, name: s.name, code: s.studentCode, att: m.att.pct, avg: m.avg, tests: m.ps.length, last: m.last ?? "", trend: m.trend, status: m.status }; });
  const header = <PageHeader title={student ? "My progress" : "Progress monitoring"} subtitle={student ? "Your scores, attendance and syllabus progress" : "Batch-wise performance, attendance and at-risk students"}><select className="input !w-auto" value={batch.id} onChange={(e) => setSel(e.target.value)}>{batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></PageHeader>;
  if (student) { const me = db.students[0]; return <div className="space-y-5 w-full">{header}{me ? <Detail m={metrics(db, me, batch.id)} db={db} batch={batch} /> : <div className="card p-10 text-center text-slate-400">No data yet.</div>}</div>; }
  const columns = [
    { key: "name", label: "Student", render: (r) => <PersonCell name={r.name} sub={r.code} />, export: (r) => r.name }, { key: "code", label: "Student ID", exportOnly: true },
    { key: "att", label: "Attendance", render: (r) => <b className={r.m.att.total && r.att < 75 ? "text-red-600" : "text-emerald-600"}>{r.m.att.total ? `${r.att}%` : "-"}</b>, export: (r) => `${r.att}%` },
    { key: "tests", label: "Tests" }, { key: "avg", label: "Average", render: (r) => (r.tests ? `${r.avg}%` : "-"), export: (r) => (r.tests ? `${r.avg}%` : "") }, { key: "last", label: "Last score", hide: "md", render: (r) => (r.last === "" ? "-" : `${r.last}%`), export: (r) => (r.last === "" ? "" : `${r.last}%`) },
    { key: "trend", label: "Trend", hide: "md", render: (r) => (r.tests < 2 ? <Minus size={16} className="text-slate-300" /> : r.trend >= 0 ? <span className="inline-flex items-center gap-1 text-emerald-600"><TrendingUp size={16} />+{r.trend}</span> : <span className="inline-flex items-center gap-1 text-red-600"><TrendingDown size={16} />{r.trend}</span>), export: (r) => (r.tests < 2 ? "" : r.trend) },
    { key: "status", label: "Status", render: (r) => <Badge>{r.status}</Badge> },
  ];
  const tested = rows.filter((r) => r.tests); const prog = batchProgress(db, batch);
  return (
    <div className="space-y-5 w-full">{header}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Students" value={rows.length} icon={Award} tone="blue" /><StatCard label="Average score" value={tested.length ? `${Math.round(sum(tested, (r) => r.avg) / tested.length)}%` : "-"} icon={TrendingUp} tone="purple" /><StatCard label="At risk" value={rows.filter((r) => r.status === "At risk").length} icon={AlertTriangle} tone="red" hint="Low score or attendance" /><StatCard label="Syllabus covered" value={`${prog.pct}%`} icon={ListChecks} tone="green" hint={`${prog.done}/${prog.total} topics`} /></div>
      <DataTable columns={columns} rows={rows} actions={(r) => <button title="View progress" className="icon-btn text-sky-600" onClick={() => setView(r)}><Eye size={16} /></button>} exportName={`progress-${batch.name}`} exportTitle={`Student progress - ${batch.name}`} emptyText="No students in this batch" />
      {view && <Modal size="lg" title={`${view.name} - ${batch.name}`} onClose={() => setView(null)} footer={<button className="btn btn-ghost" onClick={() => setView(null)}>Close</button>}><Detail m={view.m} db={db} batch={batch} /></Modal>}
    </div>
  );
}
