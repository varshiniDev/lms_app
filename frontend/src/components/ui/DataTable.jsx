// Server-driven table: sortable headers, skeleton rows, empty state, and a card layout on phones.
// columns: [{ key, label, render?(row), sortable?, className?, hideOnMobile?, primary?, hide?: "xl" | "2xl" }]
// Fits the screen without sideways scrolling: cards below 1024px, table above; text wraps; low-priority
// columns (hide: "xl") only appear on wide screens.
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, ChevronsUpDown, Filter, Search, X } from "lucide-react";
import { EmptyState, ErrorState, Skeleton } from "./ui";

const HIDE = { xl: "hidden xl:table-cell", "2xl": "hidden 2xl:table-cell" };
const colCls = (c) => `${c.hide ? HIDE[c.hide] : ""} ${c.className || ""}`;
const cell = (c, r) => (c.render ? c.render(r) : r[c.key] ?? <span className="text-slate-300">—</span>);

export function DataTable({ columns, rows, loading, error, onRetry, sort, order, onSort, onRowClick, actions, empty, rowKey = (r) => r.id }) {
  const showSkeleton = loading && !rows?.length;
  if (error && !rows?.length) return <ErrorState message={error} onRetry={onRetry} />;
  if (!showSkeleton && !rows?.length) return empty || <EmptyState title="No records found" text="Try changing the search or filters." />;
  const primary = columns.find((c) => c.primary) || columns[0];

  return (
    <div className={`relative ${loading && rows?.length ? "opacity-60 transition-opacity" : ""}`}>
      {/* desktop / tablet */}
      <div className="hidden lg:block">
        <table className="w-full table-auto border-separate border-spacing-0">
          <thead>
            <tr>
              {columns.map((c) => (
                <th key={c.key} className={`th ${colCls(c)}`} aria-sort={sort === c.key ? (order === "desc" ? "descending" : "ascending") : undefined}>
                  {c.sortable && onSort ? (
                    <button className="inline-flex items-center gap-1 uppercase hover:text-brand-700" onClick={() => onSort(c.key)}>
                      {c.label}{sort === c.key ? (order === "desc" ? <ArrowDown size={13} /> : <ArrowUp size={13} />) : <ChevronsUpDown size={13} className="opacity-40" />}
                    </button>
                  ) : c.label}
                </th>
              ))}
              {actions && <th className="th text-right">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {showSkeleton ? Array.from({ length: 6 }, (_, i) => (
              <tr key={i}>{columns.map((c) => <td key={c.key} className={`td border-b border-slate-100 ${colCls(c)}`}><Skeleton className="h-4 w-3/4" /></td>)}{actions && <td className="td border-b border-slate-100" />}</tr>
            )) : rows.map((r) => (
              <tr key={rowKey(r)} onClick={onRowClick ? () => onRowClick(r) : undefined} className={`group transition-colors hover:bg-brand-50/40 ${onRowClick ? "cursor-pointer" : ""}`}>
                {columns.map((c) => <td key={c.key} className={`td break-words border-b border-slate-100 ${colCls(c)}`}>{cell(c, r)}</td>)}
                {actions && <td className="td border-b border-slate-100 text-right" onClick={(e) => e.stopPropagation()}><div className="flex justify-end gap-1">{actions(r)}</div></td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* phones + tablets: one card per record, sliding in one after another */}
      <ul className="grid gap-3 bg-slate-50/80 p-3 sm:grid-cols-2 sm:p-4 lg:hidden">
        {showSkeleton ? Array.from({ length: 4 }, (_, i) => (
          <li key={i} className="space-y-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><Skeleton className="h-10 w-2/3" /><Skeleton className="h-3 w-full" /><Skeleton className="h-3 w-4/5" /></li>
        )) : rows.map((r, i) => {
          const status = columns.find((c) => c.key === "status" && c !== primary);
          const rest = columns.filter((c) => c !== primary && c !== status && !c.hideOnMobile);
          return (
            <li key={rowKey(r)} style={{ animationDelay: `${Math.min(i, 10) * 45}ms` }}
              className={`mobile-card flex min-w-0 flex-col rounded-2xl bg-white shadow-sm ring-1 ring-slate-100 transition ${onRowClick ? "cursor-pointer active:scale-[0.99] active:shadow-none" : ""}`}
              onClick={onRowClick ? () => onRowClick(r) : undefined}>
              <div className="flex items-start gap-3 px-4 pt-4">
                <div className="min-w-0 flex-1 text-[15px] font-semibold text-slate-900">{cell(primary, r)}</div>
                {status && <div className="shrink-0">{cell(status, r)}</div>}
              </div>
              {rest.length > 0 && (
                <dl className="mx-4 mt-3 grid grid-cols-2 gap-x-3 gap-y-2.5 rounded-xl bg-slate-50 p-3">
                  {rest.map((c) => (
                    <div key={c.key} className="min-w-0">
                      <dt className="text-[10.5px] font-bold uppercase tracking-wide text-slate-400">{c.label}</dt>
                      <dd className="mt-0.5 line-clamp-2 break-words text-[13px] font-medium text-slate-700">{cell(c, r)}</dd>
                    </div>
                  ))}
                </dl>
              )}
              {actions ? (
                <div className="mobile-actions mt-3 flex flex-wrap items-center justify-end gap-1 border-t border-slate-100 px-3 py-2" onClick={(e) => e.stopPropagation()}>{actions(r)}</div>
              ) : <div className="pb-4" />}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Pagination({ meta, page, setPage, pageSize, setPageSize }) {
  if (!meta || meta.total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, meta.total);
  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500 sm:flex-row">
      <p>Showing <b className="text-slate-700">{from}–{to}</b> of <b className="text-slate-700">{meta.total}</b></p>
      <div className="flex items-center gap-2">
        <select aria-label="Rows per page" className="input !h-9 !w-auto !py-0" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
          {[10, 20, 50, 100].map((n) => <option key={n} value={n}>{n} / page</option>)}
        </select>
        <button className="icon-btn !h-9 !w-9 border border-slate-200 bg-white disabled:opacity-40" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft size={16} /></button>
        <span className="min-w-[4.5rem] text-center">Page {page} / {meta.totalPages}</span>
        <button className="icon-btn !h-9 !w-9 border border-slate-200 bg-white disabled:opacity-40" disabled={page >= meta.totalPages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight size={16} /></button>
      </div>
    </div>
  );
}

/** Search box + filter selects + clear button. filters: [{ key, label, options }] */
export function ListToolbar({ list, filters = [], placeholder = "Search...", children }) {
  return (
    <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
      <div className="relative flex-1 lg:max-w-sm">
        <Search size={17} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input type="search" className="input !pl-10" placeholder={placeholder} value={list.search} onChange={(e) => list.setSearch(e.target.value)} aria-label="Search" />
      </div>
      {filters.length > 0 && (
        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:overflow-visible lg:px-0">
          <Filter size={15} className="hidden shrink-0 text-slate-400 lg:block" />
          {filters.map((f) => (
            <select key={f.key} aria-label={f.label} className="input !h-10 !w-auto min-w-[8.5rem] shrink-0" value={list.filters[f.key] ?? ""} onChange={(e) => list.setFilter(f.key, e.target.value)}>
              <option value="">{f.label}: All</option>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ))}
        </div>
      )}
      {(list.activeFilters > 0 || children) && (
        <div className="flex items-center gap-2 lg:ml-auto">
          {list.activeFilters > 0 && <button className="btn btn-ghost !h-10 text-slate-500" onClick={list.clear}><X size={15} /> Clear</button>}
          {children && <div className="ml-auto flex flex-wrap gap-2">{children}</div>}
        </div>
      )}
    </div>
  );
}
