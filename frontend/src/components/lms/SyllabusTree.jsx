import { useState } from "react";
import { ChevronRight, ChevronDown, CheckCircle2, Circle, Pencil, Trash2, Plus, ArrowUp, ArrowDown, RotateCcw } from "lucide-react";
import { leaves, nodeProgress } from "../../lib/syllabus";
import { fmtDate } from "../../lib/format";

/**
 * Collapsible syllabus tree (modules -> topics -> sub-topics).
 *  mode "view"     : shows closed topics with the date they were covered
 *  mode "closure"  : checkboxes - tick what was covered today (selected: Set of ids). Topics closed on other days are locked.
 *  mode "edit"     : edit / delete / add child / move up-down per node
 * closures: Map(topicId -> closure)   next: id of the "up next" topic
 */
function Row({ n, siblings, idx, c }) {
  const { open, toggleOpen, mode, closures, selected, doneIds, today, next, onToggle, onToggleMany, onEdit, onDelete, onAdd, onMove, onReopen } = c;
  const hasKids = n.children.length > 0; const isOpen = open.has(n.id); const pr = nodeProgress(n, doneIds);
  const cl = closures.get(n.id); const lockedOther = mode === "closure" && cl && cl.date !== today; const checked = selected.has(n.id) || (!!cl && mode !== "edit");
  return (
    <div>
      <div className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 ${n.depth === 0 ? "bg-slate-50 font-semibold" : ""} ${next === n.id ? "ring-1 ring-brand/40 bg-brand-soft/40" : ""}`} style={{ marginLeft: n.depth * 18 }}>
        {hasKids ? <button type="button" className="icon-btn !h-6 !w-6" onClick={() => toggleOpen(n.id)}>{isOpen ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button> : <span className="w-6" />}
        {!hasKids && mode === "closure" && <input type="checkbox" className="h-4 w-4 accent-[#FF5A44]" checked={checked} disabled={lockedOther} onChange={() => onToggle(n.id)} />}
        {!hasKids && mode === "view" && (cl ? <CheckCircle2 size={16} className="text-emerald-600" /> : <Circle size={16} className="text-slate-300" />)}
        <span className="w-12 shrink-0 text-xs font-bold text-slate-400">{n.num}</span>
        <span className={`min-w-0 flex-1 truncate text-sm ${!hasKids && cl ? "text-slate-500" : "text-slate-800"}`} title={n.title}>{n.title}</span>
        {next === n.id && <span className="rounded-full bg-brand px-2 py-0.5 text-[10px] font-bold uppercase text-white">Up next</span>}
        {hasKids && <span className="shrink-0 text-xs text-slate-500">{mode === "edit" ? `${leaves(n).length} topics` : `${pr.done}/${pr.total}`}</span>}
        {hasKids && mode !== "edit" && <span className="hidden w-20 shrink-0 sm:block"><span className="block h-1.5 rounded-full bg-slate-200"><span className="block h-1.5 rounded-full bg-emerald-500" style={{ width: `${pr.pct}%` }} /></span></span>}
        {!hasKids && cl && mode !== "edit" && <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">{fmtDate(cl.date)}</span>}
        {mode === "closure" && hasKids && <button type="button" className="shrink-0 text-xs font-semibold text-brand hover:underline" onClick={() => onToggleMany(leaves(n).filter((l) => !closures.get(l.id) || closures.get(l.id).date === today).map((l) => l.id), pr.done < pr.total)}>{pr.done < pr.total ? "Select all" : "Clear"}</button>}
        {mode === "view" && !hasKids && cl && onReopen && <button type="button" title="Re-open topic" className="icon-btn !h-6 !w-6 text-amber-600" onClick={() => onReopen(cl)}><RotateCcw size={13} /></button>}
        {mode === "edit" && (
          <span className="flex shrink-0 items-center opacity-70 group-hover:opacity-100">
            <button type="button" title="Add sub-topic" className="icon-btn !h-7 !w-7 text-emerald-600" onClick={() => onAdd(n)}><Plus size={14} /></button>
            <button type="button" title="Move up" disabled={idx === 0} className="icon-btn !h-7 !w-7 disabled:opacity-30" onClick={() => onMove(siblings, idx, -1)}><ArrowUp size={14} /></button>
            <button type="button" title="Move down" disabled={idx === siblings.length - 1} className="icon-btn !h-7 !w-7 disabled:opacity-30" onClick={() => onMove(siblings, idx, 1)}><ArrowDown size={14} /></button>
            <button type="button" title="Edit" className="icon-btn !h-7 !w-7 text-amber-600" onClick={() => onEdit(n)}><Pencil size={14} /></button>
            <button type="button" title="Delete" className="icon-btn !h-7 !w-7 text-red-600" onClick={() => onDelete(n)}><Trash2 size={14} /></button>
          </span>
        )}
      </div>
      {hasKids && isOpen && <div>{n.children.map((ch, i) => <Row key={ch.id} n={ch} siblings={n.children} idx={i} c={c} />)}</div>}
    </div>
  );
}

export default function SyllabusTree({ roots, mode = "view", closures = new Map(), selected = new Set(), onToggle, onToggleMany, today, next, onEdit, onDelete, onAdd, onMove, onReopen, defaultOpen = false }) {
  const [open, setOpen] = useState(() => new Set(defaultOpen ? roots.map((r) => r.id) : []));
  const toggleOpen = (id) => setOpen((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const closedIds = new Set([...closures.keys()]); const doneIds = new Set([...closedIds, ...selected]);
  const ctx = { open, toggleOpen, mode, closures, selected, doneIds, today, next, onToggle, onToggleMany, onEdit, onDelete, onAdd, onMove, onReopen };
  const expandAll = () => setOpen(new Set(roots.flatMap(function all(n) { return [n.id, ...n.children.flatMap(all)]; })));

  return (
    <div>
      <div className="mb-2 flex gap-3 text-xs font-semibold text-brand"><button type="button" className="hover:underline" onClick={expandAll}>Expand all</button><button type="button" className="hover:underline" onClick={() => setOpen(new Set())}>Collapse all</button></div>
      <div className="space-y-1">{roots.map((r, i) => <Row key={r.id} n={r} siblings={roots} idx={i} c={ctx} />)}</div>
      {!roots.length && <p className="py-8 text-center text-sm text-slate-400">No syllabus yet.</p>}
    </div>
  );
}
