import { StickyNote, CalendarDays, Layers } from "lucide-react";
import EntityPage from "../../components/common/EntityPage";
import { useDb, useLookup } from "../../hooks/useDb";
import { fmtDate, todayISO } from "../../lib/format";

// Daily class notes. Instructors usually post them at the end of the class (Attendance & class), and can also add/edit here.
export default function Notes() {
  const db = useDb(); const batches = useLookup("batches"); const today = todayISO();
  const columns = [
    { key: "date", label: "Date", render: (r) => <b className="text-slate-900">{fmtDate(r.date)}</b>, export: (r) => r.date }, { key: "batch", label: "Batch", render: (r) => batches.get(r.batchId)?.name, export: (r) => batches.get(r.batchId)?.name || "" },
    { key: "content", label: "Notes", render: (r) => <span className="block max-w-md whitespace-normal text-slate-700">{(r.content || "-").slice(0, 220)}{r.content?.length > 220 ? "..." : ""}</span>, export: (r) => r.content },
    { key: "homework", label: "Homework", hide: "md", render: (r) => <span className="block max-w-xs whitespace-normal text-slate-600">{(r.homework || "-").slice(0, 140)}</span>, export: (r) => r.homework }, { key: "postedByName", label: "Posted by", hide: "lg" },
  ];
  const fields = [
    { key: "batchId", label: "Batch", type: "select", required: true, options: db.batches.map((b) => ({ value: b.id, label: b.name })), display: (r) => batches.get(r.batchId)?.name }, { key: "date", label: "Class date", type: "date", required: true },
    { key: "content", label: "Notes / what was taught", type: "textarea", required: true }, { key: "homework", label: "Homework (optional)", type: "textarea" },
  ];
  const stats = (rows) => [{ label: "Notes posted", value: rows.length, icon: StickyNote, tone: "blue" }, { label: "Today", value: rows.filter((r) => r.date === today).length, icon: CalendarDays, tone: "green" }, { label: "Batches covered", value: new Set(rows.map((r) => r.batchId)).size, icon: Layers, tone: "purple" }];
  return <EntityPage title="Class notes" subtitle="Daily notes and homework posted for each batch" singular="Class note" collection="notes" columns={columns} fields={fields} stats={stats} defaults={{ date: today }} filters={[{ key: "batchId", label: "Batch", options: db.batches.map((b) => ({ value: b.id, label: b.name })) }]} />;
}
