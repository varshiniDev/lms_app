import { Link } from "react-router-dom";
import { Video, MapPin, Clock, CheckCircle2, ClipboardCheck } from "lucide-react";
import Badge from "../common/Badge";
import { useLive } from "../../hooks/useLive";

const inTime = (m) => (m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m} min`);
// Today's classes. Online classes show a "Join class" button from 15 minutes before the start until the class ends.
export default function TodayClasses({ manage = false, title = "Today's classes" }) {
  const { data, loading, error } = useLive();
  return (
    <div className="card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between"><h3 className="font-bold text-slate-900">{title}</h3><span className="text-xs text-slate-400">Updates every 30 seconds</span></div>
      {loading && <p className="py-6 text-center text-sm text-slate-400">Loading...</p>}
      {error && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</p>}
      {!loading && !data.length && !error && <p className="py-6 text-center text-sm text-slate-400">No classes today.</p>}
      <div className="space-y-3">
        {data.map((c, i) => {
          const canJoin = c.mode === "Online" && c.link && ["joinable", "live"].includes(c.state);
          return (
            <div key={i} className={`flex flex-wrap items-center gap-3 rounded-xl border p-3 ${canJoin ? "border-emerald-300 bg-emerald-50/60" : "border-slate-200"}`}>
              <div className="w-24 shrink-0 text-center"><div className="text-lg font-extrabold text-slate-900">{c.startTime}</div><div className="text-xs text-slate-500">to {c.endTime}</div></div>
              <div className="min-w-0 flex-1"><div className="truncate font-bold text-slate-900">{c.title}</div><div className="truncate text-sm text-slate-500">{c.batchName}{c.instructor ? ` - ${c.instructor}` : ""}</div>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs"><Badge>{c.mode}</Badge>
                  {c.state === "live" && <span className="rounded-full bg-red-100 px-2 py-0.5 font-bold text-red-700">LIVE NOW</span>}
                  {c.state === "joinable" && <span className="rounded-full bg-emerald-100 px-2 py-0.5 font-bold text-emerald-700">Starts in {inTime(Math.max(c.minutesToStart, 0))}</span>}
                  {c.state === "upcoming" && <span className="inline-flex items-center gap-1 text-slate-500"><Clock size={12} />Starts in {inTime(c.minutesToStart)}{c.mode === "Online" ? ` - join opens 15 min before` : ""}</span>}
                  {c.state === "ended" && <span className="text-slate-400">Class ended</span>}
                  {c.mode !== "Online" && c.room && <span className="inline-flex items-center gap-1 text-slate-600"><MapPin size={12} />{c.room}</span>}
                  {manage && c.attendanceMarked && <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 size={12} />Attendance marked</span>}
                  {manage && c.attendanceMarked && <span className="text-slate-500">{c.topicsClosedToday} topics closed</span>}
                </div></div>
              <div className="flex shrink-0 flex-wrap gap-2">
                {canJoin && <a href={c.link} target="_blank" rel="noreferrer" className="btn btn-primary !bg-emerald-600 hover:!bg-emerald-700 animate-pulse"><Video size={16} />{manage ? "Start / Join class" : "Join class"}</a>}
                {c.mode === "Online" && c.link && !canJoin && c.state !== "ended" && <span className="inline-flex items-center rounded-xl bg-slate-100 px-3 text-xs text-slate-500">Join opens {inTime(Math.max(c.minutesToStart - 15, 0))} from now</span>}
                {manage && <Link to={`/attendance/${c.batchId}`} className="btn btn-ghost"><ClipboardCheck size={16} />Attendance</Link>}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
