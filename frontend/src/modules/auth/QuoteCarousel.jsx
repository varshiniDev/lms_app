import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Quote } from "lucide-react";
import { QUOTES } from "../../config/quotes";

const INTERVAL = 7000;
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Rotating quotes: auto-advances every 7 s, pauses on hover/focus, keyboard and swipe friendly. */
export default function QuoteCarousel({ dark = true, compact = false }) {
  const [i, setI] = useState(() => Math.floor(Math.random() * QUOTES.length));
  const [paused, setPaused] = useState(false);
  const q = QUOTES[i];
  const go = (d) => setI((x) => (x + d + QUOTES.length) % QUOTES.length);

  useEffect(() => {
    if (paused || reducedMotion()) return undefined;
    const t = setTimeout(() => go(1), INTERVAL);
    return () => clearTimeout(t);
  }, [i, paused]);

  let touchX = null;
  const tone = dark
    ? { card: "border-white/10 bg-white/[0.06] backdrop-blur-md", text: "text-white", muted: "text-brand-200", btn: "text-brand-200 hover:bg-white/10 hover:text-white", dot: "bg-white/25", tag: "bg-accent/15 text-accent-300 ring-1 ring-accent/30", bar: "bg-white/10" }
    : { card: "border-brand-100 bg-brand-50/70", text: "text-brand-900", muted: "text-brand-600", btn: "text-brand-500 hover:bg-brand-100", dot: "bg-brand-200", tag: "bg-accent-50 text-accent-600 ring-1 ring-accent-200", bar: "bg-brand-100" };

  return (
    <figure
      className={`relative overflow-hidden rounded-3xl border ${tone.card} ${compact ? "p-5" : "p-7"}`}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onTouchStart={(e) => { touchX = e.touches[0].clientX; }}
      onTouchEnd={(e) => { if (touchX != null) { const dx = e.changedTouches[0].clientX - touchX; if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1); } }}
      aria-roledescription="carousel" aria-label="Quotes for learners"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-accent to-accent-600 shadow-lg shadow-accent/30">
          <Quote size={20} className="text-white" fill="currentColor" />
        </span>
        <span className={`rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider ${tone.tag}`}>{q.tag}</span>
      </div>

      <div key={i} className="motion-safe:animate-quote-in" aria-live="polite">
        <blockquote className={`mt-5 font-display font-semibold leading-snug ${tone.text} ${compact ? "text-lg" : "text-xl xl:text-2xl"}`}>
          "{q.text}"
        </blockquote>
        <figcaption className="mt-4">
          <p className={`text-sm font-bold ${tone.text}`}>{q.author}</p>
          <p className={`text-xs ${tone.muted}`}>{q.role}</p>
        </figcaption>
      </div>

      <div className="mt-6 flex items-center gap-3">
        <div className="flex flex-1 items-center gap-1.5" role="tablist" aria-label="Choose a quote">
          {QUOTES.map((_, n) => (
            <button key={n} type="button" role="tab" aria-selected={n === i} aria-label={`Quote ${n + 1}`} onClick={() => setI(n)}
              className={`h-1.5 rounded-full transition-all duration-300 ${n === i ? "w-6 bg-accent" : `w-1.5 ${tone.dot} hover:w-3`}`} />
          ))}
        </div>
        <button type="button" onClick={() => go(-1)} className={`rounded-xl p-2 transition ${tone.btn}`} aria-label="Previous quote"><ChevronLeft size={18} /></button>
        <button type="button" onClick={() => go(1)} className={`rounded-xl p-2 transition ${tone.btn}`} aria-label="Next quote"><ChevronRight size={18} /></button>
      </div>
      {!paused && !reducedMotion() && (
        <div className={`absolute inset-x-0 bottom-0 h-0.5 ${tone.bar}`}>
          <div key={i} className="h-full origin-left bg-gradient-to-r from-accent to-tech" style={{ animation: `progress ${INTERVAL}ms linear both` }} />
        </div>
      )}
    </figure>
  );
}
