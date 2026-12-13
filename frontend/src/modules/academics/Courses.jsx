import { useNavigate } from "react-router-dom";
import { BookOpen, ListTree } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { StatusBadge } from "../../components/ui/ui";
import { useAuth } from "../../context/AuthContext";
import { COURSE_LEVELS, COURSE_STATUS } from "../../config/options";
import { money } from "../../lib/format";

const fields = [
  { name: "name", label: "Course name", required: true, full: true },
  { name: "code", label: "Code", required: true, placeholder: "e.g. FSPY", hint: "Letters and numbers; shown on certificates" },
  { name: "level", label: "Level", type: "select", options: COURSE_LEVELS, placeholder: false },
  { name: "durationWeeks", label: "Duration (weeks)", type: "number", min: 1 },
  { name: "fee", label: "Course fee (₹)", type: "number", min: 0, step: "0.01" },
  { name: "status", label: "Status", type: "select", options: COURSE_STATUS, placeholder: false },
  { name: "description", label: "Description", type: "textarea" },
];

export default function Courses() {
  const nav = useNavigate();
  const { user } = useAuth();
  const staff = user.kind !== "student";
  const columns = [
    { key: "name", label: "Course", sortable: true, primary: true, export: (r) => r.name,
      render: (r) => <div><p className="font-semibold text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.code} · {r.level}</p></div> },
    { key: "durationWeeks", label: "Duration", render: (r) => `${r.durationWeeks} weeks`, export: (r) => r.durationWeeks },
    { key: "moduleCount", label: "Syllabus", render: (r) => <span className="chip"><ListTree size={13} /> {r.moduleCount} modules · {r.topicCount} topics</span>, export: (r) => `${r.moduleCount} modules / ${r.topicCount} topics` },
    ...(staff ? [{ key: "batchCount", label: "Batches" }] : []),
    ...(user.isAdmin || user.kind === "custom" ? [{ key: "fee", label: "Fee", sortable: true, render: (r) => (Number(r.fee) ? money(r.fee) : <span className="text-slate-400">Not set</span>), export: (r) => r.fee }] : []),
    { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> },
  ];
  return (
    <ResourcePage title="Courses" subtitle="Programmes offered by the academy, each with its syllabus tree." icon={BookOpen}
      path="/courses" screen="courses" columns={columns} fields={fields} defaults={{ level: "Beginner", status: "Active", durationWeeks: "12", fee: "0" }}
      exportName="courses" searchPlaceholder="Search course name or code..." sort="name" order="asc" addLabel="Add course"
      filters={[{ key: "status", label: "Status", options: COURSE_STATUS }, { key: "level", label: "Level", options: COURSE_LEVELS }]}
      onRowClick={(r) => nav(`/courses/${r.id}`)}
      rowActions={(r) => <button className="btn btn-ghost !h-8 !px-2.5 !text-xs" onClick={() => nav(`/courses/${r.id}`)}><ListTree size={14} /> Syllabus</button>}
      detail={{ items: (r) => [["Code", r.code], ["Level", r.level], ["Duration", `${r.durationWeeks} weeks`], ["Fee", money(r.fee)], ["Status", r.status], ["Description", r.description]] }}
      emptyText="Add a course, then build or import its syllabus."
    />
  );
}
