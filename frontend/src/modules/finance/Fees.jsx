// Fees: one fee record per student per course; payments against it with receipt numbers and PDF receipts.
import { useState } from "react";
import { IndianRupee, Plus, Printer, Receipt, Trash2, Wallet } from "lucide-react";
import api, { errMsg, fieldErrors, unwrap } from "../../services/api";
import { receiptPDF } from "../../services/documents";
import { useFetch, useLookups } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { can } from "../../lib/access";
import { fmtDate, money, todayISO } from "../../lib/format";
import { FEE_STATUS, PAY_MODES, toOptions } from "../../config/options";
import ResourcePage from "../../components/ui/ResourcePage";
import { Modal } from "../../components/ui/Modal";
import { Field, Input, Select, Textarea } from "../../components/ui/Form";
import { DetailList, EmptyState, Progress, Spinner, StatusBadge } from "../../components/ui/ui";

export default function Fees() {
  const { user } = useAuth();
  const student = user.kind === "student";
  const { students = [], courses = [], batches = [] } = useLookups(student ? null : "students,courses,batches");
  const [paying, setPaying] = useState(null);
  const [version, setVersion] = useState(0);

  const fields = [
    { name: "studentId", label: "Student", type: "select", required: true, options: toOptions(students, (s) => `${s.name} (${s.studentCode})`), full: true },
    { name: "courseId", label: "Course", type: "select", required: true, options: toOptions(courses) },
    { name: "batchId", label: "Batch", type: "select", options: (v) => toOptions(batches.filter((b) => !v.courseId || String(b.courseId) === v.courseId)), placeholder: "Not linked" },
    { name: "totalAmount", label: "Total fee (₹)", type: "number", required: true, min: 0, step: "0.01", hint: "Course fee after any discount" },
    { name: "dueDate", label: "Due date", type: "date" },
    { name: "remarks", label: "Remarks", type: "textarea", rows: 2 },
  ];
  const columns = [
    { key: "studentName", label: "Student", sortable: true, primary: true, render: (r) => <div><p className="font-semibold text-slate-800">{r.studentName}</p><p className="text-xs text-slate-500">{r.studentCode} · {r.courseName}</p></div>, export: (r) => r.studentName },
    { key: "totalAmount", label: "Total", sortable: true, render: (r) => money(r.totalAmount), export: (r) => r.totalAmount },
    { key: "paidAmount", label: "Paid", render: (r) => <div className="w-28"><p className="text-sm">{money(r.paidAmount)}</p><Progress value={r.totalAmount ? Math.round((100 * r.paidAmount) / r.totalAmount) : 100} tone="green" /></div>, export: (r) => r.paidAmount },
    { key: "balance", label: "Balance", sortable: true, render: (r) => <b className={r.balance > 0 ? "text-accent-700" : "text-emerald-600"}>{money(r.balance)}</b>, export: (r) => r.balance },
    { key: "dueDate", label: "Due", sortable: true, render: (r) => <span className={r.status !== "Paid" && r.dueDate && r.dueDate < todayISO() ? "font-semibold text-red-600" : ""}>{fmtDate(r.dueDate)}</span>, export: (r) => r.dueDate },
    { key: "status", label: "Status", sortable: true, render: (r) => <StatusBadge value={r.status} /> },
  ];

  return (
    <>
      <ResourcePage key={version} title={student ? "My fees" : "Fees & payments"} subtitle={student ? "Your fee details and payment receipts." : "Fee records, payments and receipts."} icon={Wallet}
        path="/fees" screen="fees" columns={columns} fields={fields} exportName={student ? undefined : "fees"} addLabel="Add fee record" labelOf={(r) => `${r.studentName} - ${r.courseName}`}
        searchPlaceholder="Search student, ID, phone, course..." transformPayload={(b) => b}
        filters={student ? [] : [{ key: "status", label: "Status", options: FEE_STATUS }, { key: "overdue", label: "Overdue", options: [{ value: "true", label: "Overdue only" }] }, { key: "courseId", label: "Course", options: toOptions(courses) }]}
        emptyText="Add a fee record for a student's course, then record payments against it."
        rowActions={(r) => !student && can(user, "fees", "add") && r.balance > 0 && <button className="btn btn-accent !h-8 !px-2.5 !text-xs" onClick={() => setPaying(r)}><IndianRupee size={14} /> Pay</button>}
        detail={{ wide: true, render: (r) => <FeeDetail fee={r} onPay={() => setPaying(r)} onChanged={() => setVersion((v) => v + 1)} /> }}
      />
      {paying && <PaymentModal fee={paying} onClose={() => setPaying(null)} onSaved={() => { setPaying(null); setVersion((v) => v + 1); }} />}
    </>
  );
}

