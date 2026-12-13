// Staff: classes still waiting for attendance + recently marked classes. Students: their day-by-day record.
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { CheckCircle2, ClipboardCheck, ClipboardList, NotebookPen, PlayCircle } from "lucide-react";
import { useFetch, useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { fmtDay, fmtSlot, todayISO } from "../../lib/format";
import { Card, CardHeader, EmptyState, ErrorState, PageHeader, Progress, Skeleton, StatCard, StatusBadge } from "../../components/ui/ui";
import { DataTable } from "../../components/ui/DataTable";
import { Select } from "../../components/ui/Form";
import { toOptions } from "../../config/options";

export default function Attendance() {
  const { user } = useAuth();
  return user.kind === "student" ? <MyAttendance /> : <StaffAttendance />;
}

function StaffAttendance() {
  const nav = useNavigate();
  const pending = useFetch("/class-days", { pendingAttendance: "true", sort: "sessionDate", order: "desc", pageSize: 50 });
  const recent = useFetch("/class-days", { status: "Completed", to: todayISO(), sort: "sessionDate", order: "desc", pageSize: 15 });
  const cols = [
    { key: "sessionDate", label: "Class", primary: true, render: (x) => <div><p className="font-semibold text-slate-800">{fmtDay(x.sessionDate)}</p><p className="text-xs text-slate-500">{fmtSlot(x.startTime, x.endTime)}</p></div> },
    { key: "batchName", label: "Batch", render: (x) => <div><p className="font-medium">{x.batchName}</p><p className="text-xs text-slate-500">{x.trainerName || ""}</p></div> },
  ];
  return (
    <div className="page space-y-6">
      <PageHeader title="Attendance" subtitle="Mark attendance from each class day. Open a class to mark or change it." icon={ClipboardCheck} />
      <Card className="overflow-hidden">
        <CardHeader title="Waiting for attendance" icon={ClipboardList} subtitle="Classes held up to today that have no attendance yet" />
        <DataTable columns={[...cols, { key: "a", label: "", render: () => <span className="btn btn-accent !h-8 !px-3 !text-xs">Mark now</span> }]} rows={pending.data || []} loading={pending.loading} error={pending.error} onRetry={pending.reload}
          onRowClick={(x) => nav(`/classes/${x.id}?tab=attendance`)}
          empty={<EmptyState compact icon={CheckCircle2} title="All caught up" text="Every class so far has attendance." />} />
      </Card>
      <Card className="overflow-hidden">
        <CardHeader title="Recently marked" icon={CheckCircle2} />
        <DataTable columns={[...cols, { key: "presentCount", label: "Present", render: (x) => <div className="w-32"><p className="text-sm">{x.presentCount} / {x.attendanceCount}</p><Progress value={x.attendanceCount ? Math.round((100 * x.presentCount) / x.attendanceCount) : 0} tone="green" /></div> }]}
          rows={recent.data || []} loading={recent.loading} error={recent.error} onRetry={recent.reload} onRowClick={(x) => nav(`/classes/${x.id}?tab=attendance`)}
          empty={<EmptyState compact title="No attendance marked yet" />} />
      </Card>
    </div>
  );
}

/** Student: attendance summary + day-by-day timeline for each batch. */
export function MyAttendance() {
  const { batches = [] } = useLookups("batches");
  const [batchId, setBatchId] = useState("");
  useEffect(() => { if (!batchId && batches.length) setBatchId(String(batches[0].id)); }, [batches, batchId]);
  const tl = useFetch(batchId ? `/batches/${batchId}/timeline` : null);
  const days = tl.data?.days || [];
  const held = days.filter((d) => d.status !== "Cancelled" && d.attendance);
  const present = held.filter((d) => d.attendance !== "Absent").length;
  const pctV = held.length ? Math.round((100 * present) / held.length) : null;

  return (
    <div className="page space-y-6">
      <PageHeader title="My attendance" subtitle="Your day-by-day class record: attendance, topics, notes and recordings." icon={ClipboardCheck}
        actions={batches.length > 1 && <Select aria-label="Batch" className="!w-auto" value={batchId} onChange={(e) => setBatchId(e.target.value)} options={toOptions(batches)} placeholder={false} />} />
      {!batches.length ? <Card><EmptyState title="You are not enrolled in a batch yet" text="Ask the academy office to enroll you." /></Card> : <>
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="Attendance" value={pctV == null ? "—" : `${pctV}%`} icon={ClipboardCheck} tone={pctV != null && pctV < 75 ? "rose" : "emerald"} hint={pctV != null && pctV < 75 ? "Below 75% - please attend regularly" : "Keep it up!"} />
          <StatCard label="Classes attended" value={`${present} / ${held.length}`} icon={CheckCircle2} tone="brand" />
          <StatCard label="Recordings available" value={days.filter((d) => d.recordingCount).length} icon={PlayCircle} tone="accent" />
        </div>
        <Card className="overflow-hidden">
          <CardHeader title="Day by day" icon={ClipboardList} subtitle={tl.data?.batch?.courseName} />
          {tl.error ? <ErrorState message={tl.error} onRetry={tl.reload} /> : tl.loading && !tl.data ? <div className="space-y-2 p-4"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
            : !days.length ? <EmptyState compact title="No classes yet" text="Your classes will appear here day by day." />
              : <ol className="divide-y divide-slate-100">
                {days.map((d) => (
                  <li key={d.id}>
                    <Link to={`/classes/${d.id}`} className="flex flex-col gap-2 px-4 py-3.5 transition hover:bg-slate-50 sm:flex-row sm:items-center">
                      <div className="w-36 shrink-0"><p className="font-semibold text-slate-800">{fmtDay(d.sessionDate)}</p><p className="text-xs text-slate-500">{fmtSlot(d.startTime, d.endTime)}</p></div>
                      <div className="min-w-0 flex-1">
                        {d.topics.length ? <p className="truncate text-sm text-slate-700">{d.topics.join(" · ")}</p> : <p className="text-sm text-slate-400">{d.title || "Topics not recorded"}</p>}
                        <div className="mt-1 flex gap-2">{d.hasNotes && <span className="chip"><NotebookPen size={12} /> Notes</span>}{d.recordingCount > 0 && <span className="chip"><PlayCircle size={12} /> Recording</span>}</div>
                      </div>
                      <div>{d.status === "Cancelled" ? <StatusBadge value="Cancelled" /> : <StatusBadge value={d.attendance} />}</div>
                    </Link>
                  </li>
                ))}
              </ol>}
        </Card>
      </>}
    </div>
  );
}
