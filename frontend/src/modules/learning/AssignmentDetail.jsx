// One assignment. Staff: every student's submission, grading, offline submissions. Student: submit / resubmit.
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Download, FileText, FileUp, Send } from "lucide-react";
import api, { errMsg, fieldErrors, unwrap } from "../../services/api";
import { downloadFile } from "../../services/files";
import { useFetch } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { bytes, fmtDate, fmtDateTime, todayISO } from "../../lib/format";
import { Avatar, Badge, Card, CardHeader, DetailList, EmptyState, ErrorState, PageHeader, Skeleton, Spinner, StatusBadge } from "../../components/ui/ui";
import { Modal } from "../../components/ui/Modal";
import { Field, Input, Select, Textarea } from "../../components/ui/Form";

export default function AssignmentDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const d = useFetch(`/assignments/${id}/submissions`);
  const [grading, setGrading] = useState(null);
  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  if (!d.data) return <div className="space-y-4"><Skeleton className="h-16 w-1/2" /><Skeleton className="h-64" /></div>;
  const a = d.data.assignment;
  const student = user.kind === "student";
  const overdue = a.dueDate < todayISO();

  return (
    <div className="page space-y-5">
      <Link to="/assignments" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft size={16} /> All assignments</Link>
      <PageHeader title={a.title} subtitle={`${a.batchName} · ${a.courseName}`} icon={FileText}>
        <div className="mt-2 flex flex-wrap gap-1.5"><StatusBadge value={a.status} /><Badge tone={overdue && a.status === "Open" ? "red" : "blue"}>Due {fmtDate(a.dueDate)}</Badge><Badge>{a.maxMarks} marks</Badge></div>
      </PageHeader>
      {a.description && <Card className="p-5"><h3 className="mb-2 font-semibold text-slate-900">Instructions</h3><p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{a.description}</p></Card>}
      {student ? <StudentSubmission a={a} sub={d.data.submissions[0]} onSaved={d.setData} />
        : <StaffSubmissions a={a} rows={d.data.submissions} onGrade={can(user, "assignments", "edit") ? setGrading : null} />}
      {grading && <GradeModal a={a} row={grading} onClose={() => setGrading(null)} onSaved={(data) => { setGrading(null); d.setData(data); }} />}
    </div>
  );
}

