// Create a portal login for a student or trainer (admin only). The person must change the password at first sign-in.
import { useState } from "react";
import { Camera, KeyRound, RefreshCw } from "lucide-react";
import { squareImage } from "../../services/images";
import { Avatar } from "../../components/ui/ui";
import api, { errMsg, fieldErrors } from "../../services/api";
import { useLookups } from "../../hooks/useApi";
import { useToast } from "../../context/ToastContext";
import { Modal } from "../../components/ui/Modal";
import { Field, Input, Select, useForm } from "../../components/ui/Form";
import { Spinner } from "../../components/ui/ui";

export const genPassword = () => {
  const a = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const d = "23456789";
  const pick = (s) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
  return `${Array.from({ length: 7 }, () => pick(a)).join("")}${pick(d)}${pick(d)}`;
};
export const suggestUsername = (name = "", code = "") => `${name.toLowerCase().replace(/[^a-z]+/g, ".").replace(/^\.|\.$/g, "").slice(0, 20)}${code ? `.${code.replace(/\D/g, "").replace(/^0+/, "")}` : ""}`;

export default function CreateLoginModal({ person, kind, onClose, onDone }) {
  const ui = useToast();
  const { roles = [] } = useLookups("roles");
  // students / trainers get their fixed level; office staff choose one (Accounts, Front office, Administrator...)
  const officeRoles = roles.filter((r) => r.kind === "custom" || r.kind === "admin");
  const form = useForm({ username: suggestUsername(person.name, person.studentCode || person.staffCode), password: genPassword(), email: person.email || "", roleId: "" });
  const guess = officeRoles.find((r) => (person.designation || "").toLowerCase().includes(r.name.toLowerCase().split(" ")[0])) || officeRoles.find((r) => r.kind === "custom");
  const role = kind === "staff" ? roles.find((r) => String(r.id) === (form.values.roleId || String(guess?.id || ""))) : roles.find((r) => r.kind === kind);
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [photo, setPhoto] = useState(null); // { file, url }
  const pickPhoto = async (e) => {
    const file = e.target.files?.[0]; e.target.value = "";
    if (!file) return;
    try { const sq = await squareImage(file); setPhoto({ file: sq, url: URL.createObjectURL(sq) }); } catch (x) { ui.error(x.message); }
  };

  const save = async (e) => {
    e?.preventDefault();
    if (!role) return;
    setBusy(true);
    try {
      const r = await api.post("/users", {
        username: form.values.username, password: form.values.password, fullName: person.name, email: form.values.email || undefined,
        roleId: role.id, ...(kind === "student" ? { studentId: person.id } : { staffId: person.id }),
      });
      if (photo) {
        const fd = new FormData(); fd.append("file", photo.file);
        await api.put(`/users/${r.data.data.id}/avatar`, fd).catch(() => ui.error("Login created, but the picture could not be saved."));
      }
      setCreated({ ...form.values });
      ui.success("Login created.");
      onDone?.();
    } catch (x) { form.setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };

  return (
    <Modal open onClose={onClose} title={`Create login for ${person.name}`} subtitle={kind === "student" ? "Student portal access" : kind === "trainer" ? "Trainer portal access" : "Office login - choose what they can access"} size="sm"
      footer={created ? <button className="btn btn-primary" onClick={onClose}>Done</button> : <>
        <button className="btn btn-ghost" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" onClick={save} disabled={busy || !role}>{busy ? <Spinner size={16} /> : <KeyRound size={16} />} Create login</button>
      </>}>
      {created ? (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Share these details with {person.name}. They will be asked to set their own password at first sign-in.</p>
          <div className="rounded-2xl border border-brand-100 bg-brand-50 p-4 font-mono text-sm">
            <p>Username: <b>{created.username}</b></p>
            <p>Password: <b>{created.password}</b></p>
          </div>
          <button className="btn btn-ghost w-full" onClick={() => { navigator.clipboard?.writeText(`Foundix LMS\nUsername: ${created.username}\nPassword: ${created.password}`); ui.success("Copied."); }}>Copy details</button>
        </div>
      ) : (
        <form onSubmit={save} className="space-y-4" noValidate>
          <div className="flex items-center gap-4">
            <Avatar name={person.name} src={photo?.url || person.avatarUrl} size={64} />
            <label className="btn btn-ghost cursor-pointer"><Camera size={16} /> {photo ? "Change picture" : "Add picture (optional)"}
              <input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={pickPhoto} /></label>
          </div>
          <Field label="Username" required error={form.errors.username} htmlFor="lg-user"><Input id="lg-user" value={form.values.username} onChange={(e) => form.set("username", e.target.value)} error={form.errors.username} /></Field>
          <Field label="Temporary password" required error={form.errors.password} hint="At least 8 characters with letters and a number." htmlFor="lg-pass">
            <div className="flex gap-2">
              <Input id="lg-pass" className="font-mono" value={form.values.password} onChange={(e) => form.set("password", e.target.value)} error={form.errors.password} />
              <button type="button" className="btn btn-ghost !px-3" onClick={() => form.set("password", genPassword())} aria-label="Generate password"><RefreshCw size={16} /></button>
            </div>
          </Field>
          {kind === "staff" && (
            <Field label="User level" required htmlFor="lg-role" hint="Accounts = fees only · Front office = admissions · Administrator = everything. Edit levels under User levels.">
              <Select id="lg-role" value={form.values.roleId || String(guess?.id || "")} onChange={(e) => form.set("roleId", e.target.value)} options={officeRoles.map((r) => ({ value: String(r.id), label: r.name }))} placeholder={false} />
            </Field>
          )}
          <Field label="Email (optional)" error={form.errors.email} htmlFor="lg-mail"><Input id="lg-mail" type="email" value={form.values.email} onChange={(e) => form.set("email", e.target.value)} /></Field>
          {!role && <p className="text-xs text-slate-500">Loading user levels...</p>}
          <button type="submit" hidden />
        </form>
      )}
    </Modal>
  );
}
