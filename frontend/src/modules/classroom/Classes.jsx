// Class schedule: today's classes + every class day (upcoming / past), and extra classes.
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { CalendarDays, CalendarPlus, NotebookPen, PlayCircle, Users } from "lucide-react";
import api, { errMsg, fieldErrors } from "../../services/api";
import { useList, useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { CLASS_STATUS, toOptions } from "../../config/options";
import { addDaysISO, fmtDay, fmtSlot, todayISO } from "../../lib/format";
import { Card, PageHeader, Spinner, StatusBadge, Tabs, Badge, EmptyState } from "../../components/ui/ui";
import { DataTable, ListToolbar, Pagination } from "../../components/ui/DataTable";
import { Modal } from "../../components/ui/Modal";
import { FormFields, useForm } from "../../components/ui/Form";
import { toPayload } from "../../components/ui/ResourcePage";
import TodayClasses from "./TodayClasses";

const RANGES = {
  upcoming: () => ({ from: todayISO(), to: undefined, sort: "slot", order: "asc" }),
  past: () => ({ from: undefined, to: todayISO(), sort: "sessionDate", order: "desc" }),
  all: () => ({ from: undefined, to: undefined, sort: "sessionDate", order: "desc" }),
};

export default function Classes() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const student = user.kind === "student";
  const [range, setRange] = useState("upcoming");
  const { batches = [] } = useLookups("batches");
  const [adding, setAdding] = useState(false);
  const init = RANGES.upcoming();
  const listR = useList("/class-days", { filters: { batchId: sp.get("batchId") || "", status: "", from: init.from, to: init.to }, sort: init.sort, order: init.order, persist: ["from", "to"] });
  const changeRange = (k) => { const r = RANGES[k](); setRange(k); listR.patchFilters({ from: r.from, to: r.to }); listR.setSort(r.sort, r.order); };

  const columns = [
    { key: "sessionDate", label: "Date", sortable: true, primary: true, render: (x) => <div><p className="font-semibold text-slate-800">{fmtDay(x.sessionDate)}</p><p className="text-xs text-slate-500">{fmtSlot(x.startTime, x.endTime)}</p></div> },
    { key: "batchName", label: "Batch", sortable: true, render: (x) => <div><p className="font-medium text-slate-800">{x.batchName}</p><p className="text-xs text-slate-500">{x.title || x.courseName}</p></div> },
    ...(student ? [{ key: "myAttendance", label: "My attendance", render: (x) => <StatusBadge value={x.myAttendance} /> }]
      : [{ key: "presentCount", label: "Attendance", render: (x) => (x.attendanceCount ? `${x.presentCount} / ${x.attendanceCount} present` : <span className="text-slate-400">Not marked</span>) }]),
    { key: "topicCount", label: "Class record", render: (x) => (
      <div className="flex flex-wrap gap-1">
        {x.topicCount > 0 && <span className="chip">{x.topicCount} topics</span>}
        {x.hasNotes && <span className="chip"><NotebookPen size={12} /> Notes</span>}
        {x.recordingCount > 0 && <span className="chip"><PlayCircle size={12} /> Recording</span>}
        {!x.topicCount && !x.hasNotes && !x.recordingCount && <span className="text-slate-400">—</span>}
      </div>) },
    { key: "status", label: "Status", sortable: true, render: (x) => <div className="flex gap-1"><StatusBadge value={x.status} />{x.kind === "Extra" && <Badge tone="orange">Extra</Badge>}</div> },
  ];

  return (
    <div className="page space-y-6">
      <PageHeader title={student ? "My classes" : "Classes"} subtitle="Every class day holds its attendance, topics covered, notes and recording." icon={CalendarDays}
        actions={can(user, "schedule", "add") && <button className="btn btn-accent" onClick={() => setAdding(true)}><CalendarPlus size={17} /> Add extra class</button>} />
      <TodayClasses student={student} />
      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-4 pt-4">
          <Tabs value={range} onChange={changeRange} tabs={[{ key: "upcoming", label: "Upcoming" }, { key: "past", label: "Past" }, { key: "all", label: "All" }]} />
        </div>
        <ListToolbar list={listR} placeholder="Search batch, title or notes..."
          filters={[{ key: "batchId", label: "Batch", options: toOptions(batches) }, { key: "status", label: "Status", options: CLASS_STATUS }]} />
        <DataTable key={range} columns={columns} rows={listR.rows} loading={listR.loading} error={listR.error} onRetry={listR.reload}
          sort={listR.sort} order={listR.order} onSort={listR.toggleSort} onRowClick={(x) => nav(`/classes/${x.id}`)}
          empty={<EmptyState icon={CalendarDays} title="No classes in this view" text={range === "upcoming" ? "Classes are created from each batch's class days and times." : "Try another tab or clear the filters."} />} />
        <Pagination meta={listR.meta} page={listR.page} setPage={listR.setPage} pageSize={listR.pageSize} setPageSize={listR.setPageSize} />
      </Card>
      {adding && <ExtraClassModal batches={batches.filter((b) => b.status !== "Completed")} onClose={() => setAdding(false)} onSaved={(c) => { setAdding(false); nav(`/classes/${c.id}`); }} />}
    </div>
  );
}

function ExtraClassModal({ batches, onClose, onSaved }) {
  const ui = useToast();
  const form = useForm({ batchId: batches.length === 1 ? String(batches[0].id) : "", sessionDate: todayISO(), startTime: "", endTime: "", title: "", meetLink: "" });
  const [busy, setBusy] = useState(false);
  const fields = [
    { name: "batchId", label: "Batch", type: "select", required: true, options: toOptions(batches), full: true },
    { name: "sessionDate", label: "Date", type: "date", required: true, min: addDaysISO(todayISO(), -60) },
    { name: "title", label: "Title", placeholder: "e.g. Doubt clearing session" },
    { name: "startTime", label: "Starts", type: "time", required: true },
    { name: "endTime", label: "Ends", type: "time" },
    { name: "meetLink", label: "Different Meet link (optional)", type: "url", full: true, hint: "Leave empty to use the batch's Meet link" },
  ];
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try { const r = await api.post("/class-days", toPayload(fields, form.values, "create")); ui.success("Class added."); onSaved(r.data.data); }
    catch (x) { form.setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Add an extra class" subtitle="For a doubt session, a make-up class or a rescheduled day." size="md"
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? <Spinner size={16} /> : <Users size={16} />} Add class</button></>}>
      <form onSubmit={save} noValidate><FormFields fields={fields} form={form} mode="create" /><button type="submit" hidden /></form>
    </Modal>
  );
}
