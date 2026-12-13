// Small data hooks over the API (no global cache: every screen shows what the server returns now).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import api, { errMsg } from "../services/api";

const clean = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== ""));

/** GET path?params -> { data, meta, loading, error, reload }. Pass path = null to skip. */
export function useFetch(path, params) {
  const key = JSON.stringify(clean(params));
  const [state, setState] = useState({ data: undefined, meta: undefined, loading: !!path, error: null });
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!path) { setState({ data: undefined, meta: undefined, loading: false, error: null }); return undefined; }
    const ctrl = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));
    api.get(path, { params: JSON.parse(key), signal: ctrl.signal })
      .then((r) => setState({ data: r.data.data, meta: r.data.meta, loading: false, error: null }))
      .catch((e) => { if (!ctrl.signal.aborted) setState((s) => ({ ...s, loading: false, error: errMsg(e) })); });
    return () => ctrl.abort();
  }, [path, key, tick]);

  return { ...state, reload, setData: (d) => setState((s) => ({ ...s, data: typeof d === "function" ? d(s.data) : d })) };
}

/** Server-side list: paging, debounced search, sorting and filters. */
// persist: filter keys controlled by the screen itself (e.g. a date-range tab) - not counted or reset by "Clear".
export function useList(path, { filters: initialFilters = {}, pageSize = 20, sort, order, persist = [] } = {}) {
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(pageSize);
  const [search, setSearch] = useState("");
  const [debounced, setDebounced] = useState("");
  const [sorting, setSorting] = useState({ sort, order });
  const [filters, setFilters] = useState(initialFilters);
  const first = useRef(true);

  useEffect(() => {
    if (first.current) { first.current = false; return undefined; }
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const params = useMemo(() => ({ page, pageSize: size, search: debounced, ...sorting, ...filters }), [page, size, debounced, sorting, filters]);
  const res = useFetch(path, params);
  const activeFilters = Object.entries(filters).filter(([k, v]) => !persist.includes(k) && v !== "" && v != null && initialFilters[k] !== v).length;

  return {
    ...res,
    rows: res.data || [],
    params,
    page, setPage, pageSize: size, setPageSize: (n) => { setSize(n); setPage(1); },
    search, setSearch,
    sort: sorting.sort, order: sorting.order,
    toggleSort: (key) => setSorting((s) => (s.sort !== key ? { sort: key, order: "asc" } : s.order === "asc" ? { sort: key, order: "desc" } : { sort: undefined, order: undefined })),
    filters, setFilter: (k, v) => { setFilters((f) => ({ ...f, [k]: v })); setPage(1); },
    patchFilters: (o) => { setFilters((f) => ({ ...f, ...o })); setPage(1); },
    setSort: (s, o) => setSorting({ sort: s, order: o }),
    activeFilters: activeFilters + (debounced ? 1 : 0),
    clear: () => { setFilters((f) => ({ ...initialFilters, ...Object.fromEntries(persist.map((k) => [k, f[k]])) })); setSearch(""); setDebounced(""); setPage(1); },
  };
}

/** Dropdown lists (/lookups?include=students,courses,...). Returns {} until loaded. */
export function useLookups(include) {
  const r = useFetch(include ? "/lookups" : null, { include });
  return { ...(r.data || {}), loading: r.loading, reloadLookups: r.reload };
}

/** Wrap an async action with busy state + error capture for buttons. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn) => { setBusy(true); try { return await fn(); } finally { setBusy(false); } }, []);
  return [busy, run];
}
