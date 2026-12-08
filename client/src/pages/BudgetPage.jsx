import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { fmt } from "../money.js";
import { useApp } from "../AppContext.jsx";
import FormModal from "../components/FormModal.jsx";
import { Toast, Empty } from "../components/ui.jsx";
import ExportButtons from "../components/ExportButtons.jsx";
import { useSearchParams } from "react-router-dom";

// শিটের মতো দুই স্তরের হেডার: "অনুমোদিত" (৯টি উপ-কলাম) ও "অননুমোদিত" (২টি)।
export default function BudgetPage() {
  const { t, collections, lakh, name } = useApp();
  const cfg = collections.budgets;
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [modal, setModal] = useState(null);
  const [toast, setToast] = useState(null);
  const [params, setParams] = useSearchParams();
  const f = (n) => cfg.fields.find((x) => x.name === n);

  const load = useCallback(async () => {
    try {
      setRows(
        (await api.get(`/api/budgets${q ? `?q=${encodeURIComponent(q)}` : ""}`))
          .data,
      );
    } catch (e) {
      setToast({ kind: "error", text: e.message });
    }
  }, [q]);
  useEffect(() => {
    const id = setTimeout(load, 200);
    return () => clearTimeout(id);
  }, [load]);
  useEffect(() => {
    if (params.get("new") === "1") {
      setModal({});
      params.delete("new");
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  const rateOf = (actual, total) =>
    total > 0
      ? (Math.round((actual * 10000) / total) / 100).toFixed(2)
      : "0.00";

  const save = async (form) => {
    const res = modal.id
      ? await api.put(`/api/budgets/${modal.id}`, form)
      : await api.post("/api/budgets", form);
    setModal(null);
    setToast({ kind: "ok", text: t.saved });
    load();
    return res;
  };
  const remove = async (r) => {
    if (!window.confirm(t.confirmDelete)) return;
    try {
      await api.del(`/api/budgets/${r.id}`);
      setToast({ kind: "ok", text: t.deleted });
      load();
    } catch (e) {
      setToast({ kind: "error", text: e.message });
    }
  };

  const money = (v) => fmt(v, lakh);
  const sub = t.budget;
  return (
    <div className="page">
      <div className="toolbar no-print">
        <input
          className="search"
          placeholder={t.search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <span className="unit">{sub.unit}</span>
        <span className="spacer" />
        <ExportButtons
          path="/api/budgets/export"
          base="budgets"
          params={{ q }}
          onError={(text) => setToast({ kind: "error", text })}
        />
        <button className="btn ghost" onClick={() => window.print()}>
          🖨 {t.print}
        </button>
        <button className="btn primary" onClick={() => setModal({})}>
          ＋ {t.add}
        </button>
      </div>
      <div className="table-wrap">
        <table className="table budget">
          <thead>
            <tr>
              {[
                "institutionalCode",
                "operatingUnit",
                "fieldOfficeCode",
                "economicCode",
                "description",
              ].map((n) => (
                <th key={n} rowSpan={2}>
                  {name(f(n))}
                </th>
              ))}
              <th colSpan={9} className="group">
                {sub.approved}
              </th>
              <th colSpan={2} className="group alt">
                {sub.unapproved}
              </th>
              <th rowSpan={2} className="no-print">
                {t.actions}
              </th>
            </tr>
            <tr>
              <th className="num">{name(f("budget"))}</th>
              <th className="num">{name(f("revised"))}</th>
              <th className="num">{name(f("distribution"))}</th>
              <th className="num">{name(f("withdrawal"))}</th>
              <th className="num">{sub.total}</th>
              <th className="num">{sub.pending}</th>
              <th className="num">{sub.actual}</th>
              <th className="num">{sub.remaining}</th>
              <th className="num">{sub.rate}</th>
              <th className="num alt">
                {t.lang === "en" ? "Distribution" : "বিতরণ"}
              </th>
              <th className="num alt">
                {t.lang === "en" ? "Withdrawal" : "প্রত্যাহার"}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.institutionalCode}</td>
                <td>{r.operatingUnit}</td>
                <td>{r.fieldOfficeCode}</td>
                <td>
                  <b>{r.economicCode}</b>
                </td>
                <td>{r.description}</td>
                <td className="num">{money(r.budget)}</td>
                <td className="num">{money(r.revised)}</td>
                <td className="num">{money(r.distribution)}</td>
                <td className="num">{money(r.withdrawal)}</td>
                <td className="num strong">{money(r._total)}</td>
                <td className="num">{money(r._pending)}</td>
                <td className="num">{money(r._actual)}</td>
                <td className={`num strong ${r._remaining < 0 ? "neg" : ""}`}>
                  {money(r._remaining)}
                </td>
                <td className="num">{r._rate.toFixed(2)}</td>
                <td className="num alt">{money(r.unapprovedDistribution)}</td>
                <td className="num alt">{money(r.unapprovedWithdrawal)}</td>
                <td className="actions no-print">
                  <button className="link" onClick={() => setModal(r)}>
                    {t.edit}
                  </button>
                  <button className="link danger" onClick={() => remove(r)}>
                    {t.del}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          {rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={5}>{sub.sum}</td>
                <td className="num">{money(sum("budget"))}</td>
                <td className="num">{money(sum("revised"))}</td>
                <td className="num">{money(sum("distribution"))}</td>
                <td className="num">{money(sum("withdrawal"))}</td>
                <td className="num">{money(sum("_total"))}</td>
                <td className="num">{money(sum("_pending"))}</td>
                <td className="num">{money(sum("_actual"))}</td>
                <td className={`num ${sum("_remaining") < 0 ? "neg" : ""}`}>
                  {money(sum("_remaining"))}
                </td>
                <td className="num">{rateOf(sum("_actual"), sum("_total"))}</td>
                <td className="num">{money(sum("unapprovedDistribution"))}</td>
                <td className="num">{money(sum("unapprovedWithdrawal"))}</td>
                <td className="no-print" />
              </tr>
            </tfoot>
          )}
        </table>
        {rows.length === 0 && <Empty>{t.noData}</Empty>}
      </div>
      {modal && (
        <FormModal
          title={`${name({ label: cfg.label })} — ${modal.id ? t.edit : t.add}`}
          fields={cfg.fields}
          initial={modal.id ? modal : undefined}
          onSubmit={save}
          onClose={() => setModal(null)}
          extra={() => (
            <p className="hint">
              {t.lang === "en"
                ? "Total, pending, actual, remaining and rate are calculated automatically from bills."
                : "মোট, প্রক্রিয়াধীন, প্রকৃত ব্যয়, অবশিষ্ট ও হার বিল থেকে নিজে হিসাব হয়।"}
            </p>
          )}
        />
      )}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
