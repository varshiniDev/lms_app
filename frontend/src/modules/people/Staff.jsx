import { useState } from "react";
import { KeyRound, Users } from "lucide-react";
import ResourcePage from "../../components/ui/ResourcePage";
import { Avatar, Badge, DetailList, StatusBadge } from "../../components/ui/ui";
import { useAuth } from "../../context/AuthContext";
import { STAFF_STATUS } from "../../config/options";
import { fmtDate } from "../../lib/format";
import CreateLoginModal from "./CreateLoginModal";
import { loginDefaults, loginFields, stripLogin, useInlineLogin } from "./inlineLogin";
import { useLookups } from "../../hooks/useApi";

// Trainers take classes; the other designations are office staff (they get a login with an office user level).
export const DESIGNATIONS = ["Trainer", "Senior Trainer", "Administrator", "Accounts / Fees", "Counsellor", "Front office", "Other staff"];
export const TRAINER_DESIGNATIONS = ["Trainer", "Senior Trainer", "Instructor"];
const designationOptions = (v) => [...DESIGNATIONS, ...(v.designation && !DESIGNATIONS.includes(v.designation) ? [v.designation] : [])].map((d) => ({ value: d, label: d }));

const fields = [
  { name: "name", label: "Full name", required: true },
  { name: "designation", label: "Designation", type: "select", required: true, options: designationOptions, hint: "Trainer / Senior Trainer can be assigned to batches" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "email", label: "Email", type: "email" },
  { name: "joinedOn", label: "Joined on", type: "date" },
  { name: "status", label: "Status", type: "select", options: STAFF_STATUS, placeholder: false },
];

export default function Staff() {
  const { user } = useAuth();
  const [loginFor, setLoginFor] = useState(null);
  const [version, setVersion] = useState(0);
  const { roles = [] } = useLookups(user.isAdmin ? "roles" : null);
  const officeRoles = roles.filter((r) => r.kind === "custom" || r.kind === "admin");
  const inline = useInlineLogin();
  const allFields = user.isAdmin ? [...fields, ...loginFields({ officeRoles })] : fields;
  const defaultLevel = officeRoles.find((r) => r.name === "Accounts") || officeRoles.find((r) => r.kind === "custom");
  const columns = [
    { key: "name", label: "Name", sortable: true, primary: true, export: (r) => r.name,
      render: (r) => <div className="flex items-center gap-3"><Avatar name={r.name} src={r.avatarUrl} size={34} /><div><p className="font-semibold text-slate-800">{r.name}</p><p className="text-xs text-slate-500">{r.staffCode}</p></div></div> },
    { key: "designation", label: "Designation", sortable: true },
    { key: "isTrainer", label: "Role", render: (r) => (r.isTrainer ? <Badge tone="blue">Trainer</Badge> : <Badge tone="orange">Office</Badge>), export: (r) => (r.isTrainer ? "Trainer" : "Office") },
    { key: "activeBatches", label: "Running batches", sortable: true },
    { key: "phone", label: "Phone" },
    { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> },
  ];
  return (
    <>
      <ResourcePage key={version} title="Trainers & staff" subtitle="Trainers take classes; other staff can be given office logins." icon={Users}
        path="/staff" screen="staff" columns={columns} fields={allFields} defaults={{ status: "Active", designation: "Trainer", ...(user.isAdmin ? { ...loginDefaults(), loginRoleId: defaultLevel ? String(defaultLevel.id) : "" } : {}) }}
        transformPayload={(b) => { const s = stripLogin(b); return s.designation ? { ...s, isTrainer: TRAINER_DESIGNATIONS.includes(s.designation) } : s; }}
        afterSave={async (saved, mode, values) => {
          if (mode !== "create") return;
          const role = saved.isTrainer ? roles.find((r) => r.kind === "trainer") : roles.find((r) => String(r.id) === String(values.loginRoleId)) || defaultLevel;
          if (role && await inline.create({ person: saved, values, roleId: role.id, link: { staffId: saved.id } })) setVersion((v) => v + 1);
        }}
        exportName="staff" searchPlaceholder="Search name, code, phone, designation..." addLabel="Add staff member" labelOf={(r) => r.name}
        filters={[{ key: "status", label: "Status", options: STAFF_STATUS }, { key: "isTrainer", label: "Role", options: [{ value: "true", label: "Trainers" }, { value: "false", label: "Office staff" }] }]}
        rowActions={(r) => user.isAdmin && !r.hasLogin && <button className="btn btn-ghost !h-8 !px-2.5 !text-xs !text-accent-700" title="Create a sign-in for this person" aria-label="Create login" onClick={() => setLoginFor(r)}><KeyRound size={14} /> Create login</button>}
        detail={{ items: (r) => [["Code", r.staffCode], ["Designation", r.designation], ["Phone", r.phone], ["Email", r.email], ["Joined", fmtDate(r.joinedOn)], ["Running batches", r.activeBatches], ["Login", r.hasLogin ? "Yes" : "No"], ["Status", r.status]] }}
      />
      {inline.modal}
      {loginFor && <CreateLoginModal person={loginFor} kind={loginFor.isTrainer ? "trainer" : "staff"} onClose={() => setLoginFor(null)} onDone={() => setVersion((v) => v + 1)} />}
    </>
  );
}
