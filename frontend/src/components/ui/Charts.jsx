// Single-series charts in the brand navy: thin marks, recessive axes, hover tooltip. Months come as "YYYY-MM".
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const NAVY = "#1F4C8F";
const monthLabel = (ym) => new Date(`${ym}-01T00:00:00`).toLocaleDateString("en-IN", { month: "short" });
const axis = { tick: { fontSize: 11, fill: "#64748b" }, axisLine: false, tickLine: false };

function Tip({ active, payload, label, format }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl border border-slate-100 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="font-semibold text-slate-500">{new Date(`${label}-01T00:00:00`).toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</p>
      <p className="mt-0.5 text-sm font-bold text-slate-900">{format(payload[0].value)}</p>
    </div>
  );
}

export function MonthBars({ data, format = (v) => v, height = 220 }) {
  return (
    <div style={{ height: `min(${height}px, 48vw + 60px)` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
          <YAxis {...axis} width={56} allowDecimals={false} tickFormatter={(v) => (v >= 100000 ? `${Math.round(v / 1000)}k` : v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v)} />
          <Tooltip cursor={{ fill: "#EEF4FB" }} content={<Tip format={format} />} />
          <Bar dataKey="value" fill={NAVY} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthArea({ data, format = (v) => v, height = 220 }) {
  return (
    <div style={{ height: `min(${height}px, 48vw + 60px)` }} className="w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
          <defs><linearGradient id="fill-navy" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={NAVY} stopOpacity={0.18} /><stop offset="100%" stopColor={NAVY} stopOpacity={0} /></linearGradient></defs>
          <CartesianGrid vertical={false} stroke="#eef2f7" />
          <XAxis dataKey="month" tickFormatter={monthLabel} {...axis} />
          <YAxis {...axis} allowDecimals={false} />
          <Tooltip cursor={{ stroke: "#cbd5e1" }} content={<Tip format={format} />} />
          <Area type="monotone" dataKey="value" stroke={NAVY} strokeWidth={2} fill="url(#fill-navy)" dot={{ r: 3, fill: NAVY, strokeWidth: 0 }} activeDot={{ r: 5 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars as plain HTML (labels + values always visible). */
export function BarList({ items, format = (v) => v }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <ul className="space-y-3">
      {items.map((i) => (
        <li key={i.label}>
          <div className="mb-1 flex justify-between text-sm"><span className="text-slate-600">{i.label}</span><span className="font-semibold text-slate-800">{format(i.value)}</span></div>
          <div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-600" style={{ width: `${(100 * i.value) / max}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
