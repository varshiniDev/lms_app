// Enter marks for every student of the batch at once; grades come from the server (A+ >= 90% ... F < 50%).
import { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Award, Save } from "lucide-react";
import api, { unwrap } from "../../services/api";
import { useFetch } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { fmtDate } from "../../lib/format";
import { Avatar, Badge, Card, DetailList, EmptyState, ErrorState, PageHeader, Skeleton, Spinner, StatCard } from "../../components/ui/ui";
import { GradeBadge } from "./Assessments";

export default function AssessmentResults() {
  const { id } = useParams();
  const { user } = useAuth();
  const ui = useToast();
  const d = useFetch(`/assessments/${id}/results`);
  const [marks, setMarks] = useState({});
  const [busy, setBusy] = useState(false);
  const initial = useMemo(() => Object.fromEntries((d.data?.results || []).map((r) => [r.studentId, r.marks == null ? "" : String(r.marks)])), [d.data]);
  useEffect(() => setMarks(initial), [initial]);

  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  if (!d.data) return <Skeleton className="h-80" />;
  const a = d.data.assessment;
  const rows = d.data.results;
  const student = user.kind === "student";
  const editable = !student && can(user, "assessments", "edit");
  const changed = rows.filter((r) => (marks[r.studentId] ?? "") !== (initial[r.studentId] ?? ""));
  const invalid = rows.filter((r) => marks[r.studentId] !== "" && marks[r.studentId] != null && (Number(marks[r.studentId]) < 0 || Number(marks[r.studentId]) > a.maxMarks || Number.isNaN(Number(marks[r.studentId]))));
  const entered = rows.filter((r) => r.marks != null);
  const avg = entered.length ? Math.round(entered.reduce((s, r) => s + (100 * r.marks) / a.maxMarks, 0) / entered.length) : null;

  const save = async () => {
    setBusy(true);
    try {
      const results = changed.map((r) => ({ studentId: r.studentId, marks: marks[r.studentId] === "" ? null : Number(marks[r.studentId]) }));
      d.setData(unwrap(await api.put(`/assessments/${a.id}/results`, { results })));
      ui.success("Marks saved.");
    } catch (x) { ui.error(x); } finally { setBusy(false); }
  };

  return (
    <div className="page space-y-5">
      <Link to="/assessments" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} /> All assessments</Link>
      <PageHeader title={a.title} subtitle={`${a.batchName} · ${a.kind} · ${fmtDate(a.assessedOn)} · out of ${a.maxMarks}`} icon={Award}
        actions={editable && <button className="btn btn-primary" onClick={save} disabled={busy || !changed.length || invalid.length > 0}>{busy ? <Spinner size={16} /> : <Save size={16} />} Save marks{changed.length ? ` (${changed.length})` : ""}</button>} />
      {student ? (
        <Card className="p-5">{rows[0] ? <DetailList items={[["Marks", `${rows[0].marks} / ${a.maxMarks}`], ["Grade", <GradeBadge key="g" grade={rows[0].grade} />], ["Remarks", rows[0].remarks]]} /> : <EmptyState compact title="Your result is not entered yet" />}</Card>
      ) : <>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Results entered" value={`${entered.length} / ${rows.length}`} icon={Award} />
          <StatCard label="Class average" value={avg == null ? "—" : `${avg}%`} tone="accent" icon={Award} />
          <StatCard label="Pass (C or better)" value={entered.filter((r) => r.grade && r.grade !== "F").length} tone="emerald" icon={Award} />
        </div>
        <Card className="overflow-hidden">
          {!rows.length ? <EmptyState title="No students in this batch" /> : (
            <ul className="divide-y divide-slate-100">
              {rows.map((r) => {
                const bad = invalid.includes(r);
                return (
                  <li key={r.studentId} className="flex items-center gap-3 px-4 py-3">
                    <Avatar name={r.studentName} size={36} />
                    <div className="min-w-0 flex-1"><p className="truncate font-medium text-slate-800">{r.studentName}</p><p className="text-xs text-slate-500">{r.studentCode}</p></div>
                    <GradeBadge grade={r.grade} />
                    {editable ? (
                      <div className="flex items-center gap-1.5">
                        <input type="number" inputMode="decimal" min="0" max={a.maxMarks} step="0.5" aria-label={`Marks for ${r.studentName}`} value={marks[r.studentId] ?? ""}
                          onChange={(e) => setMarks((m) => ({ ...m, [r.studentId]: e.target.value }))}
                          className={`input !h-10 !w-24 text-right ${bad ? "!border-red-400" : ""}`} placeholder="—" />
                        <span className="w-10 text-sm text-slate-400">/ {a.maxMarks}</span>
                      </div>
                    ) : <span className="text-sm font-semibold">{r.marks ?? "—"} / {a.maxMarks}</span>}
                  </li>
                );
              })}
            </ul>
          )}
          {invalid.length > 0 && <p className="border-t border-slate-100 bg-red-50 px-4 py-2 text-sm text-red-700">Marks must be between 0 and {a.maxMarks}.</p>}
          {editable && <p className="border-t border-slate-100 px-4 py-2.5 text-xs text-slate-500">Clear a box to remove that student's result. <Badge tone="blue">A+ ≥ 90%</Badge> <Badge tone="blue">A ≥ 80%</Badge> <Badge tone="blue">B+ ≥ 70%</Badge> <Badge tone="blue">B ≥ 60%</Badge> <Badge tone="amber">C ≥ 50%</Badge> <Badge tone="red">F</Badge></p>}
        </Card>
      </>}
    </div>
  );
}
