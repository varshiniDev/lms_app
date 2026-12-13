// Config-driven list screen: search, filters, sort, paging, export, add/edit drawer, view details, delete confirm.
// Used by every simple CRUD module so they all behave the same way.
import { useState } from "react";
import { Eye, Pencil, Plus, Trash2 } from "lucide-react";
import api, { errMsg, fieldErrors, unwrap } from "../../services/api";
import { useList } from "../../hooks/useApi";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { can } from "../../lib/access";
import { DataTable, ListToolbar, Pagination } from "./DataTable";
import { Drawer } from "./Modal";
import { FormFields, useForm } from "./Form";
import { Card, DetailList, EmptyState, PageHeader, Spinner } from "./ui";
import ExportMenu from "./ExportMenu";

/** Convert API values to form values: ids/numbers -> strings, null -> "". */
export const toFormValues = (fields, row = {}, defaults = {}) => Object.fromEntries(fields.map((f) => {
  const v = row[f.name] ?? defaults[f.name];
  if (f.type === "checkbox") return [f.name, !!v];
  if (f.type === "days") return [f.name, Array.isArray(v) ? v : []];
  return [f.name, v == null ? "" : String(v)];
}));

/** Form values -> API payload: "" -> null (optional) / dropped on create; numbers stay strings (server coerces). */
export const toPayload = (fields, values, mode) => {
  const out = {};
  for (const f of fields) {
    if (f.readOnlyOnEdit && mode === "edit") continue;
    if (f.show && !f.show(values, mode)) continue;
    let v = values[f.name];
    if (f.type === "password" && !v) continue;
    if (v === "" ) { if (mode === "create") continue; v = null; }
    out[f.name] = v;
  }
  return out;
};

