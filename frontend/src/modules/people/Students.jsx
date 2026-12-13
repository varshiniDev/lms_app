import { useState } from "react";
import { GraduationCap, KeyRound } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { Avatar, Badge, DetailList, StatusBadge } from "../../components/ui/ui";
import { useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { can } from "../../lib/access";
import { STUDENT_STATUS, toOptions } from "../../config/options";
import { fmtDate } from "../../lib/format";
import CreateLoginModal from "./CreateLoginModal";
import { loginDefaults, loginFields, stripLogin, useInlineLogin } from "./inlineLogin";

const fields = [
  { name: "name", label: "Full name", required: true },
  { name: "phone", label: "Phone", type: "tel", required: true },
  { name: "email", label: "Email", type: "email" },
  { name: "city", label: "City" },
  { name: "guardianName", label: "Parent / guardian name" },
  { name: "guardianPhone", label: "Parent / guardian phone", type: "tel" },
  { name: "joinedOn", label: "Joined on", type: "date", hint: "Leave empty for today" },
  { name: "status", label: "Status", type: "select", options: STUDENT_STATUS, placeholder: false },
];

export default function Students() {
  const { user } = useAuth();
  const { batches = [], roles = [] } = useLookups(user.isAdmin ? "batches,roles" : "batches");
  const inline = useInlineLogin();
  const allFields = user.isAdmin ? [...fields, ...loginFields()] : fields;
  const [loginFor, setLoginFor] = useState(null);
  const [version, setVersion] = useState(0);
  const showFees = can(user, "fees", "view");

  const columns = [
    { key: "name", label: "Student", sortable: true, primary: true, export: (r) => r.name,
      render: (r) => <div className="flex items-center gap-3"><Avatar name={r.name} src={r.avatarUrl} size={34} /><div className="min-w-0"><p className="truncate font-semibold text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.studentCode} · {r.phone}</p></div></div> },
    { key: "studentCode", label: "ID", sortable: true, hideOnMobile: true, className: "hidden xl:table-cell" },
    { key: "batchNames", label: "Batches", render: (r) => r.batchNames || <span className="text-slate-400">Not enrolled</span> },
    { key: "attendancePct", label: "Attendance", sortable: true, render: (r) => (r.attendancePct == null ? "—" : <span className={r.attendancePct < 75 ? "font-semibold text-red-600" : "text-slate-700"}>{r.attendancePct}%</span>), export: (r) => r.attendancePct ?? "" },
    ...(showFees ? [{ key: "feeStatus", label: "Fees", render: (r) => <StatusBadge value={r.feeStatus} /> }] : []),
    { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> },
    { key: "joinedOn", label: "Joined", sortable: true, render: (r) => fmtDate(r.joinedOn), hideOnMobile: true },
  ];

  return (
    <>
      <ResourcePage key={version} title="Students" subtitle={user.kind === "trainer" ? "Students in your batches" : "Everyone who has joined the academy"} icon={GraduationCap}
        path="/students" screen="students" columns={columns} fields={allFields} defaults={{ status: "Active", ...(user.isAdmin ? loginDefaults() : {}) }} exportName="students"
        transformPayload={stripLogin}
        afterSave={async (saved, mode, values) => {
          if (mode !== "create") return;
          const role = roles.find((r) => r.kind === "student");
          if (role && await inline.create({ person: saved, values, roleId: role.id, link: { studentId: saved.id } })) setVersion((v) => v + 1);
        }}
        searchPlaceholder="Search name, ID, phone, email, city..." sort="name" order="asc" addLabel="Add student"
        filters={[{ key: "status", label: "Status", options: STUDENT_STATUS }, { key: "batchId", label: "Batch", options: toOptions(batches) }]}
        emptyText="Add your first student, then enroll them in a batch."
        rowActions={(r) => user.isAdmin && !r.hasLogin && (
          <button className="btn btn-ghost !h-8 !px-2.5 !text-xs !text-accent-700" title="Create a sign-in for this student" aria-label="Create login" onClick={() => setLoginFor(r)}><KeyRound size={14} /> Create login</button>
        )}
        detail={{
          render: (r) => (
            <div className="space-y-6">
              <div className="flex items-center gap-4"><Avatar name={r.name} src={r.avatarUrl} size={56} /><div><p className="font-display text-xl font-bold text-brand-900">{r.name}</p><p className="text-sm text-slate-500">{r.studentCode}</p><div className="mt-1 flex gap-1.5"><StatusBadge value={r.status} />{r.hasLogin ? <Badge tone="green">Has login</Badge> : <Badge>No login</Badge>}</div></div></div>
              <DetailList items={[
                ["Phone", r.phone], ["Email", r.email], ["City", r.city], ["Joined", fmtDate(r.joinedOn)],
                ["Parent / guardian", r.guardianName], ["Guardian phone", r.guardianPhone], ["Batches", r.batchNames || "Not enrolled"],
                ["Attendance", r.attendancePct == null ? "No classes yet" : `${r.attendancePct}%`], showFees && ["Fees", r.feeStatus || "No fee records"],
              ]} />
              {user.isAdmin && !r.hasLogin && <button className="btn btn-accent" onClick={() => setLoginFor(r)}><KeyRound size={16} /> Create student login</button>}
            </div>
          ),
        }}
      />
      {inline.modal}
      {loginFor && <CreateLoginModal person={loginFor} kind="student" onClose={() => setLoginFor(null)} onDone={() => setVersion((v) => v + 1)} />}
    </>
  );
}
