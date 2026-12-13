import { Layers, Radio, CalendarClock, Users, Video } from "lucide-react";
import EntityPage from "../../components/common/EntityPage";
import Badge from "../../components/common/Badge";
import { useDb, useLookup } from "../../hooks/useDb";
import { useAuth } from "../../context/AuthContext";
import { BATCH_MODES, WEEKDAYS } from "../../config/constants";
import { fmtDate, todayISO } from "../../lib/format";

export default function Batches() {
  const { user } = useAuth(); const db = useDb(); const courses = useLookup("courses"); const staff = useLookup("staff");
  const enrolled = (b) => db.enrollments.filter((e) => e.batchId === b.id && e.status === "Active").length;
  const columns = [
    { key: "name", label: "Batch", render: (r) => <b className="text-slate-900">{r.name}</b>, export: (r) => r.name },
    { key: "course", label: "Course", render: (r) => courses.get(r.courseId)?.name, export: (r) => courses.get(r.courseId)?.name || "" },
    { key: "trainer", label: "Instructor", hide: "md", render: (r) => staff.get(r.staffId)?.name, export: (r) => staff.get(r.staffId)?.name || "" },
    { key: "sched", label: "Schedule", hide: "md", render: (r) => `${r.days || "-"} ${r.startTime || ""}${r.endTime ? `-${r.endTime}` : ""}`, export: (r) => `${r.days} ${r.startTime || ""}-${r.endTime || ""}` },
    { key: "mode", label: "Mode", render: (r) => <div className="flex items-center gap-2"><Badge>{r.mode}</Badge>{r.mode === "Online" && r.meetLink && <a title="Open Google Meet" className="text-sky-600" href={r.meetLink} target="_blank" rel="noreferrer"><Video size={16} /></a>}</div>, export: (r) => (r.mode === "Online" ? `Online - ${r.meetLink}` : `Offline - ${r.room || ""}`) },
    { key: "seats", label: "Seats", render: (r) => <span className={enrolled(r) >= r.capacity ? "font-bold text-red-600" : ""}>{enrolled(r)}/{r.capacity}</span>, export: (r) => `${enrolled(r)}/${r.capacity}`, sort: enrolled },
    { key: "startDate", label: "Start", hide: "lg", render: (r) => fmtDate(r.startDate), export: (r) => r.startDate }, { key: "status", label: "Status", render: (r) => <Badge>{r.status}</Badge> },
  ];
  const fields = [
    { key: "name", label: "Batch name", required: true }, { key: "courseId", label: "Course", type: "select", required: true, options: db.courses.map((c) => ({ value: c.id, label: c.name })), display: (r) => courses.get(r.courseId)?.name },
    { key: "staffId", label: "Instructor", type: "select", options: db.staff.filter((s) => s.designation.includes("Instructor")).map((s) => ({ value: s.id, label: s.name })), display: (r) => staff.get(r.staffId)?.name },
    { key: "mode", label: "Batch type", type: "select", required: true, options: BATCH_MODES.map((m) => ({ value: m, label: m === "Online" ? "Online (Google Meet)" : "Offline (classroom)" })), display: (r) => r.mode },
    { key: "meetLink", label: "Google Meet link", placeholder: "https://meet.google.com/abc-defg-hij", full: true, showIf: (v) => v.mode === "Online", display: (r) => r.meetLink || "-" },
    { key: "room", label: "Classroom / venue", placeholder: "e.g. Lab 2, 1st floor", full: true, showIf: (v) => v.mode === "Offline", display: (r) => r.room || "-" },
    { key: "daysList", label: "Class days", type: "checks", options: WEEKDAYS.map((d) => ({ value: d, label: d })), full: true, display: (r) => r.days || "-" },
    { key: "startTime", label: "Class start time", type: "time", display: (r) => r.startTime || "-" }, { key: "endTime", label: "Class end time", type: "time", display: (r) => r.endTime || "-" },
    { key: "capacity", label: "Capacity", type: "number" }, { key: "startDate", label: "Start date", type: "date", required: true }, { key: "endDate", label: "End date", type: "date" },
    { key: "status", label: "Status", type: "select", options: ["Upcoming", "Active", "Completed"] },
  ];
  const stats = (rows) => [
    { label: "Batches", value: rows.length, icon: Layers, tone: "blue" }, { label: "Running", value: rows.filter((r) => r.status === "Active").length, icon: Radio, tone: "green" },
    { label: "Online", value: rows.filter((r) => r.mode === "Online").length, icon: Video, tone: "purple", hint: `${rows.filter((r) => r.mode === "Offline").length} offline` },
    { label: "Seats filled", value: `${rows.reduce((a, b) => a + enrolled(b), 0)}/${rows.reduce((a, b) => a + b.capacity, 0)}`, icon: Users, tone: "yellow" },
  ];
  const parseDays = (s) => (s || "").split(",").map((x) => x.trim()).filter((x) => WEEKDAYS.includes(x));
  return <EntityPage title="Batches" subtitle="Online (Google Meet) and offline batches with class days and timing" singular="Batch" collection="batches" columns={user?.kind === "student" ? columns.filter((c) => c.key !== "seats") : columns} fields={fields} stats={stats}
    filters={[{ key: "status", label: "Status", options: ["Upcoming", "Active", "Completed"] }, { key: "mode", label: "Type", options: BATCH_MODES }]}
    defaults={{ status: "Upcoming", capacity: 30, mode: "Online", daysList: ["Mon", "Wed", "Fri"], startTime: "10:00", endTime: "11:30", startDate: todayISO() }}
    toForm={(r) => ({ ...r, daysList: parseDays(r.days) })}
    prepare={(v) => ({ ...v, days: WEEKDAYS.filter((d) => (v.daysList || []).includes(d)).join(","), meetLink: v.mode === "Online" ? v.meetLink || "" : "", room: v.mode === "Offline" ? v.room || "" : "" })} />;
}
