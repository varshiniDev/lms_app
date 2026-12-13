import { useNavigate } from "react-router-dom";
import { Award } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { Badge } from "../../components/ui/ui";
import { useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { ASSESSMENT_KINDS, toOptions } from "../../config/options";
import { fmtDate } from "../../lib/format";

const gradeTone = (g) => (g === "A+" || g === "A" ? "green" : g === "B+" || g === "B" ? "blue" : g === "C" ? "amber" : g ? "red" : "gray");
export const GradeBadge = ({ grade }) => (grade ? <Badge tone={gradeTone(grade)}>{grade}</Badge> : <span className="text-slate-400">—</span>);

export default function Assessments() {
  const nav = useNavigate();
  const { user } = useAuth();
  const student = user.kind === "student";
  const { batches = [] } = useLookups("batches");
  const fields = [
    { name: "title", label: "Title", required: true, full: true, placeholder: "e.g. Unit test 1 - Python basics" },
    { name: "batchId", label: "Batch", type: "select", required: true, options: toOptions(batches) },
    { name: "kind", label: "Type", type: "select", options: ASSESSMENT_KINDS, placeholder: false },
    { name: "assessedOn", label: "Date", type: "date", required: true },
    { name: "maxMarks", label: "Maximum marks", type: "number", min: 1 },
  ];
  const columns = [
    { key: "title", label: "Assessment", sortable: true, primary: true, render: (r) => <div><p className="font-semibold text-slate-800">{r.title}</p><p className="text-xs text-slate-500">{r.batchName} · {r.kind}</p></div>, export: (r) => r.title },
    { key: "assessedOn", label: "Date", sortable: true, render: (r) => fmtDate(r.assessedOn) },
    { key: "maxMarks", label: "Out of" },
    ...(student ? [
      { key: "myMarks", label: "My marks", render: (r) => (r.myMarks != null ? <b>{r.myMarks}</b> : "—") },
      { key: "myGrade", label: "Grade", render: (r) => <GradeBadge grade={r.myGrade} /> },
    ] : [
      { key: "resultCount", label: "Results entered", render: (r) => `${r.resultCount} / ${r.studentCount}` },
      { key: "avgPct", label: "Class average", render: (r) => (r.avgPct != null ? `${r.avgPct}%` : "—") },
    ]),
  ];
  return (
    <ResourcePage title="Assessments" subtitle={student ? "Your test and exam results." : "Tests, quizzes, exams and projects with marks and grades."} icon={Award}
      path="/assessments" screen="assessments" columns={columns} fields={fields} defaults={{ kind: "Test", maxMarks: "100" }}
      exportName="assessments" searchPlaceholder="Search assessment or batch..." addLabel="New assessment" labelOf={(r) => r.title}
      filters={[{ key: "batchId", label: "Batch", options: toOptions(batches) }, { key: "kind", label: "Type", options: ASSESSMENT_KINDS }]}
      onRowClick={(r) => nav(`/assessments/${r.id}`)}
      rowActions={(r) => !student && <button className="btn btn-ghost !h-8 !px-2.5 !text-xs" onClick={() => nav(`/assessments/${r.id}`)}>Enter marks</button>}
      emptyText={student ? "No results yet." : "Create an assessment, then enter every student's marks in one go. Grades are calculated automatically."}
    />
  );
}
