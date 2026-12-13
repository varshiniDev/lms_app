import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, Loader2, LogOut } from "lucide-react";
import Logo from "../../components/common/Logo";
import { useAuth } from "../../context/AuthContext";
import { errMsg, fieldErrors } from "../../services/api";

const rules = (p) => [
  { ok: p.length >= 8, label: "At least 8 characters" },
  { ok: /[A-Za-z]/.test(p), label: "Contains a letter" },
  { ok: /\d/.test(p), label: "Contains a number" },
];

/** Shown after the first sign-in (and after an office reset) until the user picks their own password. */
export default function ChangePasswordPage() {
  const { user, ready, changePassword, logout } = useAuth();
  const nav = useNavigate();
  const [f, setF] = useState({ current: "", next: "", confirm: "" });
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (ready && !user) return <Navigate to="/login" replace />;
  if (!user) return null;
  const checks = rules(f.next);
  const valid = checks.every((c) => c.ok) && f.next === f.confirm && f.current;

  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.confirm) { setErr("The two new passwords do not match."); return; }
    setErr(""); setBusy(true);
    try { await changePassword(f.current, f.next); nav("/", { replace: true }); }
    catch (x) { const fe = fieldErrors(x); setErr(fe.newPassword || fe.currentPassword || errMsg(x)); }
    finally { setBusy(false); }
  };
  const input = (k, label, auto) => (
    <div>
      <label htmlFor={k} className="label">{label}</label>
      <input id={k} type={show ? "text" : "password"} autoComplete={auto} className="input-lg" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );

  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 px-4 py-10">
      <div className="login-grid pointer-events-none absolute inset-0 opacity-50" />
      <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-accent/20 blur-3xl" />
      <div className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-2xl sm:p-9">
        <div className="mb-6 flex items-center justify-between">
          <Logo height={56} className="!p-0" />
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-accent-50 text-accent"><KeyRound size={22} /></span>
        </div>
        <h1 className="font-display text-2xl font-bold text-brand-900">Set your own password</h1>
        <p className="mt-1 text-sm text-slate-500">Hi {user.linkedName || user.fullName}, please replace the temporary password before you continue.</p>

        <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
          {err && <div role="alert" className="flex items-start gap-2 rounded-xl bg-red-50 px-3.5 py-3 text-sm text-red-700"><AlertCircle size={18} className="shrink-0" /> {err}</div>}
          {input("current", "Current (temporary) password", "current-password")}
          {input("next", "New password", "new-password")}
          <ul className="grid grid-cols-1 gap-1 sm:grid-cols-3">
            {checks.map((c) => (
              <li key={c.label} className={`flex items-center gap-1.5 text-xs ${c.ok ? "text-emerald-600" : "text-slate-400"}`}><CheckCircle2 size={14} /> {c.label}</li>
            ))}
          </ul>
          {input("confirm", "Confirm new password", "new-password")}
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} className="h-4 w-4 rounded accent-brand" />
            {show ? <EyeOff size={15} /> : <Eye size={15} />} Show passwords
          </label>
          <button disabled={busy || !valid} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-accent to-accent-600 font-semibold text-white shadow-lg shadow-accent/30 transition disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? <><Loader2 size={18} className="animate-spin" /> Saving...</> : "Save and continue"}
          </button>
        </form>
        <button onClick={logout} className="mx-auto mt-5 flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"><LogOut size={15} /> Sign out</button>
      </div>
    </div>
  );
}
