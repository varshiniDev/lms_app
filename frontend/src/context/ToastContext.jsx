// Toast notifications (top-right, auto-dismiss) and a confirmation dialog for destructive actions.
//   const ui = useToast();  ui.success("Saved")  ui.error(err)  ui.info("...")
//   if (await ui.confirm({ title, text, confirmText, danger: true })) { ... }
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import { errMsg } from "../services/api";

const Ctx = createContext(null);
export const useToast = () => useContext(Ctx);

const LOOK = {
  success: { Icon: CheckCircle2, cls: "text-emerald-600 bg-emerald-50" },
  error: { Icon: XCircle, cls: "text-red-600 bg-red-50" },
  info: { Icon: Info, cls: "text-brand-600 bg-brand-50" },
};

function ConfirmDialog({ item, onClose }) {
  const okRef = useRef(null);
  useEffect(() => {
    okRef.current?.focus();
    const k = (e) => { if (e.key === "Escape") onClose(false); };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-brand-950/50 p-4 backdrop-blur-[2px]" onMouseDown={(e) => e.target === e.currentTarget && onClose(false)}>
      <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl" style={{ animation: "pop .16s ease-out" }}>
        <div className="flex gap-4">
          <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full ${item.danger ? "bg-red-50 text-red-600" : "bg-accent-50 text-accent-600"}`}><AlertTriangle size={22} /></span>
          <div className="min-w-0">
            <h2 id="confirm-title" className="text-lg font-bold text-slate-900">{item.title}</h2>
            {item.text && <p className="mt-1 text-sm text-slate-600">{item.text}</p>}
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-2">
          <button className="btn btn-ghost" onClick={() => onClose(false)}>Cancel</button>
          <button ref={okRef} className={`btn ${item.danger ? "btn-danger" : "btn-primary"}`} onClick={() => onClose(true)}>{item.confirmText || "Confirm"}</button>
        </div>
      </div>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const [dialog, setDialog] = useState(null);
  const seq = useRef(0);

  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), []);
  const push = useCallback((type, message) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-3), { id, type, message }]);
    setTimeout(() => dismiss(id), type === "error" ? 6500 : 3500);
  }, [dismiss]);

  const value = useMemo(() => ({
    success: (m) => push("success", m),
    error: (e) => push("error", typeof e === "string" ? e : errMsg(e)),
    info: (m) => push("info", m),
    confirm: (opts) => new Promise((resolve) => setDialog({ ...opts, resolve })),
  }), [push]);

  const closeDialog = useCallback((ok) => setDialog((d) => { d?.resolve(ok); return null; }), []);

  return (
    <Ctx.Provider value={value}>
      {children}
      <div className="pointer-events-none fixed right-3 top-3 z-[400] flex w-[min(24rem,calc(100vw-1.5rem))] flex-col gap-2 no-print" aria-live="polite">
        {toasts.map((t) => {
          const { Icon, cls } = LOOK[t.type];
          return (
            <div key={t.id} role="status" className="toast pointer-events-auto flex items-start gap-3 rounded-2xl border border-slate-100 bg-white p-3.5 pr-2 shadow-xl shadow-brand-900/10" style={{ animation: "toastIn .22s cubic-bezier(.2,.7,.2,1)" }}>
              <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${cls}`}><Icon size={18} /></span>
              <p className="flex-1 pt-1 text-sm font-medium text-slate-700">{t.message}</p>
              <button onClick={() => dismiss(t.id)} className="rounded-lg p-1 text-slate-400 hover:bg-slate-100" aria-label="Dismiss"><X size={16} /></button>
            </div>
          );
        })}
      </div>
      {dialog && <ConfirmDialog item={dialog} onClose={closeDialog} />}
    </Ctx.Provider>
  );
}
