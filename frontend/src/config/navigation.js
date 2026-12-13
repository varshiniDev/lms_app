import {
  Award, BadgeCheck, Bell, BookOpen, CalendarDays, ClipboardCheck, FileBarChart, FileText, GraduationCap, KeyRound, Layers,
  LayoutDashboard, Library, ListTree, PlayCircle, Settings, ShieldCheck, StickyNote, TrendingUp, UserPlus, Users, Wallet,
} from "lucide-react";

// key = screen permission key (same names as the backend's SCREENS). labels = friendlier names for portal logins.
export const NAV = [
  { group: "Overview", items: [
    { key: "dashboard", to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  ] },
  { group: "Academy", items: [
    { key: "students", to: "/students", label: "Students", icon: GraduationCap, labels: { trainer: "My students" } },
    { key: "staff", to: "/staff", label: "Trainers & staff", icon: Users },
    { key: "courses", to: "/courses", label: "Courses & syllabus", icon: BookOpen, labels: { student: "My courses", trainer: "My courses" } },
    { key: "batches", to: "/batches", label: "Batches", icon: Layers, labels: { student: "My batches", trainer: "My batches" } },
    { key: "enrollment", to: "/enrollments", label: "Enrollments", icon: UserPlus },
  ] },
  { group: "Classroom", items: [
    { key: "schedule", to: "/classes", label: "Classes", icon: CalendarDays, labels: { student: "My classes", trainer: "My classes" } },
    { key: "attendance", to: "/attendance", label: "Attendance", icon: ClipboardCheck, labels: { student: "My attendance" } },
    { key: "recordings", to: "/recordings", label: "Recordings", icon: PlayCircle, labels: { student: "Class recordings" } },
    { key: "notes", to: "/notes", label: "Class notes", icon: StickyNote },
    { key: "syllabus", to: "/syllabus", label: "Syllabus progress", icon: ListTree, labels: { student: "My syllabus" } },
    { key: "materials", to: "/materials", label: "Study materials", icon: Library },
  ] },
  { group: "Evaluation", items: [
    { key: "assignments", to: "/assignments", label: "Assignments", icon: FileText, labels: { student: "My assignments" } },
    { key: "assessments", to: "/assessments", label: "Assessments", icon: Award, labels: { student: "My results" } },
    { key: "monitoring", to: "/monitoring", label: "Progress", icon: TrendingUp, labels: { student: "My progress", trainer: "Student progress" } },
  ] },
  { group: "Office", items: [
    { key: "fees", to: "/fees", label: "Fees & payments", icon: Wallet, labels: { student: "My fees" } },
    { key: "certificates", to: "/certificates", label: "Certificates", icon: BadgeCheck, labels: { student: "My certificates" } },
    { key: "announcements", to: "/announcements", label: "Announcements", icon: Bell },
    { key: "reports", to: "/reports", label: "Reports", icon: FileBarChart },
  ] },
  { group: "Administration", items: [
    { key: "users", to: "/users", label: "Users & logins", icon: ShieldCheck },
    { key: "levels", to: "/levels", label: "User levels", icon: KeyRound },
    { key: "settings", to: "/settings", label: "Settings", icon: Settings },
  ] },
];
