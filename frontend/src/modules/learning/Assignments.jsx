import { useNavigate } from "react-router-dom";
import { FileText } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { Badge, StatusBadge } from "../../components/ui/ui";
import { useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { ASSIGNMENT_STATUS, toOptions } from "../../config/options";
import { fmtDate, todayISO } from "../../lib/format";

export default function Assignments() {
  const nav = useNavigate();
  const { user } = useAuth();
  const student = user.kind === "student";
  const { batches = [] } = useLookups("batches");
  const fields = [
    { name: "title", label: "Title", required: true, full: true },
    { name: "batchId", label: "Batch", type: "select", required: true, options: toOptions(batches.filter((b) => b.status !== "Completed")) },
    { name: "dueDate", label: "Due date", type: "date", required: true },
    { name: "maxMarks", label: "Maximum marks", type: "number", min: 1 },
    { name: "status", label: "Status", type: "select", options: ASSIGNMENT_STATUS, placeholder: false },
    { name: "acceptsFiles", label: "Files", type: "checkbox", checkLabel: "Students can attach a file", full: true },
    { name: "description", label: "Instructions", type: "textarea", rows: 6 },
  ];
  const due = (r) => {
    const overdue = r.status === "Open" && r.dueDate < todayISO();
    return <span className={overdue ? "font-semibold text-red-600" : ""}>{fmtDate(r.dueDate)}</span>;
  };
  const columns = [
    { key: "title", label: "Assignment", sortable: true, primary: true, render: (r) => <div><p className="font-semibold text-slate-800">{r.title}</p><p className="text-xs text-slate-500">{r.batchName} · {r.maxMarks} marks</p></div>, export: (r) => r.title },
    { key: "dueDate", label: "Due", sortable: true, render: due, export: (r) => r.dueDate },
    ...(student ? [
      { key: "myStatus", label: "My submission", render: (r) => (r.myStatus ? <StatusBadge value={r.myStatus} /> : r.status === "Open" ? <Badge tone="orange">To do</Badge> : <Badge>Not submitted</Badge>) },
      { key: "myMarks", label: "Marks", render: (r) => (r.myMarks != null ? `${r.myMarks} / ${r.maxMarks}` : "—") },
    ] : [
      { key: "submissionCount", label: "Submitted", render: (r) => `${r.submissionCount} / ${r.studentCount}` },
      { key: "toGradeCount", label: "To grade", render: (r) => (r.toGradeCount ? <Badge tone="orange">{r.toGradeCount}</Badge> : <span className="text-slate-400">0</span>) },
    ]),
    { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> },
  ];
  return (
    <ResourcePage title="Assignments" subtitle={student ? "Submit your work before the due date." : "Homework and projects with student submissions and grading."} icon={FileText}
      path="/assignments" screen="assignments" columns={columns} fields={fields} defaults={{ status: "Open", maxMarks: "100", acceptsFiles: true }}
      exportName="assignments" searchPlaceholder="Search assignment or batch..." addLabel="New assignment"
      filters={[{ key: "batchId", label: "Batch", options: toOptions(batches) }, { key: "status", label: "Status", options: ASSIGNMENT_STATUS }, ...(student ? [] : [{ key: "toGrade", label: "Needs grading", options: [{ value: "true", label: "Yes" }] }])]}
      onRowClick={(r) => nav(`/assignments/${r.id}`)} labelOf={(r) => r.title}
      rowActions={(r) => <button className="btn btn-ghost !h-8 !px-2.5 !text-xs" onClick={() => nav(`/assignments/${r.id}`)}>{student ? "Open" : "Submissions"}</button>}
      emptyText={student ? "No assignments yet." : "Create an assignment for a batch; students submit online and you grade here."}
    />
  );
}
