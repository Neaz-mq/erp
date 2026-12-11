import React, { useCallback, useEffect, useState } from "react";
import { api } from "../api.js";
import { fmt, fmtDate, toInput } from "../money.js";
import { useApp } from "../AppContext.jsx";
import DataPage from "../components/DataPage.jsx";
import DateInput from "../components/DateInput.jsx";
import { Modal, Badge } from "../components/ui.jsx";

const STATUS_KIND = {
  Unpaid: "warn",
  Partial: "info",
  Paid: "ok",
  Cancelled: "muted",
};
const METHODS = ["Cash", "Cheque", "Bank", "MobileBanking", "Other"];

function PaymentsModal({ bill, onClose, onChange }) {
  const { t, lakh } = useApp();
  const [current, setCurrent] = useState(bill);
  const [list, setList] = useState([]);
  const [form, setForm] = useState({
    amount: "",
    paymentDate: new Date().toISOString().slice(0, 10),
    method: "Cash",
    remarks: "",
  });
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setList((await api.get(`/api/payments?billId=${bill.id}`)).data);
    setCurrent((await api.get(`/api/bills/${bill.id}`)).data);
    onChange();
  }, [bill.id, onChange]);
  useEffect(() => {
    load();
  }, [load]);
  useEffect(() => {
    setForm((f) => ({ ...f, amount: toInput(current._pending) }));
  }, [current._pending]);

  const add = async (e) => {
    e.preventDefault();
    setError("");
    try {
      await api.post("/api/payments", { ...form, billId: bill.id });
      await load();
    } catch (err) {
      setError(err.message);
    }
  };
  const del = async (p) => {
    if (window.confirm(t.confirmDelete)) {
      await api.del(`/api/payments/${p.id}`);
      load();
    }
  };
  const locked = current.cancelled || current._pending === 0;

  return (
    <Modal title={`${t.pay.title} — ${bill.billNo}`} onClose={onClose} wide>
      <div className="stats">
        <div>
          <small>{t.pay.billAmount}</small>
          <b>{fmt(current.amount, lakh)}</b>
        </div>
        <div>
          <small>{t.pay.paidSoFar}</small>
          <b>{fmt(current._paid, lakh)}</b>
        </div>
        <div>
          <small>{t.pay.left}</small>
          <b>{fmt(current._pending, lakh)}</b>
        </div>
        <div>
          <small>{t.status}</small>
          <Badge kind={STATUS_KIND[current._status]}>
            {t.st[current._status] || current._status}
          </Badge>
        </div>
      </div>
      <table className="table small">
        <thead>
          <tr>
            <th>{t.cancel === "বাতিল" ? "তারিখ" : "Date"}</th>
            <th className="num">{t.paid}</th>
            <th>Method</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list.map((p) => (
            <tr key={p.id}>
              <td>{fmtDate(p.paymentDate)}</td>
              <td className="num">{fmt(p.amount, lakh)}</td>
              <td>{p.method}</td>
              <td>
                <button className="link danger" onClick={() => del(p)}>
                  {t.del}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {list.length === 0 && <div className="empty">{t.pay.none}</div>}
      {!locked && (
        <form className="pay-form" onSubmit={add}>
          <input
            inputMode="decimal"
            placeholder="৳"
            value={form.amount}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            required
          />
          <DateInput
            value={form.paymentDate}
            onChange={(v) => setForm({ ...form, paymentDate: v })}
            required
          />
          <select
            value={form.method}
            onChange={(e) => setForm({ ...form, method: e.target.value })}
          >
            {METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
          <button className="btn primary">{t.pay.add}</button>
        </form>
      )}
      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
    </Modal>
  );
}

export default function BillsPage() {
  const { t, lakh, collections } = useApp();
  const [budgets, setBudgets] = useState([]);
  const [paying, setPaying] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    api.get("/api/budgets").then((r) => setBudgets(r.data));
  }, [version]);

  const refOptions = {
    economicCode: budgets.map((b) => ({
      value: b.economicCode,
      label: `${b.economicCode}${b.description ? ` — ${b.description}` : ""}`,
    })),
  };

  // বিলের ফর্মে কোড বাছলেই Budget-এর তথ্য ও অবশিষ্ট দেখায় (ক্লায়েন্টের "সবচেয়ে গুরুত্বপূর্ণ" শর্ত)
  const toPaisa = (v) => {
    const n = parseFloat(String(v ?? "").replace(/,/g, ""));
    return Number.isFinite(n) ? Math.round(n * 100) : 0;
  };
  const formExtra = (form, initial) => {
    if (!form.economicCode) return null;
    const b = budgets.find((x) => x.economicCode === form.economicCode);
    if (!b) return <div className="infobox warn">{t.budget.noBudget}</div>;
    // এই বিলের নতুন পরিমাণ ধরে অবশিষ্ট কত দাঁড়াবে (সম্পাদনায় বিলের পুরোনো অংশ আগে ফেরত ধরা হয়)
    const editing = !!(initial && initial.id);
    const oldPending =
      editing && initial.economicCode === form.economicCode
        ? initial._pending || 0
        : 0;
    const paid = editing ? initial._paid || 0 : 0;
    const amt = toPaisa(form.amount);
    const after =
      amt > 0 ? b._remaining + oldPending - Math.max(amt - paid, 0) : null;
    return (
      <div className="infobox">
        <strong>{t.budget.info}</strong>
        <div className="grid2">
          <span>
            {
              collections.budgets.fields.find(
                (f) => f.name === "institutionalCode",
              ).label[t.cancel === "বাতিল" ? "bn" : "en"]
            }
            : <b>{b.institutionalCode || "—"}</b>
          </span>
          <span>
            {
              collections.budgets.fields.find((f) => f.name === "operatingUnit")
                .label[t.cancel === "বাতিল" ? "bn" : "en"]
            }
            : <b>{b.operatingUnit || "—"}</b>
          </span>
          <span>
            {
              collections.budgets.fields.find(
                (f) => f.name === "fieldOfficeCode",
              ).label[t.cancel === "বাতিল" ? "bn" : "en"]
            }
            : <b>{b.fieldOfficeCode || "—"}</b>
          </span>
          <span>
            {
              collections.budgets.fields.find((f) => f.name === "description")
                .label[t.cancel === "বাতিল" ? "bn" : "en"]
            }
            : <b>{b.description || "—"}</b>
          </span>
          <span>
            {t.budget.total}: <b>{fmt(b._total, lakh)}</b>
          </span>
          <span>
            {t.budget.prevSpent}: <b>{fmt(b._actual + b._pending, lakh)}</b>
          </span>
          <span className={b._remaining < 0 ? "neg" : ""}>
            {t.budget.remaining}: <b>{fmt(b._remaining, lakh)}</b>
          </span>
          {after !== null && (
            <span className={after < 0 ? "neg" : ""}>
              {t.budget.afterBill}: <b>{fmt(after, lakh)}</b>
            </span>
          )}
        </div>
      </div>
    );
  };

  const cols = [
    {
      key: "paid",
      num: true,
      label: (tt) => tt.paid,
      render: (r, { lakh: l }) => fmt(r._paid, l),
    },
    {
      key: "pending",
      num: true,
      label: (tt) => tt.pending,
      render: (r, { lakh: l }) => fmt(r._pending, l),
    },
    {
      key: "status",
      label: (tt) => tt.status,
      render: (r) => (
        <Badge kind={STATUS_KIND[r._status]}>
          {(t.st && t.st[r._status]) || r._status}
        </Badge>
      ),
    },
  ];

  const bump = () => setVersion((v) => v + 1);
  return (
    <>
      <DataPage
        key={version}
        name="bills"
        extraColumns={cols}
        refOptions={refOptions}
        formExtra={formExtra}
        canEdit={(r) => !r.cancelled}
        rowActions={(r, reload, toast) => (
          <>
            <button className="link" onClick={() => setPaying(r)}>
              {t.payments}
            </button>
            {!r.cancelled && (
              <button
                className="link"
                onClick={async () => {
                  if (!window.confirm(`${t.cancelBill}?`)) return;
                  try {
                    await api.put(`/api/bills/${r.id}`, { cancelled: true });
                    reload();
                    bump();
                  } catch (e) {
                    toast({ kind: "error", text: e.message });
                  }
                }}
              >
                {t.cancelBill}
              </button>
            )}
          </>
        )}
      />
      {paying && (
        <PaymentsModal
          bill={paying}
          onClose={() => {
            setPaying(null);
            bump();
          }}
          onChange={() => {}}
        />
      )}
    </>
  );
}
