// Reports: pick a report, set filters, view the rows, export to Excel or PDF.
import { useEffect, useState } from "react";
import { FileBarChart, FileSpreadsheet, FileText, Play } from "lucide-react";
import api, { unwrap } from "../../services/api";
import { useFetch, useLookups } from "../../hooks/useApi";
import { useToast } from "../../context/ToastContext";
import { addDaysISO, fmtDate, money, todayISO } from "../../lib/format";
import { PAY_MODES, toOptions } from "../../config/options";
import { Badge, Card, EmptyState, PageHeader, Spinner } from "../../components/ui/ui";
import { DataTable } from "../../components/ui/DataTable";
import { Field, Input, Select } from "../../components/ui/Form";

const fmt = (type, v) => (v == null || v === "" ? "—" : type === "money" ? money(v) : type === "date" ? fmtDate(v) : type === "percent" ? `${v}%` : v);

export default function Reports() {
  const ui = useToast();
  const list = useFetch("/reports");
  const { batches = [], courses = [] } = useLookups("batches,courses");
  const [id, setId] = useState("");
  const [p, setP] = useState({ from: addDaysISO(todayISO(), -30), to: todayISO(), batchId: "", courseId: "", mode: "", overdueOnly: "" });
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const reports = list.data || [];
  const def = reports.find((r) => r.id === id);
  useEffect(() => { if (!id && reports.length) setId(reports[0].id); }, [reports, id]);

  const run = async () => {
    setBusy(true);
    try {
      const params = Object.fromEntries(def.filters.map((f) => [f, p[f]]).filter(([, v]) => v));
      setResult(unwrap(await api.get(`/reports/${id}`, { params })));
    } catch (x) { ui.error(x); } finally { setBusy(false); }
  };
  const exportAs = async (kind) => {
    const ex = await import("../../services/exporters");
    const cols = result.columns.map((c) => ({ key: c.key, label: c.label, export: (r) => (c.type === "money" || c.type === "number" || c.type === "percent" ? r[c.key] ?? "" : fmt(c.type, r[c.key])) }));
    const name = `${id}-${todayISO()}`;
    if (kind === "xlsx") ex.exportExcel({ filename: name, title: result.title, columns: cols, rows: result.rows });
    else ex.exportPDF({ filename: name, title: result.title, columns: cols, rows: result.rows, subtitle: `${result.rows.length} rows` });
  };

  const F = (name) => {
    if (name === "from" || name === "to") return <Field key={name} label={name === "from" ? "From" : "To"} htmlFor={`rp-${name}`}><Input id={`rp-${name}`} type="date" value={p[name]} onChange={(e) => setP({ ...p, [name]: e.target.value })} /></Field>;
    if (name === "batchId") return <Field key={name} label="Batch" htmlFor="rp-b"><Select id="rp-b" value={p.batchId} onChange={(e) => setP({ ...p, batchId: e.target.value })} options={toOptions(batches)} placeholder="All batches" /></Field>;
    if (name === "courseId") return <Field key={name} label="Course" htmlFor="rp-c"><Select id="rp-c" value={p.courseId} onChange={(e) => setP({ ...p, courseId: e.target.value })} options={toOptions(courses)} placeholder="All courses" /></Field>;
    if (name === "mode") return <Field key={name} label="Payment mode" htmlFor="rp-m"><Select id="rp-m" value={p.mode} onChange={(e) => setP({ ...p, mode: e.target.value })} options={PAY_MODES} placeholder="All modes" /></Field>;
    if (name === "overdueOnly") return <Field key={name} label="Show" htmlFor="rp-o"><Select id="rp-o" value={p.overdueOnly} onChange={(e) => setP({ ...p, overdueOnly: e.target.value })} options={[{ value: "true", label: "Overdue only" }]} placeholder="All unpaid" /></Field>;
    return null;
  };

  return (
    <div className="page space-y-5">
      <PageHeader title="Reports" subtitle="Live reports from the database. Export to Excel or PDF." icon={FileBarChart} />
      <div className="grid gap-5 lg:grid-cols-[260px,1fr]">
        <Card className="h-fit p-2">
          {list.loading ? <div className="p-3"><Spinner /></div> : reports.map((r) => (
            <button key={r.id} onClick={() => { setId(r.id); setResult(null); }} className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${id === r.id ? "bg-brand-800 text-white" : "text-slate-700 hover:bg-slate-50"}`}>
              <FileBarChart size={16} /> {r.title}
            </button>
          ))}
        </Card>
        <div className="min-w-0 space-y-5">
          {def && (
            <Card className="p-5">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">{def.filters.map(F)}</div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button className="btn btn-primary" onClick={run} disabled={busy}>{busy ? <Spinner size={16} /> : <Play size={16} />} Run report</button>
                {result?.rows.length > 0 && <>
                  <button className="btn btn-ghost" onClick={() => exportAs("xlsx")}><FileSpreadsheet size={16} className="text-emerald-600" /> Excel</button>
                  <button className="btn btn-ghost" onClick={() => exportAs("pdf")}><FileText size={16} className="text-red-500" /> PDF</button>
                </>}
              </div>
            </Card>
          )}
          {result && (
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-3">
                <h3 className="font-semibold text-slate-900">{result.title}</h3><Badge tone="blue">{result.rows.length} rows</Badge>
                {result.summary?.total != null && <Badge tone="green">Total {money(result.summary.total)}</Badge>}
                {result.truncated && <Badge tone="amber">First 5,000 rows</Badge>}
              </div>
              <DataTable rowKey={(r) => r._i} columns={result.columns.map((c) => ({ key: c.key, label: c.label, render: (r) => fmt(c.type, r[c.key]) }))} rows={result.rows}
                empty={<EmptyState compact title="No rows for these filters" />} />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
