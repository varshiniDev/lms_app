// Small shared building blocks used by every screen.
import { useEffect, useRef, useState } from "react";
import { AlertCircle, Inbox, Loader2, RefreshCw } from "lucide-react";
import { initials } from "../../lib/format";

export function PageHeader({ title, subtitle, icon: Icon, actions, children }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex min-w-0 items-center gap-3.5">
        {Icon && <span className="hidden h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-600 to-brand-800 text-white shadow-lg shadow-brand-900/20 sm:flex"><Icon size={22} /></span>}
        <div className="min-w-0">
          <h1 className="truncate font-display text-[22px] font-bold text-brand-900 sm:text-[26px]">{title}</h1>
          {subtitle && <p className="mt-0.5 text-sm text-slate-500">{subtitle}</p>}
          {children}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export const Card = ({ className = "", children, ...p }) => <div className={`card ${className}`} {...p}>{children}</div>;

export function CardHeader({ title, subtitle, action, icon: Icon }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
      <div className="flex min-w-0 items-center gap-2.5">
        {Icon && <Icon size={18} className="shrink-0 text-brand-500" />}
        <div className="min-w-0"><h3 className="truncate font-semibold text-slate-900">{title}</h3>{subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}</div>
      </div>
      {action}
    </div>
  );
}

const TONES = {
  brand: "from-brand-600 to-brand-800 shadow-brand-800/25",
  accent: "from-accent-400 to-accent-600 shadow-accent/30",
  tech: "from-tech-400 to-tech-500 shadow-tech/30",
  emerald: "from-emerald-400 to-emerald-600 shadow-emerald-500/30",
  violet: "from-violet-400 to-violet-600 shadow-violet-500/30",
  rose: "from-rose-400 to-rose-600 shadow-rose-500/30",
};
/** Counts up to a number (keeps any prefix/suffix such as ₹ or %). Respects reduced-motion. */
export function CountUp({ value, duration = 900 }) {
  const str = String(value ?? "");
  const m = str.match(/^([^\d-]*)(-?[\d,]+(?:\.\d+)?)(.*)$/);
  const target = m ? Number(m[2].replace(/,/g, "")) : null;
  const [n, setN] = useState(target == null ? null : 0);
  const raf = useRef(0);
  useEffect(() => {
    if (target == null) return undefined;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setN(target); return undefined; }
    const start = performance.now();
    const tick = (t) => { const p = Math.min(1, (t - start) / duration); setN(target * (1 - (1 - p) ** 3)); if (p < 1) raf.current = requestAnimationFrame(tick); };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [target, duration]);
  if (target == null) return str;
  const dec = (m[2].split(".")[1] || "").length;
  const shown = n ?? target; // value changed from text (e.g. "—") to a number: show it until the animation starts
  return `${m[1]}${shown.toLocaleString("en-IN", { minimumFractionDigits: dec, maximumFractionDigits: dec })}${m[3]}`;
}

export function StatCard({ label, value, hint, icon: Icon, tone = "brand", onClick }) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag onClick={onClick} className={`card stat-card group relative flex w-full items-center gap-3 overflow-hidden p-3.5 text-left transition duration-300 sm:gap-4 sm:p-5 ${onClick ? "hover:-translate-y-1 hover:shadow-lg hover:shadow-brand-900/10" : ""}`}>
      <span className={`pointer-events-none absolute -right-6 -top-6 h-20 w-20 rounded-full bg-gradient-to-br opacity-10 transition duration-500 group-hover:scale-150 ${TONES[tone]}`} />
      {Icon && <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg transition duration-300 group-hover:scale-110 group-hover:rotate-3 sm:h-12 sm:w-12 sm:rounded-2xl ${TONES[tone]}`}><Icon size={20} /></span>}
      <div className="relative min-w-0">
        <p className="line-clamp-2 text-[11px] font-semibold uppercase leading-tight tracking-wide text-slate-500 sm:truncate sm:text-xs">{label}</p>
        <p className="mt-0.5 truncate font-display text-xl font-bold text-slate-900 sm:text-2xl"><CountUp value={value} /></p>
        {hint && <p className="hidden truncate text-xs text-slate-500 sm:block">{hint}</p>}
      </div>
    </Tag>
  );
}

const BADGE = {
  green: "bg-emerald-50 text-emerald-700 ring-emerald-600/15",
  red: "bg-red-50 text-red-700 ring-red-600/15",
  amber: "bg-amber-50 text-amber-700 ring-amber-600/20",
  blue: "bg-brand-50 text-brand-700 ring-brand-600/15",
  orange: "bg-accent-50 text-accent-700 ring-accent-600/20",
  cyan: "bg-sky-50 text-sky-700 ring-sky-600/15",
  violet: "bg-violet-50 text-violet-700 ring-violet-600/15",
  gray: "bg-slate-100 text-slate-600 ring-slate-500/10",
};
export const Badge = ({ tone = "gray", children, className = "" }) => (
  <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset ${BADGE[tone]} ${className}`}>{children}</span>
);

