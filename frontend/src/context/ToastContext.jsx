import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { CheckCircle2, XCircle, Info, AlertTriangle } from "lucide-react";

// Every success / failure message in the app is a centred alert popup with an OK button (SweetAlert style).
//   toast(message, "success" | "error" | "info")      -> OK popup
//   await confirmBox(title, text, "Yes, delete")      -> OK / Cancel popup, resolves true/false
const bus = { push: null };
const open = (item) => new Promise((resolve) => (bus.push ? bus.push({ ...item, resolve }) : resolve(true)));
export const confirmBox = (title, text, confirmText = "Yes, continue") => open({ type: "warning", title, text, confirmText, cancelText: "Cancel" });

const LOOK = {
  success: { Icon: CheckCircle2, ring: "border-emerald-200 text-emerald-500", title: "Success" },
  error: { Icon: XCircle, ring: "border-red-200 text-red-500", title: "Failed" },
  info: { Icon: Info, ring: "border-sky-200 text-sky-500", title: "Notice" },
  warning: { Icon: AlertTriangle, ring: "border-amber-200 text-amber-500", title: "Are you sure?" },
};
const Ctx = createContext(() => {});
export const useToast = () => useContext(Ctx);

function AlertDialog({ item, onClose }) {
  const look = LOOK[item.type] || LOOK.info; const { Icon } = look; const ask = !!item.cancelText;
  useEffect(() => {
    const k = (e) => { if (e.key === "Escape") onClose(false); if (e.key === "Enter") onClose(true); };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [onClose]);
  return (
    <div className="app-alert fixed inset-0 z-[200] grid place-items-center bg-black/50 p-4 no-print" onMouseDown={(e) => e.target === e.currentTarget && !ask && onClose(true)}>
      <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-7 text-center shadow-2xl" style={{ animation: "pop .18s ease-out" }}>
        <div className={`mx-auto mb-4 grid h-20 w-20 place-items-center rounded-full border-4 ${look.ring}`}><Icon size={44} strokeWidth={1.8} /></div>
        <h2 className="alert-title text-2xl font-bold text-slate-800">{item.title || look.title}</h2>
        {item.text && <p className="alert-text mt-2 break-words text-slate-600">{item.text}</p>}
        <div className="mt-6 flex justify-center gap-3">
          {ask && <button className="btn btn-ghost" onClick={() => onClose(false)}>{item.cancelText}</button>}
          <button autoFocus className="alert-ok btn btn-primary min-w-24" onClick={() => onClose(true)}>{item.confirmText || "OK"}</button>
        </div>
      </div>
    </div>
  );
}

export function ToastProvider({ children }) {
  const [queue, setQueue] = useState([]);
  useEffect(() => { bus.push = (item) => setQueue((q) => [...q, item]); return () => { bus.push = null; }; }, []);
  const toast = useCallback((message, type = "success") => open({ type, text: String(message ?? "") }), []);
  const close = useCallback((ok) => setQueue((q) => { q[0]?.resolve(ok); return q.slice(1); }), []);
  return (
    <Ctx.Provider value={toast}>
      {children}
      {queue[0] && <AlertDialog key={queue.length} item={queue[0]} onClose={close} />}
    </Ctx.Provider>
  );
}
