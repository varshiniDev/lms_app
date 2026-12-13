// Today's classes with the Meet join window (link opens 15 minutes before class).
import { Link } from "react-router-dom";
import { CalendarCheck2, Clock, MonitorPlay, Video } from "lucide-react";
import { useFetch } from "../../hooks/useApi";
import { Badge, Card, CardHeader, EmptyState, Skeleton } from "../../components/ui/ui";
import { fmtSlot } from "../../lib/format";

const STATE = {
  live: { tone: "green", label: "Live now" }, upcoming: { tone: "cyan", label: "Later today" },
  ended: { tone: "gray", label: "Ended" }, cancelled: { tone: "red", label: "Cancelled" },
};

export function ClassCard({ c, student }) {
  const st = STATE[c.joinState] || STATE.upcoming;
  return (
    <div className={`relative flex flex-col gap-3 rounded-2xl border p-4 sm:flex-row sm:items-center ${c.joinState === "live" ? "border-emerald-200 bg-emerald-50/50" : "border-slate-100 bg-white"}`}>
      <div className="flex min-w-0 flex-1 items-center gap-3.5">
        <span className={`flex h-12 w-12 shrink-0 flex-col items-center justify-center rounded-2xl ${c.joinState === "live" ? "bg-emerald-500 text-white" : "bg-brand-50 text-brand-700"}`}>
          {c.joinState === "live" ? <MonitorPlay size={22} /> : <Clock size={20} />}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Link to={`/classes/${c.id}`} className="truncate font-semibold text-slate-900 hover:text-brand-700">{c.batchName}</Link>
            <Badge tone={st.tone}>{c.joinState === "live" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />}{st.label}</Badge>
          </div>
          <p className="truncate text-sm text-slate-500">{fmtSlot(c.startTime, c.endTime)} · {c.courseName}{c.title ? ` · ${c.title}` : ""}</p>
          {!student && c.trainerName && <p className="text-xs text-slate-400">Trainer: {c.trainerName}</p>}
          {student && c.attendsOnline === false && c.joinState !== "cancelled" && <p className="text-xs text-slate-500">You attend this batch in the classroom.</p>}
        </div>
      </div>
      <div className="flex gap-2">
        {c.meetLink && (c.canJoin || !student) && c.joinState !== "cancelled" && c.joinState !== "ended" && (
          <a href={c.meetLink} target="_blank" rel="noreferrer" className={`btn ${c.canJoin ? "btn-accent" : "btn-ghost"}`}><Video size={16} /> {c.canJoin ? "Join class" : "Meet link"}</a>
        )}
        <Link to={`/classes/${c.id}`} className="btn btn-ghost">Open</Link>
      </div>
    </div>
  );
}

export default function TodayClasses({ student, title = "Today's classes" }) {
  const t = useFetch("/live/today");
  const classes = t.data?.classes || [];
  return (
    <Card>
      <CardHeader title={title} icon={CalendarCheck2} subtitle={student ? "The Join button opens 15 minutes before class" : undefined} action={<Link to="/classes" className="text-sm font-semibold text-brand-600 hover:text-accent">All classes</Link>} />
      <div className="space-y-3 p-4">
        {t.loading && !t.data ? <><Skeleton className="h-20" /><Skeleton className="h-20" /></>
          : classes.length ? classes.map((c) => <ClassCard key={c.id} c={c} student={student} />)
            : <EmptyState compact icon={CalendarCheck2} title="No classes today" text="Enjoy the break, or revise yesterday's notes." />}
      </div>
    </Card>
  );
}
