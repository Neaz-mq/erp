import React, { useState } from "react";
import { Modal } from "./ui.jsx";
import { useApp } from "../AppContext.jsx";
import { toInput } from "../money.js";
import DateInput from "./DateInput.jsx";

const todayStr = () => new Date().toISOString().slice(0, 10);

// ফিল্ড-কনফিগ থেকে নিজে ফর্ম বানায়। ref ফিল্ড (যেমন অর্থনৈতিক কোড) হলে তালিকা থেকে বাছাই।
export default function FormModal({
  title,
  fields,
  initial,
  refOptions = {},
  onSubmit,
  onClose,
  extra,
}) {
  const { t, name } = useApp();
  const visible = fields.filter((f) => !f.hidden && !f.readOnly);
  const [form, setForm] = useState(() => {
    const s = {};
    for (const f of visible) {
      const v = initial ? initial[f.name] : undefined;
      if (f.type === "money") s[f.name] = toInput(v);
      else
        s[f.name] =
          v ?? (f.type === "date" && !initial && f.required ? todayStr() : "");
    }
    return s;
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const submit = async (e) => {
    e.preventDefault();
    const missing = visible
      .filter(
        (f) =>
          !f.showWhen ||
          Object.entries(f.showWhen).every(([k, v]) => form[k] === v),
      )
      .filter((f) => f.required && String(form[f.name] ?? "").trim() === "");
    if (missing.length) {
      setError(`${t.fillRequired}: ${missing.map((f) => name(f)).join(", ")}`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onSubmit(form);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  return (
    <Modal title={title} onClose={onClose} wide>
      <form onSubmit={submit} className="form" noValidate>
        <div className="form-grid">
          {visible
            .filter(
              (f) =>
                !f.showWhen ||
                Object.entries(f.showWhen).every(([k, v]) => form[k] === v),
            )
            .map((f) => (
              <label
                key={f.name}
                className={`field ${f.type === "text" ? "full" : ""}`}
              >
                <span>
                  {name(f)}
                  {f.required && <b className="req"> *</b>}
                </span>
                {f.ref ? (
                  <select
                    value={form[f.name]}
                    onChange={(e) => set(f.name, e.target.value)}
                    required={f.required}
                  >
                    <option value="">{t.selectCode}</option>
                    {(refOptions[f.name] || []).map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : f.type === "enum" ? (
                  <select
                    value={form[f.name]}
                    onChange={(e) => set(f.name, e.target.value)}
                    required={f.required}
                  >
                    <option value="">{t.choose}</option>
                    {f.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : f.type === "text" ? (
                  <textarea
                    rows={3}
                    value={form[f.name]}
                    onChange={(e) => set(f.name, e.target.value)}
                  />
                ) : f.type === "date" ? (
                  <DateInput
                    value={form[f.name]}
                    onChange={(v) => set(f.name, v)}
                    required={f.required}
                  />
                ) : (
                  <input
                    type="text"
                    inputMode={f.type === "money" ? "decimal" : undefined}
                    value={form[f.name]}
                    onChange={(e) => set(f.name, e.target.value)}
                    required={f.required}
                  />
                )}
              </label>
            ))}
        </div>
        {extra && extra(form, initial)}
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {t.cancel}
          </button>
          <button type="submit" className="btn primary" disabled={busy}>
            {t.save}
          </button>
        </div>
      </form>
    </Modal>
  );
}
