import { useEffect, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, BookOpenCheck, Eye, EyeOff, Loader2, Lock, MonitorPlay, ShieldCheck, Sparkles, User } from "lucide-react";
import Logo from "../../components/common/Logo";
import { BRAND } from "../../config/brand";
import { useAuth } from "../../context/AuthContext";
import api, { errMsg, unwrap } from "../../services/api";
import QuoteCarousel from "./QuoteCarousel";

const FEATURES = [
  { icon: MonitorPlay, label: "Live classes & recordings" },
  { icon: BookOpenCheck, label: "Day-by-day notes & syllabus" },
  { icon: Sparkles, label: "AI-first curriculum" },
];

/** Active programmes from the database (public list: names only). */
function usePrograms() {
  const [list, setList] = useState([]);
  useEffect(() => {
    let alive = true;
    api.get("/public/courses").then((r) => alive && setList(unwrap(r))).catch(() => {});
    return () => { alive = false; };
  }, []);
  return list;
}

export default function LoginPage() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const from = useLocation().state?.from || "/";
  const programs = usePrograms();
  const [f, setF] = useState({ username: "", password: "" });
  const [show, setShow] = useState(false);
  const [caps, setCaps] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={user.mustChangePassword ? "/change-password" : from} replace />;

  const submit = async (e) => {
    e.preventDefault();
    if (!f.username.trim() || !f.password) { setErr("Enter your username and password."); return; }
    setErr(""); setBusy(true);
    try {
      const u = await login(f.username, f.password);
      nav(u.mustChangePassword ? "/change-password" : from, { replace: true });
    } catch (x) {
      setErr(x.response?.status === 401 ? "Wrong username or password." : errMsg(x));
      setF((p) => ({ ...p, password: "" }));
    } finally { setBusy(false); }
  };
  const capsCheck = (e) => setCaps(e.getModifierState?.("CapsLock") ?? false);

  return (
    <div className="flex min-h-full flex-col bg-white lg:flex-row">
      {/* ---------- Brand panel ---------- */}
      <section className="relative isolate hidden overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 lg:flex lg:w-[56%] lg:flex-col lg:justify-between lg:p-12 xl:p-16">
        <div className="login-grid pointer-events-none absolute inset-0 -z-10 opacity-60" />
        <div className="pointer-events-none absolute -right-32 -top-32 -z-10 h-[30rem] w-[30rem] rounded-full bg-accent/25 blur-3xl motion-safe:animate-float" />
        <div className="pointer-events-none absolute -bottom-40 -left-24 -z-10 h-[28rem] w-[28rem] rounded-full bg-tech/20 blur-3xl motion-safe:animate-float" style={{ animationDelay: "-3s" }} />
        <svg className="pointer-events-none absolute bottom-0 right-0 -z-10 h-2/3 w-2/3 opacity-[0.12]" viewBox="0 0 400 300" fill="none" aria-hidden="true">
          <path d="M0 290 C120 270 200 220 260 150 S360 40 400 10" stroke="url(#g)" strokeWidth="10" strokeLinecap="round" />
          <path d="M360 8 L402 8 L402 50" stroke="#F26A21" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
          <defs><linearGradient id="g" x1="0" x2="1"><stop stopColor="#14AEE0" /><stop offset="1" stopColor="#F26A21" /></linearGradient></defs>
        </svg>

        <div className="flex items-center justify-between">
          <Logo height={72} className="shadow-xl shadow-black/20" />
          <span className="rounded-full border border-white/15 bg-white/5 px-4 py-1.5 text-xs font-semibold tracking-wide text-brand-100 backdrop-blur">{BRAND.institute}</span>
        </div>

        <div className="max-w-xl py-10">
          <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-accent/15 px-3 py-1 text-xs font-bold uppercase tracking-widest text-accent-300 ring-1 ring-accent/30">
            <span className="h-1.5 w-1.5 rounded-full bg-accent motion-safe:animate-pulse" /> Learning portal
          </p>
          <h1 className="font-display text-4xl font-bold leading-[1.15] text-white xl:text-5xl">
            Learn the skills.<br />Build the projects.<br />
            <span className="bg-gradient-to-r from-accent-400 via-accent to-tech-400 bg-clip-text text-transparent">Launch your tech career.</span>
          </h1>
          <p className="mt-5 max-w-md text-base text-brand-200">{BRAND.sub}</p>
          <ul className="mt-7 flex flex-wrap gap-2.5">
            {FEATURES.map(({ icon: Icon, label }) => (
              <li key={label} className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm font-medium text-brand-50">
                <Icon size={16} className="text-tech-300" /> {label}
              </li>
            ))}
          </ul>
        </div>

        <div className="max-w-xl space-y-6">
          <QuoteCarousel />
          {programs.length > 0 && (
            <div>
              <p className="mb-2.5 text-xs font-bold uppercase tracking-widest text-brand-300">Our programmes</p>
              <div className="flex flex-wrap gap-2">
                {programs.map((p) => (
                  <span key={p.code} className="rounded-lg bg-white/[0.07] px-2.5 py-1 text-xs font-medium text-brand-100 ring-1 ring-white/10">{p.name}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ---------- Sign-in panel ---------- */}
      <section className="relative flex flex-1 flex-col">
        {/* mobile / tablet header */}
        <div className="relative overflow-hidden bg-gradient-to-br from-brand-950 via-brand-900 to-brand-800 px-6 pb-14 pt-8 lg:hidden">
          <div className="login-grid pointer-events-none absolute inset-0 opacity-50" />
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent/25 blur-3xl" />
          <div className="relative flex flex-col items-center text-center">
            <Logo height={84} className="shadow-xl shadow-black/20" />
            <h1 className="mt-5 font-display text-2xl font-bold text-white">
              Launch your <span className="bg-gradient-to-r from-accent-400 to-tech-400 bg-clip-text text-transparent">tech career</span>
            </h1>
          </div>
        </div>

        <div className="relative -mt-8 flex flex-1 items-start justify-center px-4 pb-10 sm:px-8 lg:mt-0 lg:items-center lg:py-12">
          <div className="w-full max-w-md rounded-3xl bg-white p-6 shadow-xl shadow-brand-900/10 ring-1 ring-slate-100 sm:p-8 lg:p-10 lg:shadow-none lg:ring-0">
            <div className="mb-8">
              <h2 className="font-display text-3xl font-bold text-brand-900">Welcome back</h2>
              <p className="mt-1.5 text-sm text-slate-500">Sign in to your {BRAND.short} {BRAND.product} account.</p>
            </div>

            <form onSubmit={submit} className="space-y-5" noValidate>
              {err && (
                <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-100 bg-red-50 px-3.5 py-3 text-sm text-red-700 motion-safe:animate-quote-in">
                  <AlertCircle size={18} className="mt-px shrink-0" /> <span>{err}</span>
                </div>
              )}

              <div>
                <label htmlFor="username" className="label">Username</label>
                <div className="relative">
                  <User size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input id="username" autoFocus autoComplete="username" autoCapitalize="none" spellCheck={false}
                    className="input-lg pl-11" placeholder="Your username" value={f.username}
                    onChange={(e) => setF({ ...f, username: e.target.value })} />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="label">Password</label>
                <div className="relative">
                  <Lock size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input id="password" type={show ? "text" : "password"} autoComplete="current-password"
                    className="input-lg pl-11 pr-12" placeholder="Your password" value={f.password}
                    onChange={(e) => setF({ ...f, password: e.target.value })} onKeyUp={capsCheck} onKeyDown={capsCheck} />
                  <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}
                    className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-brand-700">
                    {show ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
                {caps && <p className="mt-1.5 text-xs font-medium text-accent-600">Caps Lock is on.</p>}
              </div>

              <button type="submit" disabled={busy}
                className="group relative flex h-12 w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-accent to-accent-600 text-[15px] font-semibold text-white shadow-lg shadow-accent/30 transition hover:shadow-xl hover:shadow-accent/40 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-70">
                {busy ? <><Loader2 size={18} className="animate-spin" /> Signing in...</> : <>Sign in <ArrowRight size={18} className="transition group-hover:translate-x-0.5" /></>}
              </button>
            </form>

            <div className="mt-6 rounded-2xl bg-brand-50 px-4 py-3.5 text-[13px] leading-relaxed text-brand-800">
              <p><span className="font-semibold">Students & trainers:</span> use the username and password given by the academy office.</p>
              <p className="mt-1 text-brand-600">Forgot your password? Ask the office to reset it.</p>
            </div>

            <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-slate-400">
              <ShieldCheck size={14} /> Secure, encrypted sign-in
            </p>
          </div>
        </div>

        <div className="px-4 pb-8 lg:hidden"><div className="mx-auto max-w-md"><QuoteCarousel dark={false} compact /></div></div>

        <footer className="pb-6 text-center text-xs text-slate-400">
          © {BRAND.year} {BRAND.name} · <a href={BRAND.website} target="_blank" rel="noreferrer" className="font-medium text-brand-600 hover:text-accent">foundixacademy.com</a>
        </footer>
      </section>
    </div>
  );
}