function FeeDetail({ fee, onPay, onChanged }) {
  const { user } = useAuth();
  const ui = useToast();
  const pays = useFetch("/payments", { feeId: fee.id, pageSize: 100 });
  const [printing, setPrinting] = useState(null);
  const print = async (p) => {
    setPrinting(p.id);
    try { await receiptPDF(unwrap(await api.get(`/payments/${p.id}/receipt`))); } catch (x) { ui.error(x); } finally { setPrinting(null); }
  };
  const del = async (p) => {
    if (!(await ui.confirm({ title: `Delete payment ${p.receiptNo}?`, text: "The fee balance is recalculated. Use this only for a payment entered by mistake.", confirmText: "Delete payment", danger: true }))) return;
    try { await api.delete(`/payments/${p.id}`); ui.success("Payment deleted."); pays.reload(); onChanged(); } catch (x) { ui.error(x); }
  };
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-3 gap-3 text-center">
        {[["Total", fee.totalAmount, "text-slate-900"], ["Paid", fee.paidAmount, "text-emerald-600"], ["Balance", fee.balance, fee.balance > 0 ? "text-accent-700" : "text-emerald-600"]].map(([k, v, c]) => (
          <div key={k} className="rounded-2xl bg-slate-50 p-3"><p className="text-xs font-semibold uppercase text-slate-400">{k}</p><p className={`font-display text-lg font-bold ${c}`}>{money(v)}</p></div>
        ))}
      </div>
      <DetailList items={[["Student", `${fee.studentName} (${fee.studentCode})`], ["Course", fee.courseName], ["Batch", fee.batchName], ["Due date", fmtDate(fee.dueDate)], ["Status", fee.status], ["Remarks", fee.remarks]]} />
      <div>
        <div className="mb-2 flex items-center justify-between"><h4 className="font-semibold text-slate-900">Payments</h4>{user.kind !== "student" && can(user, "fees", "add") && fee.balance > 0 && <button className="btn btn-accent !h-9" onClick={onPay}><Plus size={16} /> Record payment</button>}</div>
        {pays.loading && !pays.data ? <Spinner /> : pays.data?.length ? (
          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100">
            {pays.data.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Receipt size={18} className="text-brand-500" />
                <div className="min-w-0 flex-1"><p className="font-medium text-slate-800">{money(p.amount)} <span className="text-xs font-normal text-slate-500">· {p.mode}{p.referenceNo ? ` · ${p.referenceNo}` : ""}</span></p><p className="text-xs text-slate-500">{p.receiptNo} · {fmtDate(p.paidOn)}{p.receivedByName ? ` · by ${p.receivedByName}` : ""}</p></div>
                <button className="btn btn-ghost !h-8 !px-2.5 !text-xs" onClick={() => print(p)} disabled={printing === p.id}>{printing === p.id ? <Spinner size={14} /> : <Printer size={14} />} Receipt</button>
                {can(user, "fees", "delete") && user.kind !== "student" && <button className="icon-btn text-red-500" aria-label="Delete payment" onClick={() => del(p)}><Trash2 size={15} /></button>}
              </li>
            ))}
          </ul>
        ) : <EmptyState compact title="No payments yet" />}
      </div>
    </div>
  );
}

function PaymentModal({ fee, onClose, onSaved }) {
  const ui = useToast();
  const [v, setV] = useState({ amount: String(fee.balance), mode: "UPI", referenceNo: "", paidOn: todayISO(), remarks: "", print: true });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e?.preventDefault(); setBusy(true);
    try {
      const r = unwrap(await api.post(`/fees/${fee.id}/payments`, { amount: v.amount, mode: v.mode, referenceNo: v.referenceNo, paidOn: v.paidOn, remarks: v.remarks }));
      ui.success(`Payment recorded. Receipt ${r.receiptNo}.`);
      if (v.print) await receiptPDF(r);
      onSaved();
    } catch (x) { setErrors(fieldErrors(x)); ui.error(errMsg(x)); } finally { setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} size="sm" title="Record payment" subtitle={`${fee.studentName} · ${fee.courseName} · balance ${money(fee.balance)}`}
      footer={<><button className="btn btn-ghost" onClick={onClose}>Cancel</button><button className="btn btn-accent" onClick={save} disabled={busy}>{busy && <Spinner size={16} />} Save payment</button></>}>
      <form onSubmit={save} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Amount (₹)" required error={errors.amount} htmlFor="p-a"><Input id="p-a" type="number" min="1" step="0.01" max={fee.balance} value={v.amount} onChange={(e) => setV({ ...v, amount: e.target.value })} error={errors.amount} /></Field>
        <Field label="Paid on" required error={errors.paidOn} htmlFor="p-d"><Input id="p-d" type="date" max={todayISO()} value={v.paidOn} onChange={(e) => setV({ ...v, paidOn: e.target.value })} error={errors.paidOn} /></Field>
        <Field label="Mode" htmlFor="p-m"><Select id="p-m" value={v.mode} onChange={(e) => setV({ ...v, mode: e.target.value })} options={PAY_MODES} placeholder={false} /></Field>
        <Field label="Reference / UTR no." htmlFor="p-r"><Input id="p-r" value={v.referenceNo} onChange={(e) => setV({ ...v, referenceNo: e.target.value })} /></Field>
        <Field label="Remarks" className="sm:col-span-2" htmlFor="p-k"><Textarea id="p-k" rows={2} value={v.remarks} onChange={(e) => setV({ ...v, remarks: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm text-slate-600 sm:col-span-2"><input type="checkbox" className="h-4 w-4 accent-brand-700" checked={v.print} onChange={(e) => setV({ ...v, print: e.target.checked })} /> Download the receipt PDF after saving</label>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

