import { useState } from "react";
import { Link } from "react-router-dom";
import { ListTree, CheckCircle2, Clock, Percent } from "lucide-react";
import PageHeader from "../../components/common/PageHeader";
import StatCard from "../../components/common/StatCard";
import ExportMenu from "../../components/common/ExportMenu";
import SyllabusTree from "../../components/lms/SyllabusTree";
import { useDb } from "../../hooks/useDb";
import { useAuth } from "../../context/AuthContext";
import { remove } from "../../services/store";
import { errMsg } from "../../services/api";
import { useToast, confirmBox } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { buildTree, flatten, progress } from "../../lib/syllabus";
import { fmtDate } from "../../lib/format";

// Batch-wise syllabus progress: what has been closed, on which day, and what the class notes said that day
export default function SyllabusProgress() {
  const db = useDb(); const { user } = useAuth(); const toast = useToast(); const batches = db.batches.filter((b) => b.status !== "Upcoming" || db.closures.some((c) => c.batchId === b.id));
  const [sel, setSel] = useState(""); const batch = batches.find((b) => b.id === Number(sel)) || batches[0]; const student = user?.kind === "student";
  if (!batch) return <div className="space-y-5"><PageHeader title={student ? "My syllabus" : "Syllabus progress"} /><div className="card p-10 text-center text-slate-400">No batches yet.</div></div>;
  const course = db.courses.find((c) => c.id === batch.courseId); const roots = buildTree(db.topics.filter((t) => t.courseId === batch.courseId));
  const closures = db.closures.filter((c) => c.batchId === batch.id); const map = new Map(closures.map((c) => [c.topicId, c])); const pr = progress(roots, new Set(map.keys()));
  const byDay = Object.entries(closures.reduce((a, c) => ({ ...a, [c.date]: [...(a[c.date] || []), c] }), {})).sort((a, b) => b[0].localeCompare(a[0]));
  const nodes = new Map(flatten(roots).map((n) => [n.id, n]));
  const exportRows = flatten(roots).map((n) => ({ num: n.num, title: n.title, status: n.children.length ? "" : map.has(n.id) ? "Closed" : "Pending", date: map.get(n.id)?.date || "" }));
  const reopen = async (cl) => { if (!(await confirmBox("Re-open this topic?", "It will count as not yet covered for this batch.", "Yes, re-open"))) return; try { await remove("closures", cl.id); toast("Topic re-opened"); } catch (e) { toast(errMsg(e), "error"); } };
  return (
    <div className="space-y-5 w-full">
      <PageHeader title={student ? "My syllabus" : "Syllabus progress"} subtitle={`${course?.name || ""} - topics closed day by day`}>
        <select className="input !w-auto" value={batch.id} onChange={(e) => setSel(e.target.value)}>{batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select>
        {!student && <Link to="/attendance" className="btn btn-ghost">Close today's topics</Link>}
        <ExportMenu columns={[{ key: "num", label: "No." }, { key: "title", label: "Topic" }, { key: "status", label: "Status" }, { key: "date", label: "Closed on" }]} rows={exportRows} filename={`syllabus-progress-${batch.name}`} title={`Syllabus progress - ${batch.name}`} />
      </PageHeader>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4"><StatCard label="Completed" value={`${pr.pct}%`} icon={Percent} tone="green" /><StatCard label="Topics closed" value={pr.done} icon={CheckCircle2} tone="blue" /><StatCard label="Remaining" value={pr.total - pr.done} icon={Clock} tone="yellow" /><StatCard label="Total topics" value={pr.total} icon={ListTree} tone="purple" /></div>
      <div className="card p-4"><div className="mb-1 flex justify-between text-sm"><b>Overall progress</b><span>{pr.done} of {pr.total} topics</span></div><div className="h-3 rounded-full bg-slate-100"><div className="h-3 rounded-full bg-emerald-500 transition-all" style={{ width: `${pr.pct}%` }} /></div></div>
      <div className="grid gap-5 xl:grid-cols-3">
        <div className="card p-4 sm:p-5 xl:col-span-2"><h3 className="mb-3 font-bold text-slate-900">Syllabus tree</h3><SyllabusTree key={batch.id} roots={roots} mode="view" closures={map} onReopen={can(user, "syllabus", "delete") ? reopen : undefined} /></div>
        <div className="card p-4 sm:p-5"><h3 className="mb-3 font-bold text-slate-900">Class-by-class log</h3>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
            {!byDay.length && <p className="py-6 text-center text-sm text-slate-400">No topics closed yet.</p>}
            {byDay.map(([day, items]) => { const n = db.notes.find((x) => x.batchId === batch.id && x.date === day); return (
              <div key={day} className="rounded-xl border border-slate-200 p-3"><div className="mb-1 flex items-center justify-between"><b className="text-sm text-slate-900">{fmtDate(day)}</b><span className="text-xs text-slate-500">{items.length} topics</span></div>
                <ul className="space-y-1 text-sm text-slate-700">{items.map((c) => <li key={c.id} className="flex gap-2"><CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600" /><span><span className="text-xs font-bold text-slate-400">{nodes.get(c.topicId)?.num}</span> {nodes.get(c.topicId)?.title}</span></li>)}</ul>
                {n?.content && <p className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600"><b>Notes:</b> {n.content}</p>}{n?.homework && <p className="mt-1 rounded-lg bg-amber-50 p-2 text-xs text-amber-800"><b>Homework:</b> {n.homework}</p>}
              </div>); })}
          </div></div>
      </div>
    </div>
  );
}
