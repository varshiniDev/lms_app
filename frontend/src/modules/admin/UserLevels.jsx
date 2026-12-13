// User levels: what each kind of login may see and do on every screen.
import { useState } from "react";
import { KeyRound, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import api, { errMsg, fieldErrors } from "../../services/api";
import { useFetch } from "../../hooks/useApi";
import { useToast } from "../../context/ToastContext";
import { NAV } from "../../config/navigation";
import { Badge, Card, PageHeader, Skeleton, Spinner } from "../../components/ui/ui";
import { Drawer } from "../../components/ui/Modal";
import { Field, Input } from "../../components/ui/Form";

const ACTIONS = ["view", "add", "edit", "delete"];
const SCREENS = NAV.flatMap((g) => g.items).filter((i) => !["users", "levels", "settings"].includes(i.key));

export default function UserLevels() {
  const ui = useToast();
  const list = useFetch("/roles", { pageSize: 100 });
  const [edit, setEdit] = useState(null);
  const remove = async (r) => {
    if (!(await ui.confirm({ title: `Delete level "${r.name}"?`, text: "Logins must be moved to another level first.", confirmText: "Delete", danger: true }))) return;
    try { await api.delete(`/roles/${r.id}`); ui.success("Deleted."); list.reload(); } catch (x) { ui.error(x); }
  };
  return (
    <div className="page space-y-5">
      <PageHeader title="User levels" subtitle="Built-in levels are fixed. Create your own for office staff (e.g. Front desk, Accounts)." icon={KeyRound}
        actions={<button className="btn btn-accent" onClick={() => setEdit({ name: "", description: "", permissions: {} })}><Plus size={17} /> New level</button>} />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.loading && !list.data ? <><Skeleton className="h-40" /><Skeleton className="h-40" /><Skeleton className="h-40" /></> : (list.data || []).map((r) => (
          <Card key={r.id} className="flex flex-col p-5">
            <div className="flex items-start justify-between gap-3">
              <div><p className="font-display text-lg font-bold text-brand-900">{r.name}</p><p className="text-sm text-slate-500">{r.description || "—"}</p></div>
              {r.isSystem ? <Badge tone="violet"><Lock size={12} /> Built-in</Badge> : <Badge tone="orange">Custom</Badge>}
            </div>
            <p className="mt-3 text-xs text-slate-500">{r.kind === "admin" ? "Full access to everything" : `${Object.keys(r.permissions || {}).length} screens`} · {r.userCount} login{r.userCount === 1 ? "" : "s"}</p>
            <div className="mt-auto flex gap-2 pt-4">
              <button className="btn btn-ghost !h-9" onClick={() => setEdit(r)}>{r.isSystem ? "View" : <><Pencil size={15} /> Edit</>}</button>
              {!r.isSystem && <button className="btn btn-ghost !h-9 !text-red-600" onClick={() => remove(r)}><Trash2 size={15} /></button>}
            </div>
          </Card>
        ))}
      </div>
      {edit && <LevelDrawer level={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); list.reload(); }} />}
    </div>
  );
}

function LevelDrawer({ level, onClose, onSaved }) {
  const ui = useToast();
  const locked = !!level.isSystem;
  const [v, setV] = useState({ name: level.name, description: level.description || "", permissions: { ...(level.permissions || {}) } });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const has = (s, a) => level.kind === "admin" || (v.permissions[s] || []).includes(a);
  const toggle = (s, a) => setV((x) => {
    let acts = new Set(x.permissions[s] || []);
    if (acts.has(a)) { acts.delete(a); if (a === "view") acts = new Set(); } else { acts.add(a); acts.add("view"); }
    return { ...x, permissions: { ...x.permissions, [s]: [...acts] } };
  });
  const save = async () => {
    setBusy(true);
    try {
      if (level.id) await api.patch(`/roles/${level.id}`, v); else await api.post("/roles", v);
      ui.success("User level saved."); onSaved();
    } catch (x) { setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Drawer open onClose={onClose} wide title={level.id ? level.name : "New user level"} subtitle={locked ? "Built-in levels cannot be changed." : "Tick what this level may do on each screen."}
      footer={!locked && <><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-primary" onClick={save} disabled={busy}>{busy && <Spinner size={16} />} Save</button></>}>
      <div className="space-y-5">
        {!locked && <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name" required error={errors.name} htmlFor="lv-n"><Input id="lv-n" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} error={errors.name} /></Field>
          <Field label="Description" htmlFor="lv-d"><Input id="lv-d" value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} /></Field>
        </div>}
        <div className="overflow-x-auto rounded-2xl border border-slate-100">
          <table className="w-full text-sm">
            <thead><tr><th className="th">Screen</th>{ACTIONS.map((a) => <th key={a} className="th text-center capitalize">{a}</th>)}</tr></thead>
            <tbody>
              {SCREENS.map((s) => (
                <tr key={s.key} className="hover:bg-slate-50">
                  <td className="td border-b border-slate-100"><span className="inline-flex items-center gap-2"><s.icon size={15} className="text-slate-400" /> {s.label}</span></td>
                  {ACTIONS.map((a) => (
                    <td key={a} className="td border-b border-slate-100 text-center">
                      <input type="checkbox" className="h-4 w-4 accent-brand-700" aria-label={`${s.label} ${a}`} disabled={locked} checked={has(s.key, a)} onChange={() => toggle(s.key, a)} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </Drawer>
  );
}
