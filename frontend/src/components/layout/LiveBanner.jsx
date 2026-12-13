import { Video } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useLive } from "../../hooks/useLive";
// Sticky banner for students and trainers: appears 15 minutes before an online class and stays until it ends
function Banner({ trainer }) {
  const { data } = useLive(); const c = data.find((x) => x.mode === "Online" && x.link && ["joinable", "live"].includes(x.state));
  if (!c) return null;
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-3 bg-emerald-600 px-4 py-2 text-sm text-white sm:px-6">
      <span className="font-semibold">{c.state === "live" ? "Class is live" : `Class starts in ${Math.max(c.minutesToStart, 0)} min`}: {c.title} ({c.batchName}, {c.startTime})</span>
      <a href={c.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-lg bg-white px-3 py-1.5 font-bold text-emerald-700 hover:bg-emerald-50"><Video size={16} />{trainer ? "Start / Join class" : "Join class"}</a>
    </div>
  );
}
export default function LiveBanner() { const { user } = useAuth(); return user?.kind === "student" || user?.kind === "trainer" ? <Banner trainer={user.kind === "trainer"} /> : null; }
