import { useRef } from "react";
import { Camera, LockOpen, ShieldCheck } from "lucide-react";
import { squareImage } from "../../services/images";
import api from "../../services/api";
import ResourcePage from "../../components/ui/ResourcePage";
import { Avatar, Badge } from "../../components/ui/ui";
import { useLookups } from "../../hooks/useApi";
import { YES_NO, toOptions } from "../../config/options";
import { fmtDateTime, relTime } from "../../lib/format";

function PhotoButton({ user, h }) {
  const input = useRef(null);
  const pick = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f) return;
    try { const fd = new FormData(); fd.append("file", await squareImage(f)); await api.put(`/users/${user.id}/avatar`, fd); h.ui.success("Picture updated."); h.reload(); }
    catch (x) { h.ui.error(x.response ? x : x.message); }
  };
  return <>
    <button className="icon-btn text-slate-500" title="Change picture" aria-label="Change picture" onClick={() => input.current?.click()}><Camera size={16} /></button>
    <input ref={input} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pick} aria-label={`Picture for ${user.fullName}`} />
  </>;
}

const KIND_TONE = { admin: "violet", trainer: "blue", student: "green", custom: "orange" };

export default function Users() {
  const { roles = [], students = [], staff = [] } = useLookups("roles,students,staff");
  const kindOf = (roleId) => roles.find((r) => String(r.id) === String(roleId))?.kind;
  const fields = [
    { name: "fullName", label: "Full name", required: true },
    { name: "username", label: "Username", required: true, hint: "Letters, numbers, dot, - or _" },
    { name: "roleId", label: "User level", type: "select", required: true, options: toOptions(roles) },
    { name: "studentId", label: "Student", type: "select", options: toOptions(students, (s) => `${s.name} (${s.studentCode})`), show: (v) => kindOf(v.roleId) === "student", required: true },
    { name: "staffId", label: "Trainer", type: "select", options: toOptions(staff.filter((s) => s.isTrainer), (s) => `${s.name} (${s.staffCode})`), show: (v) => kindOf(v.roleId) === "trainer", required: true },
    { name: "email", label: "Email", type: "email" },
    { name: "password", label: "Password", type: "password", hint: "On edit: leave empty to keep the current password. A new password signs the user out everywhere.", required: true },
    { name: "isActive", label: "Active", type: "checkbox", checkLabel: "Login is active" },
    { name: "mustChangePassword", label: "Change password", type: "checkbox", checkLabel: "Must set a new password at next sign-in" },
  ];
  const columns = [
    { key: "fullName", label: "User", sortable: true, primary: true, render: (r) => <div className="flex items-center gap-3"><Avatar name={r.fullName} src={r.avatarUrl} size={34} /><div><p className="font-semibold text-slate-800">{r.fullName}</p><p className="text-xs text-slate-500">@{r.username}</p></div></div>, export: (r) => r.fullName },
    { key: "roleName", label: "Level", sortable: true, render: (r) => <Badge tone={KIND_TONE[r.roleKind]}>{r.roleName}</Badge> },
    { key: "linkedName", label: "Linked to", render: (r) => r.linkedName || <span className="text-slate-400">—</span> },
    { key: "lastLoginAt", label: "Last sign-in", sortable: true, render: (r) => (r.lastLoginAt ? <span title={fmtDateTime(r.lastLoginAt)}>{relTime(r.lastLoginAt)}</span> : "Never") },
    { key: "isActive", label: "Status", render: (r) => (r.lockedUntil && new Date(r.lockedUntil) > new Date() ? <Badge tone="red">Locked</Badge> : r.isActive ? <Badge tone="green">Active</Badge> : <Badge>Disabled</Badge>), export: (r) => (r.isActive ? "Active" : "Disabled") },
  ];
  return (
    <ResourcePage title="Users & logins" subtitle="Who can sign in, and with which user level." icon={ShieldCheck}
      path="/users" screen="users" columns={columns} fields={fields} defaults={{ isActive: true, mustChangePassword: true }}
      exportName="users" searchPlaceholder="Search name, username, email..." addLabel="Add login" labelOf={(r) => r.fullName}
      filters={[{ key: "roleId", label: "Level", options: toOptions(roles) }, { key: "isActive", label: "Active", options: YES_NO }]}
      rowActions={(r, h) => <><PhotoButton user={r} h={h} />{r.lockedUntil && new Date(r.lockedUntil) > new Date() && (
        <button className="icon-btn text-accent-600" title="Unlock" aria-label="Unlock" onClick={async () => { try { await api.post(`/users/${r.id}/unlock`); h.ui.success("Unlocked."); h.reload(); } catch (x) { h.ui.error(x); } }}><LockOpen size={16} /></button>
      )}</>}
      transformPayload={(b) => {
        const kind = kindOf(b.roleId);
        if (kind !== "student") delete b.studentId;
        if (kind !== "trainer") delete b.staffId;
        return b;
      }}
    />
  );
}
