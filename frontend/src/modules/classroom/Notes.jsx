// All class notes and homework, newest first. Open a class to read or edit its notes.
import { useNavigate } from "react-router-dom";
import { NotebookPen, StickyNote } from "lucide-react";
import { useList, useLookups } from "../../hooks/useApi";
import { fmtDay, fmtSlot } from "../../lib/format";
import { toOptions } from "../../config/options";
import { Card, EmptyState, PageHeader } from "../../components/ui/ui";
import { DataTable, ListToolbar, Pagination } from "../../components/ui/DataTable";

export default function Notes() {
  const nav = useNavigate();
  const { batches = [] } = useLookups("batches");
  const list = useList("/class-days", { filters: { hasNotes: "true", batchId: "" }, sort: "sessionDate", order: "desc", persist: ["hasNotes"] });
  const columns = [
    { key: "sessionDate", label: "Class", sortable: true, primary: true, render: (x) => <div><p className="font-semibold text-slate-800">{fmtDay(x.sessionDate)}</p><p className="text-xs text-slate-500">{x.batchName} · {fmtSlot(x.startTime)}</p></div> },
    { key: "notes", label: "Notes", render: (x) => <p className="line-clamp-2 max-w-xl whitespace-pre-line text-sm text-slate-600">{x.notes || <span className="text-slate-400">—</span>}</p> },
    { key: "homework", label: "Homework", render: (x) => (x.homework ? <p className="line-clamp-2 max-w-xs text-sm text-accent-700">{x.homework}</p> : <span className="text-slate-400">—</span>) },
  ];
  return (
    <div className="page">
      <PageHeader title="Class notes" subtitle="Notes and homework from every class, day by day." icon={StickyNote} />
      <Card className="overflow-hidden">
        <ListToolbar list={list} placeholder="Search in notes..." filters={[{ key: "batchId", label: "Batch", options: toOptions(batches) }]} />
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload} sort={list.sort} order={list.order} onSort={list.toggleSort}
          onRowClick={(x) => nav(`/classes/${x.id}?tab=notes`)} empty={<EmptyState icon={NotebookPen} title="No class notes yet" text="Trainers add notes and homework from each class day." />} />
        <Pagination meta={list.meta} page={list.page} setPage={list.setPage} pageSize={list.pageSize} setPageSize={list.setPageSize} />
      </Card>
    </div>
  );
}
