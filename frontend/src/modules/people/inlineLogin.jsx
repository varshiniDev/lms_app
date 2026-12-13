// "Also create a login" inside the Add student / Add staff form: username + password typed (or generated) right there.
import { useState } from "react";
import { Copy, KeyRound } from "lucide-react";
import api, { errMsg } from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { Modal } from "../../components/ui/Modal";
import { genPassword, suggestUsername } from "./CreateLoginModal";

export const TRAINER_DESIGNATIONS = ["Trainer", "Senior Trainer", "Instructor"];
const KEYS = ["createLogin", "loginUsername", "loginPassword", "loginRoleId"];

/** Extra form fields. officeRoles: user levels to offer office staff (staff form only). */
export function loginFields({ officeRoles = null } = {}) {
  const on = (v, mode) => mode === "create" && v.createLogin;
  return [
    { name: "createLogin", label: "Login", type: "checkbox", checkLabel: "Also create a login (username and password) now", full: true, show: (_v, mode) => mode === "create" },
    { name: "loginUsername", label: "Username", show: on, placeholder: "Leave empty: name + ID", hint: "Letters, numbers, dot, - or _" },
    { name: "loginPassword", label: "Password", show: on, hint: "8+ characters with letters and a number. They change it at first sign-in." },
    ...(officeRoles ? [{
      name: "loginRoleId", label: "User level", type: "select", placeholder: false, show: (v, mode) => on(v, mode) && !TRAINER_DESIGNATIONS.includes(v.designation),
      options: officeRoles.map((r) => ({ value: String(r.id), label: r.name })), hint: "Accounts = fees only · Front office = admissions",
    }] : []),
  ];
}
export const loginDefaults = () => ({ createLogin: true, loginPassword: genPassword() });
export const stripLogin = (b) => { const out = { ...b }; KEYS.forEach((k) => delete out[k]); return out; };

/** After the person is saved: create their login and show the details to share. */
export function useInlineLogin() {
  const ui = useToast();
  const [shown, setShown] = useState(null);

  const create = async ({ person, values, roleId, link }) => {
    if (!values?.createLogin) return false;
    const username = (values.loginUsername || "").trim() || suggestUsername(person.name, person.studentCode || person.staffCode);
    const password = values.loginPassword || genPassword();
    try {
      await api.post("/users", { username, password, fullName: person.name, email: person.email || undefined, roleId, ...link });
      setShown({ name: person.name, username, password });
      return true;
    } catch (x) {
      ui.error(`${person.name} was saved, but the login was not created: ${errMsg(x)} Use "Create login" on the row to try again.`);
      return false;
    }
  };

  const modal = shown && (
    <Modal open onClose={() => setShown(null)} size="sm" title={`Login created for ${shown.name}`} subtitle="Share these details. They set their own password at first sign-in."
      footer={<button className="btn btn-primary" onClick={() => setShown(null)}>Done</button>}>
      <div className="space-y-3">
        <div className="rounded-2xl border border-brand-100 bg-brand-50 p-4 font-mono text-sm">
          <p>Website: <b>{window.location.origin}</b></p>
          <p>Username: <b>{shown.username}</b></p>
          <p>Password: <b>{shown.password}</b></p>
        </div>
        <button className="btn btn-ghost w-full" onClick={() => { navigator.clipboard?.writeText(`Foundix LMS\n${window.location.origin}\nUsername: ${shown.username}\nPassword: ${shown.password}`).then(() => ui.success("Copied."), () => {}); }}>
          <Copy size={16} /> Copy details
        </button>
        <p className="flex items-center gap-1.5 text-xs text-slate-500"><KeyRound size={13} /> You can reset this password any time under Users &amp; logins.</p>
      </div>
    </Modal>
  );
  return { create, modal };
}
