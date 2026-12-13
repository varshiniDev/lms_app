// Student progress: attendance, assignments and scores per student, with an at-risk flag.
import { TrendingDown, TrendingUp, Minus, Users, AlertTriangle, CheckCircle2, Eye } from "lucide-react";
import { useState } from "react";
import { useFetch, useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { toOptions } from "../../config/options";
import { Card, PageHeader, Progress, StatCard, StatusBadge, EmptyState, ErrorState } from "../../components/ui/ui";
import { DataTable } from "../../components/ui/DataTable";
import { Select } from "../../components/ui/Form";

const Trend = ({ t }) => (t === "up" ? <TrendingUp size={16} className="text-emerald-500" /> : t === "down" ? <TrendingDown size={16} className="text-rose-500" /> : t === "flat" ? <Minus size={16} className="text-slate-400" /> : null);

export default function Monitoring() {
  const { user } = useAuth();
  const student = user.kind === "student";
  const { batches = [] } = useLookups("batches");
  const [batchId, setBatchId] = useState("");
  const [status, setStatus] = useState("");
  const m = useFetch("/monitoring", { batchId });
  const rows = (m.data?.rows || []).filter((r) => !status || r.status === status);
  const s = m.data?.summary;

  const columns = [
    { key: "name", label: "Student", primary: true, render: (r) => <div><p className="font-semibold text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.studentCode} · {r.batchName}</p></div> },
    { key: "attendancePct", label: "Attendance", render: (r) => <div className="w-32"><p className="text-sm">{r.attendancePct == null ? "—" : `${r.attendancePct}%`} <span className="text-xs text-slate-400">({r.attended}/{r.classesHeld})</span></p>{r.attendancePct != null && <Progress value={r.attendancePct} tone={r.attendancePct < 75 ? "red" : "green"} />}</div> },
    { key: "submitted", label: "Assignments", render: (r) => `${r.submitted} / ${r.assignmentsDue} due` },
    { key: "avgScore", label: "Average score", render: (r) => <span className="inline-flex items-center gap-1.5">{r.avgScore == null ? "—" : `${r.avgScore}%`} <Trend t={r.trend} /></span> },
    { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
  ];

  return (
    <div className="page space-y-5">
      <PageHeader title={student ? "My progress" : "Student progress"} subtitle="At risk = attendance below 75% or average score below 50%. Watch = below 85% / 65%." icon={TrendingUp}
        actions={!student && <>
          <Select aria-label="Batch" className="!w-auto min-w-[11rem]" value={batchId} onChange={(e) => setBatchId(e.target.value)} options={toOptions(batches)} placeholder="All running batches" />
          <Select aria-label="Status" className="!w-auto" value={status} onChange={(e) => setStatus(e.target.value)} options={["At risk", "Watch", "Good", "No data"].map((x) => ({ value: x, label: x }))} placeholder="Any status" />
        </>} />
      {m.error ? <ErrorState message={m.error} onRetry={m.reload} /> : <>
        {!student && s && (
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Students" value={s.students} icon={Users} />
            <StatCard label="Average attendance" value={s.avgAttendance == null ? "—" : `${s.avgAttendance}%`} icon={CheckCircle2} tone="emerald" />
            <StatCard label="At risk" value={s.atRisk} icon={AlertTriangle} tone="rose" onClick={() => setStatus("At risk")} />
            <StatCard label="Watch" value={s.watch} icon={Eye} tone="accent" onClick={() => setStatus("Watch")} />
          </div>
        )}
        <Card className="overflow-hidden">
          <DataTable columns={columns} rows={rows} loading={m.loading} rowKey={(r) => `${r.batchId}-${r.studentId}`}
            empty={<EmptyState icon={Users} title={student ? "No progress data yet" : "No students to show"} text="Progress appears once classes, assignments and assessments are recorded." />} />
        </Card>
      </>}
    </div>
  );
}