export default function ResourcePage({
  title, subtitle, icon, path, screen, columns, filters = [], fields = [], defaults = {}, searchPlaceholder,
  sort, order, initialFilters, detail, rowActions, headerActions, emptyIcon, emptyText, exportName, transformPayload,
  onRowClick, canCreate = true, addLabel, labelOf = (r) => r.name || r.title || `#${r.id}`, children, afterSave,
}) {
  const { user } = useAuth();
  const ui = useToast();
  const list = useList(path, { sort, order, filters: initialFilters || {} });
  const [editing, setEditing] = useState(null); // { mode: "create"|"edit", row }
  const [viewing, setViewing] = useState(null);
  const [saving, setSaving] = useState(false);
  const form = useForm({});
  const may = (a) => can(user, screen, a);

  const openForm = (mode, row) => { form.reset(toFormValues(fields, row || {}, mode === "create" ? defaults : {})); setEditing({ mode, row }); };
  const save = async (e) => {
    e?.preventDefault();
    setSaving(true);
    try {
      let body = toPayload(fields, form.values, editing.mode);
      if (transformPayload) body = transformPayload(body, editing.mode, form.values);
      const saved = unwrap(editing.mode === "create" ? await api.post(path, body) : await api.patch(`${path}/${editing.row.id}`, body));
      ui.success(editing.mode === "create" ? `${labelOf(saved)} added.` : "Changes saved.");
      setEditing(null);
      list.reload();
      afterSave?.(saved, editing.mode, form.values);
    } catch (x) {
      form.setErrors(fieldErrors(x));
      ui.error(errMsg(x));
    } finally { setSaving(false); }
  };
  const remove = async (row) => {
    const ok = await ui.confirm({ title: `Delete ${labelOf(row)}?`, text: "This cannot be undone.", confirmText: "Delete", danger: true });
    if (!ok) return;
    try { await api.delete(`${path}/${row.id}`); ui.success("Deleted."); setViewing(null); list.reload(); } catch (x) { ui.error(x); }
  };

  const helpers = { reload: list.reload, edit: (r) => openForm("edit", r), view: setViewing, remove, ui, may };
  const actions = (r) => (
    <>
      {rowActions?.(r, helpers)}
      {detail && <button className="icon-btn text-slate-500" title="View details" aria-label="View details" onClick={() => setViewing(r)}><Eye size={16} /></button>}
      {may("edit") && fields.length > 0 && <button className="icon-btn text-brand-600" title="Edit" aria-label="Edit" onClick={() => openForm("edit", r)}><Pencil size={16} /></button>}
      {may("delete") && <button className="icon-btn text-red-500 hover:!bg-red-50" title="Delete" aria-label="Delete" onClick={() => remove(r)}><Trash2 size={16} /></button>}
    </>
  );

  return (
    <div className="page">
      <PageHeader title={title} subtitle={subtitle} icon={icon} actions={<>
        {headerActions?.(helpers)}
        {may("add") && canCreate && fields.length > 0 && <button className="btn btn-accent hidden lg:inline-flex" onClick={() => openForm("create")}><Plus size={17} /> {addLabel || `Add ${title.replace(/s$/, "").toLowerCase()}`}</button>}
      </>} />
      {children?.(helpers)}
      <Card className="overflow-hidden">
        <ListToolbar list={list} filters={filters} placeholder={searchPlaceholder}>
          {exportName && <ExportMenu path={path} params={list.params} columns={columns} filename={exportName} title={title} />}
        </ListToolbar>
        <DataTable columns={columns} rows={list.rows} loading={list.loading} error={list.error} onRetry={list.reload}
          sort={list.sort} order={list.order} onSort={list.toggleSort} actions={actions}
          onRowClick={onRowClick || (detail ? setViewing : undefined)}
          empty={<EmptyState icon={emptyIcon} title={list.activeFilters ? "No matching records" : `No ${title.toLowerCase()} yet`}
            text={list.activeFilters ? "Try a different search or clear the filters." : emptyText}
            action={!list.activeFilters && may("add") && canCreate && fields.length > 0 ? <button className="btn btn-accent" onClick={() => openForm("create")}><Plus size={16} /> {addLabel || "Add the first one"}</button> : null} />} />
        <Pagination meta={list.meta} page={list.page} setPage={list.setPage} pageSize={list.pageSize} setPageSize={list.setPageSize} />
      </Card>

      {/* phones & tablets: floating add button above the tab bar */}
      {may("add") && canCreate && fields.length > 0 && !editing && (
        <button className="fab lg:hidden" onClick={() => openForm("create")} aria-label={addLabel || `Add ${title.replace(/s$/, "").toLowerCase()}`}><Plus size={26} /></button>
      )}

      <Drawer open={!!editing} onClose={() => !saving && setEditing(null)} title={editing?.mode === "create" ? (addLabel || `Add ${title.replace(/s$/, "").toLowerCase()}`) : `Edit ${editing ? labelOf(editing.row) : ""}`}
        footer={<><button className="btn btn-ghost" onClick={() => setEditing(null)} disabled={saving}>Cancel</button>
          <button className="btn btn-primary min-w-28" onClick={save} disabled={saving}>{saving ? <Spinner size={16} /> : null} {editing?.mode === "create" ? "Create" : "Save changes"}</button></>}>
        {editing && <form onSubmit={save} noValidate><FormFields fields={fields} form={form} mode={editing.mode} /><button type="submit" hidden /></form>}
      </Drawer>

      {detail && (
        <Drawer open={!!viewing} onClose={() => setViewing(null)} title={viewing ? labelOf(viewing) : ""} wide={detail.wide}
          footer={viewing && <>
            {may("delete") && <button className="btn btn-ghost !text-red-600" onClick={() => remove(viewing)}><Trash2 size={16} /> Delete</button>}
            {may("edit") && fields.length > 0 && <button className="btn btn-primary" onClick={() => { const r = viewing; setViewing(null); openForm("edit", r); }}><Pencil size={16} /> Edit</button>}
          </>}>
          {viewing && (detail.render ? detail.render(viewing, helpers) : <DetailList items={detail.items(viewing)} />)}
        </Drawer>
      )}
    </div>
  );
}
