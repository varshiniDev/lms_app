import { Bell, Megaphone } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { Badge, StatusBadge } from "../../components/ui/ui";
import { useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { can } from "../../lib/access";
import { ANNOUNCE_STATUS, AUDIENCE, toOptions } from "../../config/options";
import { fmtDate } from "../../lib/format";

export default function Announcements() {
  const { user } = useAuth();
  const manage = can(user, "announcements", "add");
  const { batches = [] } = useLookups(manage ? "batches" : null);
  const fields = [
    { name: "title", label: "Title", required: true, full: true },
    { name: "message", label: "Message", type: "textarea", required: true, rows: 6 },
    { name: "audience", label: "Who sees it", type: "select", options: AUDIENCE, placeholder: false },
    { name: "batchId", label: "Only for batch", type: "select", options: toOptions(batches), placeholder: "All batches" },
    { name: "publishOn", label: "Show from", type: "date", hint: "Empty = today" },
    { name: "expiresOn", label: "Show until", type: "date", hint: "Empty = no end date" },
    { name: "status", label: "Status", type: "select", options: ANNOUNCE_STATUS, placeholder: false },
  ];
  const columns = [
    { key: "title", label: "Announcement", sortable: true, primary: true, render: (r) => (
      <div className="flex gap-3"><span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-50 text-accent-600"><Megaphone size={17} /></span>
        <div className="min-w-0"><p className="font-semibold text-slate-800">{r.title}</p><p className="line-clamp-2 max-w-xl whitespace-pre-line text-sm text-slate-600">{r.message}</p></div></div>), export: (r) => r.title },
    ...(manage ? [{ key: "audience", label: "Audience", render: (r) => <div className="flex flex-wrap gap-1"><Badge tone="blue">{r.audience}</Badge>{r.batchName && <Badge>{r.batchName}</Badge>}</div> }] : []),
    { key: "publishOn", label: "Date", sortable: true, render: (r) => fmtDate(r.publishOn) },
    ...(manage ? [{ key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> }] : []),
  ];
  return (
    <ResourcePage title="Announcements" subtitle={manage ? "Notices for students and staff, for everyone or one batch." : "Latest notices from the academy."} icon={Bell}
      path="/announcements" screen="announcements" columns={columns} fields={fields} defaults={{ audience: "Everyone", status: "Active" }}
      addLabel="New announcement" searchPlaceholder="Search announcements..." labelOf={(r) => r.title}
      filters={manage ? [{ key: "status", label: "Status", options: ANNOUNCE_STATUS }, { key: "audience", label: "Audience", options: AUDIENCE }] : []}
      emptyText={manage ? "Post a notice: holidays, schedule changes, placement drives..." : "No announcements right now."}
      detail={{ items: (r) => [["Message", <span key="m" className="whitespace-pre-wrap">{r.message}</span>], ["Audience", r.audience], ["Batch", r.batchName || "All batches"], ["Show from", fmtDate(r.publishOn)], ["Show until", r.expiresOn ? fmtDate(r.expiresOn) : "No end date"], manage && ["Posted by", r.createdByName]] }}
    />
  );
}
