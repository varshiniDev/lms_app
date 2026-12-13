// Public page (no sign-in): confirms a certificate using the code printed on it.
import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { BadgeCheck, Search, ShieldX } from "lucide-react";
import api, { errMsg, unwrap } from "../../services/api";
import Logo from "../../components/ui/Logo";
import { fmtDate } from "../../lib/format";
import { Spinner } from "../../components/ui/ui";
import { BRAND } from "../../config/brand";

export default function VerifyCertificate() {
  const { code: param } = useParams();
  const nav = useNavigate();
  const [code, setCode] = useState(param || "");
  const [state, setState] = useState({ loading: !!param, result: null, error: null });

  useEffect(() => {
    if (!param) return;
    setState({ loading: true, result: null, error: null });
    api.get(`/public/certificates/${encodeURIComponent(param)}`).then((r) => setState({ loading: false, result: unwrap(r), error: null })).catch((e) => setState({ loading: false, result: null, error: errMsg(e) }));
  }, [param]);

  const r = state.result;
  return (
    <div className="relative flex min-h-full items-center justify-center overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 px-4 py-12">
      <div className="login-grid pointer-events-none absolute inset-0 opacity-50" />
      <div className="relative w-full max-w-lg rounded-3xl bg-white p-6 shadow-2xl sm:p-9">
        <div className="mb-6 flex justify-center"><Logo height={70} /></div>
        <h1 className="text-center font-display text-2xl font-bold text-brand-900">Certificate verification</h1>
        <p className="mt-1 text-center text-sm text-slate-500">Enter the 12-character code printed at the bottom of the certificate.</p>
        <form className="mt-6 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) nav(`/verify/${code.trim().toUpperCase()}`); }}>
          <input className="input-lg font-mono uppercase tracking-widest" maxLength={14} value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXXXXXXXXX" aria-label="Verification code" />
          <button className="btn btn-primary !h-12 !px-4" aria-label="Verify"><Search size={18} /></button>
        </form>
        <div className="mt-6" aria-live="polite">
          {state.loading && <div className="flex justify-center py-4"><Spinner size={24} className="text-brand-600" /></div>}
          {state.error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{state.error}</p>}
          {r && (r.valid ? (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <p className="flex items-center gap-2 font-bold text-emerald-700"><BadgeCheck size={22} /> Genuine certificate</p>
              <dl className="mt-3 space-y-1.5 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Awarded to</dt><dd className="text-right font-semibold text-slate-900">{r.studentName}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Course</dt><dd className="text-right font-semibold text-slate-900">{r.courseName}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Certificate no.</dt><dd className="font-mono text-slate-900">{r.certificateNo}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Issued on</dt><dd className="text-slate-900">{fmtDate(r.issuedOn)}</dd></div>
                {r.grade && <div className="flex justify-between gap-4"><dt className="text-slate-500">Grade</dt><dd className="text-slate-900">{r.grade}</dd></div>}
              </dl>
              <p className="mt-3 text-xs text-emerald-700">Issued by {r.academyName}.</p>
            </div>
          ) : (
            <p className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 p-5 font-semibold text-red-700"><ShieldX size={22} /> No certificate matches this code.</p>
          ))}
        </div>
        <p className="mt-8 text-center text-xs text-slate-400">© {BRAND.year} {BRAND.name}</p>
      </div>
    </div>
  );
}
