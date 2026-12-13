// One dashboard route; the API returns a different payload per kind of login (admin / trainer / student).
import { useAuth } from "../../context/AuthContext";
import { useFetch } from "../../hooks/useApi";
import { ErrorState, Skeleton } from "../../components/ui/ui";
import AdminDashboard from "./AdminDashboard";
import TrainerDashboard from "./TrainerDashboard";
import StudentDashboard from "./StudentDashboard";

export default function Dashboard() {
  const { user } = useAuth();
  const d = useFetch("/dashboard");
  if (d.error) return <ErrorState message={d.error} onRetry={d.reload} />;
  if (!d.data) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-28" />
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-24" />)}</div>
        <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-72 lg:col-span-2" /><Skeleton className="h-72" /></div>
      </div>
    );
  }
  const View = d.data.kind === "student" ? StudentDashboard : d.data.kind === "trainer" ? TrainerDashboard : AdminDashboard;
  return <div className="page"><View data={d.data} user={user} reload={d.reload} /></div>;
}

/** Gradient welcome banner shared by the three dashboards. */
export function Welcome({ title, text, children }) {
  return (
    <div className="relative mb-4 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-950 via-brand-900 to-brand-700 p-5 text-white shadow-xl shadow-brand-900/20 sm:mb-6 sm:p-8">
      <div className="login-grid pointer-events-none absolute inset-0 opacity-40" />
      <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-accent/30 blur-3xl" />
      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
        <div><h1 className="font-display text-xl font-bold sm:text-3xl">{title}</h1>{text && <p className="mt-1.5 max-w-xl text-sm text-brand-100 sm:text-base">{text}</p>}</div>
        {children && <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 sm:mx-0 sm:flex-wrap sm:px-0">{children}</div>}
      </div>
    </div>
  );
}
