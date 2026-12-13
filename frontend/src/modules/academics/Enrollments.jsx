import { UserPlus } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { StatusBadge } from "../../components/ui/ui";
import { useLookups } from "../../hooks/useApi";
import { ENROLL_STATUS, MODES, toOptions } from "../../config/options";
import { fmtDate } from "../../lib/format";

export default function Enrollments() {
  const { students = [], batches = [], courses = [] } = useLookups("students,batches,courses");
  const fields = [
    { name: "studentId", label: "Student", type: "select", required: true, options: toOptions(students.filter((s) => s.status === "Active"), (s) => `${s.name} (${s.studentCode})`), readOnlyOnEdit: true, disabled: (_v, m) => m === "edit" },
    { name: "batchId", label: "Batch", type: "select", required: true, options: toOptions(batches.filter((b) => b.status !== "Completed")), readOnlyOnEdit: true, disabled: (_v, m) => m === "edit" },
    { name: "mode", label: "Attends", type: "select", options: MODES, placeholder: false, hint: "Online students get the Meet link during class time" },
    { name: "enrolledOn", label: "Enrolled on", type: "date", hint: "Leave empty for today" },
    { name: "status", label: "Status", type: "select", options: ENROLL_STATUS, placeholder: false },
  ];
  const columns = [
    { key: "studentName", label: "Student", sortable: true, primary: true, render: (r) => <div><p className="font-semibold text-slate-800">{r.studentName}</p><p className="text-xs text-slate-500">{r.studentCode}</p></div>, export: (r) => r.studentName },
    { key: "batchName", label: "Batch", sortable: true },
    { key: "courseName", label: "Course" },
    { key: "mode", label: "Attends", render: (r) => <StatusBadge value={r.mode} /> },
    { key: "enrolledOn", label: "Enrolled", sortable: true, render: (r) => fmtDate(r.enrolledOn) },
    { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> },
  ];
  return (
    <ResourcePage title="Enrollments" subtitle="Which student studies in which batch." icon={UserPlus}
      path="/enrollments" screen="enrollment" columns={columns} fields={fields} defaults={{ mode: "Offline", status: "Active" }}
      exportName="enrollments" searchPlaceholder="Search student, ID, batch or course..." addLabel="Enroll student" labelOf={(r) => `${r.studentName} in ${r.batchName}`}
      filters={[{ key: "status", label: "Status", options: ENROLL_STATUS }, { key: "batchId", label: "Batch", options: toOptions(batches) }, { key: "courseId", label: "Course", options: toOptions(courses) }]}
      emptyText="Enroll a student in a batch to give them classes, recordings and notes."
    />
  );
}