function StaffSubmissions({ a, rows, onGrade }) {
  const ui = useToast();
  const submitted = rows.filter((r) => r.id).length;
  return (
    <Card className="overflow-hidden">
      <CardHeader title="Submissions" subtitle={`${submitted} of ${rows.length} students submitted · ${rows.filter((r) => r.status === "Submitted").length} to grade`} />
      {!rows.length ? <EmptyState compact title="No students in this batch" /> : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r) => (
            <li key={r.studentId} className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <Avatar name={r.studentName} size={36} />
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-800">{r.studentName} <span className="text-xs font-normal text-slate-400">{r.studentCode}</span></p>
                  <p className="text-xs text-slate-500">{r.id ? <>Submitted {fmtDateTime(r.submittedAt)}{r.isLate && <span className="ml-1 font-semibold text-red-600">· Late</span>}</> : "Not submitted"}</p>
                  {r.answerText && <p className="mt-1 line-clamp-2 text-sm text-slate-600">{r.answerText}</p>}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {r.hasFile && <button className="btn btn-ghost !h-8 !px-2.5 !text-xs" onClick={() => downloadFile(`/submissions/${r.id}/file`, r.originalName).catch((x) => ui.error(x))}><Download size={14} /> {r.originalName?.slice(0, 18)}</button>}
                {r.id ? <StatusBadge value={r.status} /> : <Badge>Pending</Badge>}
                {r.marks != null && <span className="text-sm font-semibold text-slate-800">{r.marks}/{a.maxMarks}</span>}
                {onGrade && <button className="btn btn-primary !h-8 !px-3 !text-xs" onClick={() => onGrade(r)}>{r.id ? (r.marks != null ? "Edit grade" : "Grade") : "Record"}</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function GradeModal({ a, row, onClose, onSaved }) {
  const ui = useToast();
  const [v, setV] = useState({ marks: row.marks ?? "", feedback: row.feedback || "", status: row.status === "Returned" ? "Returned" : "", answerText: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try {
      const body = { marks: v.marks === "" ? null : Number(v.marks), feedback: v.feedback };
      if (v.status) body.status = v.status;
      if (!row.id && v.answerText) body.answerText = v.answerText;
      onSaved(unwrap(await api.put(`/assignments/${a.id}/submissions/${row.studentId}`, body)));
      ui.success("Saved.");
    } catch (x) { setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title={`${row.id ? "Grade" : "Record submission for"} ${row.studentName}`} subtitle={a.title}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner size={16} />} Save</button></>}>
      <form onSubmit={save} className="space-y-4" noValidate>
        {!row.id && <Field label="Note (paper / offline submission)" htmlFor="g-a"><Textarea id="g-a" rows={2} value={v.answerText} onChange={(e) => setV({ ...v, answerText: e.target.value })} placeholder="e.g. Submitted on paper in class" /></Field>}
        <Field label={`Marks (out of ${a.maxMarks})`} error={errors.marks} htmlFor="g-m" hint="Leave empty to record the submission without grading"><Input id="g-m" type="number" min="0" max={a.maxMarks} step="0.5" value={v.marks} onChange={(e) => setV({ ...v, marks: e.target.value })} error={errors.marks} /></Field>
        <Field label="Feedback" htmlFor="g-f"><Textarea id="g-f" rows={4} value={v.feedback} onChange={(e) => setV({ ...v, feedback: e.target.value })} /></Field>
        {row.id && <Field label="Return to student for changes?" htmlFor="g-s"><Select id="g-s" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })} options={[{ value: "Returned", label: "Yes - let them resubmit" }]} placeholder="No" /></Field>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

function StudentSubmission({ a, sub, onSaved }) {
  const ui = useToast();
  const [text, setText] = useState(sub?.answerText || "");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const canSubmit = a.status === "Open" && (!sub || sub.status !== "Graded");
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const fd = new FormData();
      fd.append("answerText", text);
      if (file) fd.append("file", file);
      onSaved(unwrap(await api.post(`/assignments/${a.id}/submit`, fd)));
      setFile(null);
      ui.success(sub ? "Submission updated." : "Submitted. Good luck!");
    } catch (x) { ui.error(x); } finally { setBusy(false); }
  };
  return (
    <div className="grid gap-5 lg:grid-cols-5">
      <Card className="p-5 lg:col-span-3">
        <h3 className="mb-3 font-semibold text-slate-900">{sub ? "Your submission" : "Submit your work"}</h3>
        {canSubmit ? (
          <form onSubmit={submit} className="space-y-4">
            <Field label="Answer / notes" htmlFor="s-t"><Textarea id="s-t" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder="Write your answer, or add a note about your file / GitHub link." /></Field>
            {a.acceptsFiles && (
              <label htmlFor="s-f" className="flex cursor-pointer items-center gap-3 rounded-2xl border-2 border-dashed border-slate-200 px-4 py-4 transition hover:border-brand-300 hover:bg-brand-50/40">
                <FileUp size={22} className="text-brand-400" />
                <span className="text-sm"><b className="text-slate-700">{file ? file.name : sub?.originalName ? `Replace ${sub.originalName}` : "Attach a file"}</b><span className="block text-xs text-slate-500">PDF, Office, code, zip or image</span></span>
                <input id="s-f" type="file" className="sr-only" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              </label>
            )}
            <button className="btn btn-accent" disabled={busy}>{busy ? <Spinner size={16} /> : <Send size={16} />} {sub ? "Resubmit" : "Submit"}</button>
          </form>
        ) : sub ? (
          <div className="space-y-2">{sub.answerText && <p className="whitespace-pre-wrap text-sm text-slate-700">{sub.answerText}</p>}{sub.hasFile && <p className="text-sm text-slate-600">File: {sub.originalName} ({bytes(sub.sizeBytes)})</p>}</div>
        ) : <p className="text-sm text-slate-500">This assignment is closed.</p>}
      </Card>
      <Card className="p-5 lg:col-span-2">
        <h3 className="mb-3 font-semibold text-slate-900">Status</h3>
        {sub ? <DetailList items={[
          ["Status", <StatusBadge key="s" value={sub.status} />], ["Submitted", fmtDateTime(sub.submittedAt)], ["On time", sub.isLate ? "Late" : "Yes"],
          ["Marks", sub.marks != null ? `${sub.marks} / ${a.maxMarks}` : "Not graded yet"], ["Feedback", sub.feedback || "—"],
        ]} /> : <p className="text-sm text-slate-500">Not submitted yet. Due {fmtDate(a.dueDate)}.</p>}
      </Card>
    </div>
  );
}
