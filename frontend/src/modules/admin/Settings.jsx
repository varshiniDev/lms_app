// Settings: my profile, change password, sign out everywhere; academy details (admin).
import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Building2, KeyRound, LogOut, Save, Settings as SettingsIcon, UserRound } from "lucide-react";
import api, { errMsg, fieldErrors, unwrap } from "../../services/api";
import { useFetch } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Card, CardHeader, DetailList, PageHeader, Skeleton, Spinner, Tabs } from "../../components/ui/ui";
import AvatarPicker from "../../components/ui/AvatarPicker";
import { Field, FormFields, Input, useForm } from "../../components/ui/Form";
import { toFormValues, toPayload } from "../../components/ui/ResourcePage";

export default function Settings() {
  const { user } = useAuth();
  const [sp, setSp] = useSearchParams();
  const tab = sp.get("tab") || "profile";
  const tabs = [{ key: "profile", label: "My account", icon: UserRound }, { key: "password", label: "Password", icon: KeyRound }, ...(user.isAdmin ? [{ key: "academy", label: "Academy details", icon: Building2 }] : [])];
  return (
    <div className="page space-y-5">
      <PageHeader title="Settings" icon={SettingsIcon} subtitle="Your account and, for administrators, the academy details printed on receipts and certificates." />
      <Tabs tabs={tabs} value={tab} onChange={(k) => setSp({ tab: k }, { replace: true })} />
      {tab === "profile" && <Profile />}
      {tab === "password" && <PasswordForm />}
      {tab === "academy" && user.isAdmin && <Academy />}
    </div>
  );
}

function Profile() {
  const { user, logout, setAvatar } = useAuth();
  const ui = useToast();
  const nav = useNavigate();
  const everywhere = async () => {
    if (!(await ui.confirm({ title: "Sign out on all devices?", text: "You will need to sign in again everywhere, including here.", confirmText: "Sign out everywhere" }))) return;
    try { await api.post("/auth/logout-all"); } catch { /* signing out anyway */ }
    await logout(); nav("/login", { replace: true });
  };
  return (
    <Card className="max-w-2xl p-6">
      <div className="mb-6 flex flex-wrap items-center gap-5"><AvatarPicker name={user.linkedName || user.fullName} src={user.avatarUrl}
        upload={async (f) => { const fd = new FormData(); fd.append("file", f); return unwrap(await api.put("/me/avatar", fd)); }}
        remove={async () => unwrap(await api.delete("/me/avatar"))} onChange={setAvatar} /><div><p className="font-display text-xl font-bold text-brand-900">{user.linkedName || user.fullName}</p><p className="text-sm text-slate-500">@{user.username} · {user.role?.name}</p></div></div>
      <DetailList items={[["Username", user.username], ["User level", user.role?.name], ["Email", user.email], ["Screens", Object.keys(user.permissions || {}).length]]} />
      <button className="btn btn-ghost mt-6" onClick={everywhere}><LogOut size={16} /> Sign out on all devices</button>
    </Card>
  );
}

function PasswordForm() {
  const { changePassword } = useAuth();
  const ui = useToast();
  const [v, setV] = useState({ current: "", next: "", confirm: "" });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    if (v.next !== v.confirm) { setErrors({ confirm: "The passwords do not match." }); return; }
    setBusy(true);
    try { await changePassword(v.current, v.next); ui.success("Password changed. Other devices were signed out."); setV({ current: "", next: "", confirm: "" }); setErrors({}); }
    catch (x) { const f = fieldErrors(x); setErrors({ current: f.currentPassword, next: f.newPassword }); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Card className="max-w-lg">
      <CardHeader title="Change password" subtitle="At least 8 characters with letters and a number." icon={KeyRound} />
      <form onSubmit={save} className="space-y-4 p-5" noValidate>
        <Field label="Current password" error={errors.current} htmlFor="pw-c"><Input id="pw-c" type="password" autoComplete="current-password" value={v.current} onChange={(e) => setV({ ...v, current: e.target.value })} error={errors.current} /></Field>
        <Field label="New password" error={errors.next} htmlFor="pw-n"><Input id="pw-n" type="password" autoComplete="new-password" value={v.next} onChange={(e) => setV({ ...v, next: e.target.value })} error={errors.next} /></Field>
        <Field label="Confirm new password" error={errors.confirm} htmlFor="pw-r"><Input id="pw-r" type="password" autoComplete="new-password" value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} error={errors.confirm} /></Field>
        <button className="btn btn-primary" disabled={busy || !v.current || !v.next}>{busy ? <Spinner size={16} /> : <Save size={16} />} Change password</button>
      </form>
    </Card>
  );
}

const ACADEMY_FIELDS = [
  { name: "name", label: "Academy name", required: true },
  { name: "tagline", label: "Tagline" },
  { name: "phone", label: "Phone", type: "tel" },
  { name: "email", label: "Email", type: "email" },
  { name: "website", label: "Website", type: "url" },
  { name: "gstin", label: "GSTIN" },
  { name: "address", label: "Address", type: "textarea", rows: 3 },
  { name: "certificateSignatory", label: "Certificate signed by", placeholder: "e.g. Director" },
  { name: "receiptFooter", label: "Receipt footer note", full: true },
];
function Academy() {
  const ui = useToast();
  const a = useFetch("/settings/academy");
  const form = useForm({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (a.data) form.reset(toFormValues(ACADEMY_FIELDS, a.data)); }, [a.data]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try { a.setData(unwrap(await api.put("/settings/academy", toPayload(ACADEMY_FIELDS, form.values, "edit")))); ui.success("Academy details saved."); }
    catch (x) { form.setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  if (!a.data) return <Skeleton className="h-80 max-w-3xl" />;
  return (
    <Card className="max-w-3xl">
      <CardHeader title="Academy details" subtitle="Printed on fee receipts and certificates." icon={Building2} />
      <form onSubmit={save} className="p-5" noValidate>
        <FormFields fields={ACADEMY_FIELDS} form={form} mode="edit" />
        <button className="btn btn-primary mt-5" disabled={busy}>{busy ? <Spinner size={16} /> : <Save size={16} />} Save</button>
      </form>
    </Card>
  );
}