const STATUS_TONE = {
  Active: "green", Completed: "blue", Upcoming: "cyan", Dropped: "red", Inactive: "gray", Closed: "gray", Open: "green",
  Paid: "green", Partial: "amber", Pending: "orange", Scheduled: "cyan", Cancelled: "red",
  Present: "green", Late: "amber", Absent: "red", Submitted: "amber", Graded: "green", Returned: "violet",
  ready: "green", hidden: "gray", pending: "amber", failed: "red", processing: "cyan", copying: "cyan",
  Good: "green", Watch: "amber", "At risk": "red", "No data": "gray", Online: "violet", Offline: "blue", Extra: "orange", Regular: "gray",
};
export const StatusBadge = ({ value }) => (value ? <Badge tone={STATUS_TONE[value] || "gray"}>{value}</Badge> : <span className="text-slate-400">—</span>);

export function Avatar({ name, src, size = 36, className = "" }) {
  const [broken, setBroken] = useState(false);
  if (src && !broken) return <img src={src} alt={name || ""} onError={() => setBroken(true)} className={`shrink-0 rounded-full bg-slate-100 object-cover ${className}`} style={{ width: size, height: size }} />;
  const palette = ["from-brand-500 to-brand-700", "from-accent-400 to-accent-600", "from-tech-400 to-brand-500", "from-violet-400 to-violet-600", "from-emerald-400 to-emerald-600"];
  const i = [...(name || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length;
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-white ${palette[i]} ${className}`} style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials(name)}</span>
  );
}

export function Progress({ value = 0, tone = "accent", className = "", label }) {
  const v = Math.max(0, Math.min(100, value || 0));
  const bar = tone === "accent" ? "from-accent-400 to-accent-600" : tone === "green" ? "from-emerald-400 to-emerald-600" : tone === "red" ? "from-rose-400 to-rose-600" : "from-brand-400 to-brand-600";
  return (
    <div className={className}>
      {label && <div className="mb-1 flex justify-between text-xs"><span className="text-slate-500">{label}</span><span className="font-semibold text-slate-700">{v}%</span></div>}
      <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full bg-gradient-to-r ${bar} transition-[width] duration-700`} style={{ width: `${v}%` }} />
      </div>
    </div>
  );
}

export const Skeleton = ({ className = "" }) => <div className={`skeleton rounded-lg ${className}`} />;
export function SkeletonCards({ n = 4, className = "h-24" }) {
  return <>{Array.from({ length: n }, (_, i) => <Skeleton key={i} className={className} />)}</>;
}

export function EmptyState({ icon: Icon = Inbox, title = "Nothing here yet", text, action, compact }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? "px-4 py-8" : "px-6 py-14"}`}>
      <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-400"><Icon size={26} /></span>
      <p className="font-semibold text-slate-800">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-slate-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-500"><AlertCircle size={26} /></span>
      <p className="font-semibold text-slate-800">Could not load this</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{message}</p>
      {onRetry && <button className="btn btn-ghost mt-4" onClick={onRetry}><RefreshCw size={16} /> Try again</button>}
    </div>
  );
}

export const Spinner = ({ size = 18, className = "" }) => <Loader2 size={size} className={`animate-spin ${className}`} />;

export function Tabs({ tabs, value, onChange }) {
  return (
    <div className="no-scrollbar -mx-1 flex gap-1 overflow-x-auto px-1" role="tablist">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={`flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${value === t.key ? "bg-brand-800 text-white shadow-md shadow-brand-900/20" : "text-slate-600 hover:bg-white hover:text-brand-800"}`}>
          {t.icon && <t.icon size={16} />} {t.label}
          {t.count != null && <span className={`rounded-full px-1.5 text-[11px] ${value === t.key ? "bg-white/20" : "bg-slate-200 text-slate-600"}`}>{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** Label/value list used in "view details" panels. */
export function DetailList({ items }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
      {items.filter(Boolean).map(([k, v]) => (
        <div key={k} className="min-w-0">
          <dt className="text-xs font-semibold uppercase tracking-wide text-slate-400">{k}</dt>
          <dd className="mt-0.5 break-words text-sm text-slate-800">{v ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
