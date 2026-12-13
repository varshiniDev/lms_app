// Export the current list (all matching rows, up to 5,000) to Excel or PDF.
import { useEffect, useRef, useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import api from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { Spinner } from "./ui";

export default function ExportMenu({ path, params, columns, filename, title }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ui = useToast();
  const ref = useRef(null);
  useEffect(() => {
    const k = (e) => { if (!ref.current?.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", k);
    return () => document.removeEventListener("mousedown", k);
  }, []);

  const run = async (kind) => {
    setOpen(false); setBusy(true);
    try {
      const { page, pageSize, ...rest } = params || {};
      const r = await api.get(path, { params: { ...rest, all: true } });
      const rows = r.data.data;
      const ex = await import("../../services/exporters");
      const cols = columns.filter((c) => !c.noExport).map((c) => ({ key: c.key, label: c.label, export: c.export }));
      if (kind === "xlsx") ex.exportExcel({ filename, title, columns: cols, rows });
      else ex.exportPDF({ filename, title, columns: cols, rows });
      ui.success(`Exported ${rows.length} record${rows.length === 1 ? "" : "s"}${r.data.meta?.truncated ? " (first 5,000)" : ""}.`);
    } catch (e) { ui.error(e); } finally { setBusy(false); }
  };

  return (
    <div className="relative" ref={ref}>
      <button className="btn btn-ghost" onClick={() => setOpen(!open)} disabled={busy} aria-haspopup="menu" aria-expanded={open}>
        {busy ? <Spinner size={16} /> : <Download size={16} />} Export
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-30 mt-2 w-44 overflow-hidden rounded-2xl border border-slate-100 bg-white p-1.5 shadow-xl" style={{ animation: "pop .12s ease-out" }}>
          <button role="menuitem" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-50" onClick={() => run("xlsx")}><FileSpreadsheet size={16} className="text-emerald-600" /> Excel (.xlsx)</button>
          <button role="menuitem" className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-slate-50" onClick={() => run("pdf")}><FileText size={16} className="text-red-500" /> PDF</button>
        </div>
      )}
    </div>
  );
}
