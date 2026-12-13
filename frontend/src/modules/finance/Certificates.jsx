import { useState } from "react";
import { BadgeCheck, Download, Link2 } from "lucide-react";
import api, { unwrap } from "../../services/api";
import { certificatePDF } from "../../services/documents";
import { useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { toOptions } from "../../config/options";
import { fmtDate } from "../../lib/format";
import ResourcePage from "../../components/ui/ResourcePage";
import { Spinner } from "../../components/ui/ui";

export default function Certificates() {
  const { user } = useAuth();
  const ui = useToast();
  const student = user.kind === "student";
  const { students = [], courses = [], batches = [] } = useLookups(student ? null : "students,courses,batches");
  const [busy, setBusy] = useState(null);
  const download = async (r) => {
    setBusy(r.id);
    try { await certificatePDF(unwrap(await api.get(`/certificates/${r.id}/document`))); } catch (x) { ui.error(x); } finally { setBusy(null); }
  };
  const copyLink = (r) => { navigator.clipboard?.writeText(`${window.location.origin}/verify/${r.verificationCode}`); ui.success("Verification link copied."); };
  const fields = [
    { name: "studentId", label: "Student", type: "select", required: true, options: toOptions(students, (s) => `${s.name} (${s.studentCode})`), full: true, readOnlyOnEdit: true, disabled: (_v, m) => m === "edit" },
    { name: "courseId", label: "Course", type: "select", required: true, options: toOptions(courses), readOnlyOnEdit: true, disabled: (_v, m) => m === "edit" },
    { name: "batchId", label: "Batch", type: "select", options: (v) => toOptions(batches.filter((b) => !v.courseId || String(b.courseId) === v.courseId)), placeholder: "Detect automatically", readOnlyOnEdit: true, disabled: (_v, m) => m === "edit" },
    { name: "issuedOn", label: "Issue date", type: "date", hint: "Empty = today" },
    { name: "grade", label: "Grade", placeholder: "e.g. A" },
    { name: "remarks", label: "Remarks", type: "textarea", rows: 2 },
  ];
  const columns = [
    { key: "certificateNo", label: "Certificate", sortable: true, primary: true, render: (r) => <div><p className="font-semibold text-slate-800">{r.certificateNo}</p><p className="text-xs text-slate-500">{r.courseName}</p></div>, export: (r) => r.certificateNo },
    { key: "studentName", label: "Student", sortable: true, render: (r) => <div><p>{r.studentName}</p><p className="text-xs text-slate-500">{r.studentCode}</p></div>, export: (r) => r.studentName },
    { key: "grade", label: "Grade" },
    { key: "issuedOn", label: "Issued", sortable: true, render: (r) => fmtDate(r.issuedOn) },
  ];
  return (
    <ResourcePage title={student ? "My certificates" : "Certificates"} subtitle="Every certificate has a code anyone can verify online." icon={BadgeCheck}
      path="/certificates" screen="certificates" columns={columns} fields={fields} exportName={student ? undefined : "certificates"} addLabel="Issue certificate"
      searchPlaceholder="Search certificate no., student or course..." labelOf={(r) => r.certificateNo}
      filters={student ? [] : [{ key: "courseId", label: "Course", options: toOptions(courses) }]}
      emptyText={student ? "Your certificates appear here when you complete a course." : "Issue a certificate when a student completes a course."}
      rowActions={(r) => <>
        <button className="btn btn-primary !h-8 !px-2.5 !text-xs" onClick={() => download(r)} disabled={busy === r.id}>{busy === r.id ? <Spinner size={14} /> : <Download size={14} />} PDF</button>
        <button className="icon-btn text-slate-500" title="Copy verification link" aria-label="Copy verification link" onClick={() => copyLink(r)}><Link2 size={16} /></button>
      </>}
      detail={{ items: (r) => [["Certificate no.", r.certificateNo], ["Student", `${r.studentName} (${r.studentCode})`], ["Course", r.courseName], ["Batch", r.batchName], ["Issued", fmtDate(r.issuedOn)], ["Grade", r.grade], ["Verification code", r.verificationCode], ["Remarks", r.remarks]] }}
    />
  );
}

