import { useNavigate } from "react-router-dom";
import { CalendarDays, Layers, ListTree, Video } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { Badge, DetailList, Progress, StatusBadge } from "../../components/ui/ui";
import { useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { BATCH_STATUS, MODES, toOptions } from "../../config/options";
import { fmtDate, fmtSlot } from "../../lib/format";

export default function Batches() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { courses = [], trainers = [] } = useLookups(user.kind === "student" ? null : "courses,trainers");
  const fields = [
    { name: "name", label: "Batch name", required: true, placeholder: "e.g. FSPY-JAN-26 Morning" },
    { name: "courseId", label: "Course", type: "select", required: true, options: toOptions(courses, (c) => `${c.name} (${c.code})`) },
    { name: "trainerId", label: "Trainer", type: "select", options: toOptions(trainers), placeholder: "Not assigned yet" },
    { name: "mode", label: "Mode", type: "select", options: MODES, placeholder: false },
    { name: "meetLink", label: "Google Meet link", type: "url", required: true, full: true, placeholder: "https://meet.google.com/abc-defg-hij", hint: "Every batch (online and offline) uses a Meet so classes can be recorded." },
    { name: "room", label: "Classroom", placeholder: "For offline batches", show: (v) => v.mode === "Offline" },
    { name: "capacity", label: "Capacity", type: "number", min: 1 },
    { name: "classDays", label: "Class days", type: "days" },
    { name: "startTime", label: "Class starts", type: "time" },
    { name: "endTime", label: "Class ends", type: "time" },
    { name: "startDate", label: "Start date", type: "date", required: true },
    { name: "endDate", label: "End date", type: "date" },
    { name: "status", label: "Status", type: "select", options: BATCH_STATUS, placeholder: false },
  ];
  const columns = [
    { key: "name", label: "Batch", sortable: true, primary: true, export: (r) => r.name,
      render: (r) => <div><p className="font-semibold text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.courseName}</p></div> },
    { key: "trainerName", label: "Trainer", sortable: true, render: (r) => r.trainerName || <span className="text-slate-400">Not assigned</span> },
    { key: "classDays", label: "Timetable", render: (r) => (r.classDays?.length ? <div><p className="text-sm">{r.classDays.join(", ")}</p><p className="text-xs text-slate-500">{fmtSlot(r.startTime, r.endTime)}</p></div> : <span className="text-slate-400">Not set</span>), export: (r) => `${(r.classDays || []).join(" ")} ${r.startTime || ""}-${r.endTime || ""}` },
    { key: "mode", label: "Mode", render: (r) => <StatusBadge value={r.mode} /> },
    { key: "enrolledCount", label: "Students", sortable: true, render: (r) => <div className="w-24"><p className="text-sm">{r.enrolledCount} / {r.capacity}</p><Progress value={Math.round((100 * r.enrolledCount) / (r.capacity || 1))} tone="brand" /></div>, export: (r) => r.enrolledCount },
    { key: "startDate", label: "Starts", sortable: true, render: (r) => fmtDate(r.startDate) },
    { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> },
  ];
  return (
    <ResourcePage title="Batches" subtitle={user.kind === "student" ? "Batches you are enrolled in" : "Groups of students taking a course together, with their timetable and Meet link."} icon={Layers}
      path="/batches" screen="batches" columns={columns} fields={fields} defaults={{ mode: "Online", status: "Upcoming", capacity: "20", classDays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] }}
      exportName="batches" searchPlaceholder="Search batch, course or trainer..." addLabel="Add batch"
      filters={[
        { key: "status", label: "Status", options: BATCH_STATUS }, { key: "mode", label: "Mode", options: MODES },
        ...(courses.length ? [{ key: "courseId", label: "Course", options: toOptions(courses) }] : []),
        ...(trainers.length ? [{ key: "trainerId", label: "Trainer", options: toOptions(trainers) }] : []),
      ]}
      emptyText="Create a batch to schedule classes. Class days are generated automatically from the timetable."
      rowActions={(r) => <>
        <button className="icon-btn text-brand-600" title="Classes" aria-label="Classes" onClick={() => nav(`/classes?batchId=${r.id}`)}><CalendarDays size={16} /></button>
        <button className="icon-btn text-brand-600" title="Syllabus progress" aria-label="Syllabus progress" onClick={() => nav(`/syllabus?batchId=${r.id}`)}><ListTree size={16} /></button>
      </>}
      detail={{
        render: (r) => (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2"><StatusBadge value={r.status} /><StatusBadge value={r.mode} /><Badge tone="blue">{r.enrolledCount} / {r.capacity} students</Badge></div>
            <DetailList items={[
              ["Course", r.courseName], ["Trainer", r.trainerName || "Not assigned"], ["Class days", r.classDays?.join(", ") || "Not set"], ["Time", fmtSlot(r.startTime, r.endTime)],
              ["Starts", fmtDate(r.startDate)], ["Ends", fmtDate(r.endDate)], r.room && ["Classroom", r.room],
              r.meetLink && ["Google Meet", <a key="m" href={r.meetLink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-medium text-brand-600 hover:underline"><Video size={14} /> {r.meetCode || "Open link"}</a>],
            ]} />
            <div className="flex flex-wrap gap-2">
              <button className="btn btn-ghost" onClick={() => nav(`/classes?batchId=${r.id}`)}><CalendarDays size={16} /> Classes</button>
              <button className="btn btn-ghost" onClick={() => nav(`/syllabus?batchId=${r.id}`)}><ListTree size={16} /> Syllabus progress</button>
            </div>
          </div>
        ),
      }}
    />
  );
}
