import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, KeyRound, LayoutGrid, LogOut, Menu, Settings, X } from "lucide-react";
import { NAV } from "../../config/navigation";
import { canSee } from "../../lib/access";
import { useAuth } from "../../context/AuthContext";
import { visibleNav } from "../../lib/access";
import { BRAND } from "../../config/brand";
import Logo from "../ui/Logo";
import { Avatar } from "../ui/ui";

const KIND_LABEL = { admin: "Administrator", trainer: "Trainer", student: "Student", custom: "Staff" };

function Sidebar({ open, onClose }) {
  const { user } = useAuth();
  const groups = visibleNav(user);
  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-brand-950/50 backdrop-blur-[2px] lg:hidden" onClick={onClose} style={{ animation: "overlayIn .15s" }} />}
      <aside className={`fixed inset-y-0 left-0 z-50 flex w-[272px] flex-col bg-gradient-to-b from-brand-950 via-brand-900 to-brand-950 transition-transform duration-300 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`} aria-label="Sidebar">
        <div className="login-grid pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative flex items-center gap-3 border-b border-white/10 px-4 pb-4 pt-5">
          <Logo height={40} className="!p-1 shadow-lg shadow-black/20" />
          <div className="min-w-0 flex-1 leading-tight">
            <p className="font-display text-lg font-bold tracking-wide text-white">{BRAND.short.toUpperCase()} <span className="text-accent">{BRAND.product}</span></p>
            <p className="truncate text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-300">{user?.kind === "student" ? "Student portal" : user?.kind === "trainer" ? "Trainer portal" : BRAND.institute}</p>
          </div>
          <button className="rounded-xl p-2 text-brand-200 hover:bg-white/10 lg:hidden" onClick={onClose} aria-label="Close menu"><X size={20} /></button>
        </div>
        <nav aria-label="Main navigation" className="nav-scroll relative flex-1 space-y-5 overflow-y-auto px-3 pb-6 pt-4">
          {groups.map((g) => (
            <div key={g.group}>
              <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.16em] text-brand-400">{g.group}</p>
              <div className="space-y-0.5">
                {g.items.map((i) => (
                  <NavLink key={i.to} to={i.to} end={i.end} onClick={onClose} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
                    <i.icon size={18} className="shrink-0" /> <span className="truncate">{i.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>
        <div className="relative border-t border-white/10 px-5 py-4 text-[11px] text-brand-400">© {BRAND.year} {BRAND.name}</div>
      </aside>
    </>
  );
}

function UserMenu() {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const k = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", k);
    return () => document.removeEventListener("mousedown", k);
  }, []);
  const name = user.linkedName || user.fullName;
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2.5 rounded-2xl py-1.5 pl-1.5 pr-2 transition hover:bg-slate-100" aria-haspopup="menu" aria-expanded={open}>
        <Avatar name={name} src={user.avatarUrl} size={36} />
        <span className="hidden min-w-0 text-left sm:block">
          <span className="block max-w-[10rem] truncate text-sm font-semibold text-slate-800">{name}</span>
          <span className="block text-xs text-slate-500">{user.role?.name || KIND_LABEL[user.kind]}</span>
        </span>
        <ChevronDown size={16} className="hidden text-slate-400 sm:block" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-2xl border border-slate-100 bg-white p-1.5 shadow-xl" style={{ animation: "pop .12s ease-out" }}>
          <div className="px-3 py-2.5"><p className="truncate text-sm font-semibold text-slate-800">{name}</p><p className="truncate text-xs text-slate-500">@{user.username}</p></div>
          <div className="my-1 h-px bg-slate-100" />
          <button role="menuitem" className="menu-item" onClick={() => { setOpen(false); nav("/settings"); }}><Settings size={16} /> Settings</button>
          <button role="menuitem" className="menu-item" onClick={() => { setOpen(false); nav("/settings?tab=password"); }}><KeyRound size={16} /> Change password</button>
          <button role="menuitem" className="menu-item !text-red-600 hover:!bg-red-50" onClick={async () => { setOpen(false); await logout(); nav("/login", { replace: true }); }}><LogOut size={16} /> Sign out</button>
        </div>
      )}
    </div>
  );
}

// Phone / tablet: app-style bottom tab bar. The tabs depend on the kind of login; "More" opens the full menu.
const TABS = {
  student: ["dashboard", "schedule", "recordings", "assignments"],
  trainer: ["dashboard", "schedule", "attendance", "assignments"],
  other: ["dashboard", "students", "schedule", "fees"],
};
const SHORT = { dashboard: "Home", schedule: "Classes", recordings: "Videos", assignments: "Tasks", attendance: "Attendance", students: "Students", fees: "Fees", batches: "Batches", enrollment: "Enroll", courses: "Courses" };
function BottomNav({ onMore }) {
  const { user } = useAuth();
  const items = NAV.flatMap((g) => g.items);
  let keys = (TABS[user.kind] || TABS.other).filter((k) => canSee(user, k));
  for (const i of items) { if (keys.length >= 4) break; if (!keys.includes(i.key) && canSee(user, i.key) && !["users", "levels", "settings"].includes(i.key)) keys.push(i.key); }
  const tabs = keys.map((k) => items.find((i) => i.key === k)).filter(Boolean);
  return (
    <nav aria-label="Quick navigation" className="bottom-nav fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md lg:hidden">
      <div className="mx-auto grid max-w-xl" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
        {tabs.map((t) => (
          <NavLink key={t.key} to={t.to} end={t.end} className={({ isActive }) => `tab-item ${isActive ? "active" : ""}`}>
            <span className="tab-icon"><t.icon size={21} /></span>
            <span className="truncate">{SHORT[t.key] || t.label}</span>
          </NavLink>
        ))}
        <button onClick={onMore} className="tab-item" aria-label="More menu">
          <span className="tab-icon"><LayoutGrid size={21} /></span><span>More</span>
        </button>
      </div>
    </nav>
  );
}

export default function AppShell() {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  const today = new Date().toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" });
  return (
    <div className="flex min-h-full">
      <Sidebar open={open} onClose={() => setOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="app-top sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200/70 bg-white/90 px-3 backdrop-blur-md sm:h-16 sm:gap-3 sm:px-6">
          <button className="rounded-xl p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu size={22} /></button>
          <div className="flex items-center gap-2 lg:hidden">
            <img src="/logo.png" alt="" className="h-8 w-8 rounded-lg object-contain ring-1 ring-slate-200" />
            <span className="font-display text-[15px] font-bold tracking-wide text-brand-900">FOUNDIX <span className="text-accent">LMS</span></span>
          </div>
          <p className="hidden text-sm font-medium text-slate-500 lg:block">{today}</p>
          <div className="ml-auto"><UserMenu /></div>
        </header>
        <main className="app-main mx-auto w-full max-w-[1400px] flex-1 px-3.5 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8" key={loc.pathname}>
          <Outlet />
        </main>
        <BottomNav onMore={() => setOpen(true)} />
      </div>
    </div>
  );
}
