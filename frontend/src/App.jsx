import { lazy, Suspense } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { ShieldOff } from "lucide-react";
import { useAuth } from "./context/AuthContext";
import { canSee, firstPath } from "./lib/access";
import AppShell from "./components/layout/AppShell";
import LoginPage from "./modules/auth/LoginPage";
import ChangePasswordPage from "./modules/auth/ChangePasswordPage";
import { EmptyState, Skeleton } from "./components/ui/ui";

const Dashboard = lazy(() => import("./modules/dashboard/Dashboard"));
const Students = lazy(() => import("./modules/people/Students"));
const Staff = lazy(() => import("./modules/people/Staff"));
const Courses = lazy(() => import("./modules/academics/Courses"));
const CourseSyllabus = lazy(() => import("./modules/academics/CourseSyllabus"));
const Batches = lazy(() => import("./modules/academics/Batches"));
const Enrollments = lazy(() => import("./modules/academics/Enrollments"));
const Classes = lazy(() => import("./modules/classroom/Classes"));
const ClassDay = lazy(() => import("./modules/classroom/ClassDay"));
const Attendance = lazy(() => import("./modules/classroom/Attendance"));
const Recordings = lazy(() => import("./modules/classroom/Recordings"));
const Notes = lazy(() => import("./modules/classroom/Notes"));
const SyllabusProgress = lazy(() => import("./modules/classroom/SyllabusProgress"));
const Materials = lazy(() => import("./modules/learning/Materials"));
const Assignments = lazy(() => import("./modules/learning/Assignments"));
const AssignmentDetail = lazy(() => import("./modules/learning/AssignmentDetail"));
const Assessments = lazy(() => import("./modules/learning/Assessments"));
const AssessmentResults = lazy(() => import("./modules/learning/AssessmentResults"));
const Monitoring = lazy(() => import("./modules/learning/Monitoring"));
const Fees = lazy(() => import("./modules/finance/Fees"));
const Certificates = lazy(() => import("./modules/finance/Certificates"));
const Announcements = lazy(() => import("./modules/finance/Announcements"));
const Reports = lazy(() => import("./modules/finance/Reports"));
const Users = lazy(() => import("./modules/admin/Users"));
const UserLevels = lazy(() => import("./modules/admin/UserLevels"));
const Settings = lazy(() => import("./modules/admin/Settings"));
const VerifyCertificate = lazy(() => import("./modules/public/VerifyCertificate"));

const Splash = () => (
  <div className="flex min-h-full items-center justify-center bg-brand-950">
    <div className="h-10 w-10 animate-spin rounded-full border-4 border-white/15 border-t-accent" role="status" aria-label="Loading" />
  </div>
);
const PageLoading = () => <div className="space-y-4"><Skeleton className="h-14 w-1/2" /><Skeleton className="h-96" /></div>;

/** Signed-in area. Unknown/forbidden screens go to the first screen the login may open. */
function Guard() {
  const { user, ready } = useAuth();
  const loc = useLocation();
  if (!ready) return <Splash />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (user.mustChangePassword) return <Navigate to="/change-password" replace />;
  return <AppShell />;
}

function Allow({ k, children }) {
  const { user } = useAuth();
  if (canSee(user, k)) return <Suspense fallback={<PageLoading />}>{children}</Suspense>;
  const to = firstPath(user);
  if (to) return <Navigate to={to} replace />; // not allowed here: go to the first screen this login may open
  return <EmptyState icon={ShieldOff} title="No screens are assigned to your user level" text="Ask the academy administrator to give your level access." />;
}

const R = (k, El) => <Allow k={k}><El /></Allow>;

export default function App() {
  return (
    <Suspense fallback={<Splash />}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/change-password" element={<ChangePasswordPage />} />
        <Route path="/verify" element={<VerifyCertificate />} />
        <Route path="/verify/:code" element={<VerifyCertificate />} />
        <Route element={<Guard />}>
          <Route index element={R("dashboard", Dashboard)} />
          <Route path="students" element={R("students", Students)} />
          <Route path="staff" element={R("staff", Staff)} />
          <Route path="courses" element={R("courses", Courses)} />
          <Route path="courses/:id" element={R("courses", CourseSyllabus)} />
          <Route path="batches" element={R("batches", Batches)} />
          <Route path="enrollments" element={R("enrollment", Enrollments)} />
          <Route path="classes" element={R("schedule", Classes)} />
          <Route path="classes/:id" element={R("schedule", ClassDay)} />
          <Route path="attendance" element={R("attendance", Attendance)} />
          <Route path="recordings" element={R("recordings", Recordings)} />
          <Route path="notes" element={R("notes", Notes)} />
          <Route path="syllabus" element={R("syllabus", SyllabusProgress)} />
          <Route path="materials" element={R("materials", Materials)} />
          <Route path="assignments" element={R("assignments", Assignments)} />
          <Route path="assignments/:id" element={R("assignments", AssignmentDetail)} />
          <Route path="assessments" element={R("assessments", Assessments)} />
          <Route path="assessments/:id" element={R("assessments", AssessmentResults)} />
          <Route path="monitoring" element={R("monitoring", Monitoring)} />
          <Route path="fees" element={R("fees", Fees)} />
          <Route path="certificates" element={R("certificates", Certificates)} />
          <Route path="announcements" element={R("announcements", Announcements)} />
          <Route path="reports" element={R("reports", Reports)} />
          <Route path="users" element={R("users", Users)} />
          <Route path="levels" element={R("levels", UserLevels)} />
          <Route path="settings" element={R("settings", Settings)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
