// Syllabus progress of a batch: which topics are covered, and on which class day.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Circle, ListTree } from "lucide-react";
import { useFetch, useLookups } from "../../hooks/useApi";
import { fmtDay } from "../../lib/format";
import { toOptions } from "../../config/options";
import { Card, EmptyState, ErrorState, PageHeader, Progress, Skeleton } from "../../components/ui/ui";
import { Select } from "../../components/ui/Form";
import { buildTree } from "../academics/CourseSyllabus";

export default function SyllabusProgress() {
  const [sp, setSp] = useSearchParams();
  const { batches = [] } = useLookups("batches");
  const batchId = sp.get("batchId") || "";
  useEffect(() => { if (!batchId && batches.length) setSp({ batchId: String(batches[0].id) }, { replace: true }); }, [batches, batchId, setSp]);
  const p = useFetch(batchId ? `/batches/${batchId}/progress` : null);
  const tree = useMemo(() => buildTree(p.data?.topics), [p.data]);
  const [open, setOpen] = useState({});

  const leavesOf = (n) => (n.children.length ? n.children.flatMap(leavesOf) : [n]);
  const Leaf = ({ n }) => (
    <li className="flex items-start gap-2.5 py-1.5">
      {n.closedSessionId ? <CheckCircle2 size={18} className="mt-px shrink-0 text-emerald-500" /> : <Circle size={18} className="mt-px shrink-0 text-slate-300" />}
      <span className={`flex-1 text-sm ${n.closedSessionId ? "text-slate-800" : "text-slate-500"}`}><span className="mr-1.5 text-xs font-semibold text-slate-400">{n.num}</span>{n.title}</span>
      {n.closedSessionId && <Link to={`/classes/${n.closedSessionId}?tab=topics`} className="shrink-0 text-xs font-medium text-brand-600 hover:underline">{fmtDay(n.closedOn)}</Link>}
    </li>
  );
  const Sub = ({ n }) => (n.children.length
    ? <li className="py-1"><p className="text-sm font-semibold text-slate-700"><span className="mr-1.5 text-xs text-slate-400">{n.num}</span>{n.title}</p><ul className="ml-5">{n.children.map((c) => <Sub key={c.id} n={c} />)}</ul></li>
    : <Leaf n={n} />);

  return (
    <div className="page space-y-5">
      <PageHeader title="Syllabus progress" subtitle="Topics are ticked off as trainers record them in each class." icon={ListTree}
        actions={batches.length > 0 && <Select aria-label="Batch" className="!w-auto min-w-[12rem]" value={batchId} onChange={(e) => setSp({ batchId: e.target.value })} options={toOptions(batches)} placeholder={false} />} />
      {!batches.length ? <Card><EmptyState icon={ListTree} title="No batches yet" /></Card>
        : p.error ? <ErrorState message={p.error} onRetry={p.reload} />
          : !p.data ? <Skeleton className="h-80" /> : <>
            <Card className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
              <div className="flex-1"><p className="font-display text-lg font-bold text-brand-900">{p.data.batch.name}</p><p className="text-sm text-slate-500">{p.data.batch.courseName}</p></div>
              <div className="w-full sm:w-80"><Progress value={p.data.percent} label={`${p.data.closedTopics} of ${p.data.totalTopics} topics covered`} /></div>
            </Card>
            {!tree.length ? <Card><EmptyState icon={ListTree} title="This course has no syllabus yet" /></Card> : (
              <div className="grid gap-3 lg:grid-cols-2">
                {tree.map((m) => {
                  const leaves = leavesOf(m); const done = leaves.filter((x) => x.closedSessionId).length; const isOpen = open[m.id] ?? (done > 0 && done < leaves.length);
                  return (
                    <Card key={m.id} className="overflow-hidden">
                      <button className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setOpen((o) => ({ ...o, [m.id]: !isOpen }))} aria-expanded={isOpen}>
                        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold text-white ${done === leaves.length ? "bg-emerald-500" : "bg-brand-800"}`}>{m.num}</span>
                        <div className="min-w-0 flex-1"><p className="truncate font-semibold text-slate-800">{m.title}</p><Progress value={Math.round((100 * done) / leaves.length)} tone={done === leaves.length ? "green" : "accent"} className="mt-1.5" /></div>
                        <span className="text-xs font-semibold text-slate-500">{done}/{leaves.length}</span>
                      </button>
                      {isOpen && <ul className="border-t border-slate-100 px-4 py-2">{m.children.map((c) => <Sub key={c.id} n={c} />)}</ul>}
                    </Card>
                  );
                })}
              </div>
            )}
          </>}
    </div>
  );
}
