// Form state + inputs with per-field validation messages from the API.
import { useState } from "react";
import { WEEKDAYS } from "../../config/options";

export function useForm(initial) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState({});
  const set = (name, value) => {
    setValues((v) => ({ ...v, [name]: value }));
    if (errors[name]) setErrors((e) => ({ ...e, [name]: undefined }));
  };
  return { values, setValues, set, errors, setErrors, reset: (v = initial) => { setValues(v); setErrors({}); } };
}

export function Field({ label, error, hint, required, children, className = "", htmlFor }) {
  return (
    <div className={className}>
      {label && <label htmlFor={htmlFor} className="label">{label}{required && <span className="text-accent-600"> *</span>}</label>}
      {children}
      {error ? <p className="mt-1 text-xs font-medium text-red-600" role="alert">{error}</p> : hint ? <p className="mt-1 text-xs text-slate-400">{hint}</p> : null}
    </div>
  );
}

const cls = (err) => `input ${err ? "!border-red-400 focus:!ring-red-500/10" : ""}`;

export function Input({ error, ...p }) { return <input {...p} className={`${cls(error)} ${p.className || ""}`} />; }
export function Textarea({ error, rows = 4, ...p }) { return <textarea rows={rows} {...p} className={`${cls(error)} ${p.className || ""}`} />; }
export function Select({ error, options = [], placeholder = "Select...", ...p }) {
  return (
    <select {...p} className={`${cls(error)} ${p.className || ""}`}>
      {placeholder !== false && <option value="">{placeholder}</option>}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}
export function Check({ label, checked, onChange, id }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-slate-700 hover:bg-slate-50">
      <input id={id} type="checkbox" className="h-4 w-4 rounded accent-brand-700" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}
export function DaysPicker({ value = [], onChange, error }) {
  const toggle = (d) => onChange(value.includes(d) ? value.filter((x) => x !== d) : [...value, d]);
  return (
    <div>
      <div className="flex flex-wrap gap-1.5">
        {WEEKDAYS.map((d) => (
          <button type="button" key={d} onClick={() => toggle(d)} aria-pressed={value.includes(d)}
            className={`h-9 min-w-[3rem] rounded-xl px-2 text-sm font-semibold transition ${value.includes(d) ? "bg-brand-700 text-white shadow" : "border border-slate-200 bg-white text-slate-600 hover:border-brand-300"}`}>{d}</button>
        ))}
      </div>
      {error && <p className="mt-1 text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}

/**
 * Renders a list of field configs:
 * { name, label, type: text|email|tel|number|date|time|url|password|textarea|select|checkbox|days, options, required, full, hint, placeholder, show(values) }
 */
export function FormFields({ fields, form, mode }) {
  const { values, set, errors } = form;
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      {fields.filter((f) => !f.show || f.show(values, mode)).map((f) => {
        const id = `f-${f.name}`;
        const common = { id, name: f.name, error: errors[f.name], placeholder: f.placeholder, disabled: f.disabled?.(values, mode) };
        const val = values[f.name] ?? "";
        let input;
        if (f.type === "select") input = <Select {...common} value={val} options={typeof f.options === "function" ? f.options(values) : f.options} placeholder={f.placeholder ?? "Select..."} onChange={(e) => set(f.name, e.target.value)} />;
        else if (f.type === "textarea") input = <Textarea {...common} rows={f.rows || 4} value={val} onChange={(e) => set(f.name, e.target.value)} />;
        else if (f.type === "checkbox") input = <Check id={id} label={f.checkLabel || f.label} checked={values[f.name]} onChange={(v) => set(f.name, v)} />;
        else if (f.type === "days") input = <DaysPicker value={values[f.name] || []} onChange={(v) => set(f.name, v)} error={errors[f.name]} />;
        else input = <Input {...common} type={f.type || "text"} step={f.step} min={f.min} value={val} autoComplete={f.type === "password" ? "new-password" : "off"} onChange={(e) => set(f.name, e.target.value)} />;
        return (
          <Field key={f.name} htmlFor={id} label={f.type === "checkbox" ? null : f.label} required={f.required} error={f.type === "days" ? null : errors[f.name]} hint={f.hint}
            className={f.full || f.type === "textarea" || f.type === "days" ? "sm:col-span-2" : ""}>
            {input}
          </Field>
        );
      })}
    </div>
  );
}
