// Centred modal and right-side slide-in drawer (bottom sheet on phones). Esc closes; page scroll is locked.
import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";

// onClose is usually an inline function (new on every render). Keep it in a ref so the effect runs only when the
// panel opens - otherwise every keystroke re-ran it and moved the cursor back to the first field.
function useOverlay(open, onClose) {
  const ref = useRef(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (!open) return undefined;
    const prev = document.activeElement;
    const k = (e) => { if (e.key === "Escape") closeRef.current?.(); };
    window.addEventListener("keydown", k);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    setTimeout(() => ref.current?.querySelector("input:not([type=hidden]),select,textarea,button[data-autofocus]")?.focus(), 30);
    return () => { window.removeEventListener("keydown", k); document.body.style.overflow = overflow; prev?.focus?.(); };
  }, [open]);
  return ref;
}

const SIZES = { sm: "max-w-md", md: "max-w-xl", lg: "max-w-3xl", xl: "max-w-5xl" };

export function Modal({ open, onClose, title, subtitle, size = "md", children, footer }) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[150] flex items-end justify-center bg-brand-950/50 backdrop-blur-[2px] sm:items-center sm:p-4" style={{ animation: "overlayIn .15s" }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={`flex max-h-[92dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl ${SIZES[size]}`} style={{ animation: "pop .18s ease-out" }}>
        <Header title={title} subtitle={subtitle} onClose={onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-4 sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, subtitle, children, footer, wide }) {
  const ref = useOverlay(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[150] flex justify-end bg-brand-950/40 backdrop-blur-[2px]" style={{ animation: "overlayIn .15s" }} onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
        className={`mt-auto flex max-h-[94dvh] w-full flex-col rounded-t-3xl bg-white shadow-2xl sm:mt-0 sm:h-[100dvh] sm:max-h-[100dvh] sm:rounded-none sm:rounded-l-3xl ${wide ? "sm:max-w-3xl" : "sm:max-w-xl"} drawer-panel`}>
        <Header title={title} subtitle={subtitle} onClose={onClose} />
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex shrink-0 flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-4 sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}

function Header({ title, subtitle, onClose }) {
  return (
    <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
      <div className="min-w-0">
        <h2 className="truncate font-display text-lg font-bold text-brand-900">{title}</h2>
        {subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}
      </div>
      <button onClick={onClose} className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700" aria-label="Close"><X size={20} /></button>
    </div>
  );
}
