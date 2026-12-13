// Class recordings: list, add a link to a class, play inside the LMS with a moving name watermark.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { EyeOff, ExternalLink, Eye, PlayCircle, Plus, Users } from "lucide-react";
import api, { errMsg, fieldErrors, unwrap } from "../../services/api";
import { useFetch, useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { fmtDateTime, fmtDay, fmtSlot, addDaysISO, todayISO } from "../../lib/format";
import { toOptions } from "../../config/options";
import ResourcePage from "../../components/ui/ResourcePage";
import { Modal } from "../../components/ui/Modal";
import { Field, Input, Select } from "../../components/ui/Form";
import { Badge, EmptyState, Spinner, StatusBadge } from "../../components/ui/ui";

export default function Recordings() {
  const { user } = useAuth();
  const nav = useNavigate();
  const student = user.kind === "student";
  const [playing, setPlaying] = useState(null);
  const [adding, setAdding] = useState(false);
  const [viewers, setViewers] = useState(null);
  const [version, setVersion] = useState(0);
  const { batches = [] } = useLookups("batches");

  const columns = [
    { key: "sessionDate", label: "Class", sortable: true, primary: true, render: (r) => <div><p className="font-semibold text-slate-800">{r.title || r.sessionTitle || "Class recording"}</p><p className="text-xs text-slate-500">{fmtDay(r.sessionDate)} · {fmtSlot(r.startTime)}</p></div>, export: (r) => r.sessionDate },
    { key: "batchName", label: "Batch", sortable: true },
    { key: "provider", label: "Source", render: (r) => <span className="capitalize">{(r.provider || "").replace("_", " ")}</span> },
    ...(student ? [{ key: "myViews", label: "Watched", render: (r) => (r.myViews ? <Badge tone="green">{r.myViews}×</Badge> : <Badge>Not yet</Badge>) }]
      : [{ key: "viewerCount", label: "Students watched" }, { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> }]),
  ];

  const toggleHidden = async (r, helpers) => {
    try { await api.patch(`/recordings/${r.id}`, { status: r.status === "hidden" ? "ready" : "hidden" }); helpers.ui.success(r.status === "hidden" ? "Visible to students again." : "Hidden from students."); helpers.reload(); } catch (x) { helpers.ui.error(x); }
  };

  return (
    <>
      <ResourcePage key={version} title="Recordings" subtitle={student ? "Watch your class recordings. Please don't share them." : "Class videos, linked to each class day."} icon={PlayCircle}
        path="/recordings" screen="recordings" columns={columns} exportName={student ? undefined : "recordings"} searchPlaceholder="Search title, batch or course..."
        filters={[{ key: "batchId", label: "Batch", options: toOptions(batches) }]}
        fields={[]} emptyText={student ? "Recordings appear here after each class." : "Add a recording from a class day, or with the button above."}
        onRowClick={(r) => r.status === "ready" ? setPlaying(r.id) : nav(`/classes/${r.sessionId}?tab=recordings`)}
        headerActions={() => can(user, "recordings", "add") && <button className="btn btn-accent" onClick={() => setAdding(true)}><Plus size={17} /> Add recording</button>}
        rowActions={(r, h) => <>
          {r.status === "ready" && <button className="btn btn-primary !h-8 !px-2.5 !text-xs" onClick={() => setPlaying(r.id)}><PlayCircle size={14} /> Play</button>}
          {!student && can(user, "recordings", "edit") && <button className="icon-btn text-slate-500" title={r.status === "hidden" ? "Show to students" : "Hide from students"} aria-label="Toggle visibility" onClick={() => toggleHidden(r, h)}>{r.status === "hidden" ? <Eye size={16} /> : <EyeOff size={16} />}</button>}
          {!student && can(user, "recordings", "edit") && <button className="icon-btn text-slate-500" title="Who watched" aria-label="Who watched" onClick={() => setViewers(r)}><Users size={16} /></button>}
        </>}
      />
      {playing && <PlayerModal id={playing} onClose={() => { setPlaying(null); if (student) setVersion((v) => v + 1); }} />}
      {adding && <AddRecordingModal onClose={() => setAdding(false)} onSaved={() => { setAdding(false); setVersion((v) => v + 1); }} />}
      {viewers && <ViewersModal rec={viewers} onClose={() => setViewers(null)} />}
    </>
  );
}

/** Player: YouTube / Drive embed with a moving watermark (name + ID) so screen recordings can be traced. */
export function PlayerModal({ id, onClose }) {
  const p = useFetch(`/recordings/${id}/play`);
  const [pos, setPos] = useState({ x: 10, y: 12 });
  useEffect(() => {
    const t = setInterval(() => setPos({ x: 5 + Math.random() * 60, y: 8 + Math.random() * 72 }), 6000);
    return () => clearInterval(t);
  }, []);
  const d = p.data;
  return (
    <Modal open onClose={onClose} size="xl" title={d?.title || "Recording"} subtitle={d ? `${d.batchName || ""}${d.sessionDate ? ` · ${fmtDay(d.sessionDate)}` : ""}` : ""}>
      {p.error ? <p className="text-sm text-red-600">{p.error}</p> : !d ? <div className="flex aspect-video items-center justify-center rounded-2xl bg-slate-900"><Spinner size={28} className="text-white" /></div>
        : d.embedUrl ? (
          <div className="relative aspect-video select-none overflow-hidden rounded-2xl bg-black" onContextMenu={(e) => e.preventDefault()}>
            <iframe src={d.embedUrl} title={d.title} className="absolute inset-0 h-full w-full" allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
            <div className="pointer-events-none absolute rounded-md bg-black/25 px-2 py-1 text-xs font-semibold text-white/70 transition-all duration-[2000ms]" style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>{d.watermark}</div>
          </div>
        ) : (
          <EmptyState icon={ExternalLink} title="This video opens on its own site" text="It cannot be embedded here." action={<a href={d.openUrl} target="_blank" rel="noreferrer" className="btn btn-primary"><ExternalLink size={16} /> Open video</a>} />
        )}
      <p className="mt-3 text-xs text-slate-500">Recordings are for enrolled students only. Each view is logged with your name.</p>
    </Modal>
  );
}

/** Attach a video link to a class. Pass sessionId to skip choosing the class. */
export function AddRecordingModal({ sessionId, onClose, onSaved }) {
  const ui = useToast();
  const { batches = [] } = useLookups(sessionId ? null : "batches");
  const [batchId, setBatchId] = useState("");
  const classes = useFetch(!sessionId && batchId ? "/class-days" : null, { batchId, to: todayISO(), from: addDaysISO(todayISO(), -90), sort: "sessionDate", order: "desc", pageSize: 100 });
  const [v, setV] = useState({ sessionId: sessionId ? String(sessionId) : "", url: "", title: "", durationMinutes: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try {
      const body = { sessionId: v.sessionId, url: v.url, title: v.title || undefined, durationMinutes: v.durationMinutes || undefined };
      unwrap(await api.post("/recordings", body)); ui.success("Recording added."); onSaved();
    } catch (x) { setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title="Add class recording" subtitle="YouTube (unlisted) or Google Drive links play inside the LMS."
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner size={16} />} Add recording</button></>}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
        {!sessionId && <>
          <Field label="Batch" required htmlFor="r-b"><Select id="r-b" value={batchId} onChange={(e) => { setBatchId(e.target.value); setV({ ...v, sessionId: "" }); }} options={toOptions(batches)} /></Field>
          <Field label="Class" required error={errors.sessionId} htmlFor="r-c">
            <Select id="r-c" value={v.sessionId} disabled={!batchId} onChange={(e) => setV({ ...v, sessionId: e.target.value })} error={errors.sessionId}
              placeholder={!batchId ? "Choose a batch first" : classes.loading ? "Loading..." : "Select class"}
              options={(classes.data || []).map((c) => ({ value: String(c.id), label: `${fmtDay(c.sessionDate)} · ${fmtSlot(c.startTime)}${c.title ? ` · ${c.title}` : ""}` }))} />
          </Field>
        </>}
        <Field label="Video link" required error={errors.url} className="sm:col-span-2" hint="e.g. https://youtu.be/... or https://drive.google.com/file/d/.../view" htmlFor="r-u"><Input id="r-u" type="url" value={v.url} onChange={(e) => setV({ ...v, url: e.target.value })} error={errors.url} /></Field>
        <Field label="Title (optional)" htmlFor="r-t"><Input id="r-t" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} /></Field>
        <Field label="Duration in minutes (optional)" htmlFor="r-d"><Input id="r-d" type="number" min="1" value={v.durationMinutes} onChange={(e) => setV({ ...v, durationMinutes: e.target.value })} /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function ViewersModal({ rec, onClose }) {
  const v = useFetch(`/recordings/${rec.id}/viewers`);
  return (
    <Modal open onClose={onClose} size="sm" title="Who watched" subtitle={rec.title || rec.batchName}>
      {v.loading ? <Spinner /> : v.data?.length ? (
        <ul className="divide-y divide-slate-100">{v.data.map((x) => <li key={x.studentId} className="flex justify-between gap-3 py-2.5 text-sm"><span><b className="text-slate-800">{x.name}</b> <span className="text-slate-500">{x.studentCode}</span></span><span className="text-right text-slate-500">{x.viewCount}× · {fmtDateTime(x.lastViewedAt)}</span></li>)}</ul>
      ) : <EmptyState compact title="No views yet" />}
    </Modal>
  );
}
