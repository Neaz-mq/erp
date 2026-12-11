import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api.js";
import { fmt, fmtDate } from "../money.js";
import { useApp } from "../AppContext.jsx";
import { Empty } from "../components/ui.jsx";

const KIND_LINK = {
  documents: "/admin",
  estimates: "/estimate?tab=estimates",
  tenders: "/estimate?tab=tenders",
  bills: "/accounts?tab=bill",
  management: "/management",
};

export default function Dashboard() {
  const { t, lakh } = useApp();
  const [d, setD] = useState(null);
  const [codes, setCodes] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    Promise.all([api.get("/api/dashboard"), api.get("/api/budgets")])
      .then(([a, b]) => {
        setD(a.data);
        setCodes(b.data);
      })
      .catch((e) => setError(e.message));
  }, []);

  if (error)
    return (
      <div className="form-error" role="alert">
        {error}
      </div>
    );
  if (!d) return <p className="muted">{t.loading}</p>;

  const c = d.cards;
  const kindName = {
    documents: t.nav.admin,
    estimates: t.tabs.estimates,
    tenders: t.tabs.tenders,
    bills: t.tabs.bill,
    management: t.nav.management,
  };
  const money = (v) => `৳ ${fmt(v, lakh)}`;
  const cards = [
    {
      label: t.dash.totalBudget,
      value: money(c.totalBudget),
      sub: `${t.budget.actual}: ${money(c.actual)}`,
      tone: "primary",
    },
    {
      label: t.dash.remaining,
      value: money(c.remainingBudget),
      sub: `${t.budget.pending}: ${money(c.pending)}`,
      tone: c.remainingBudget < 0 ? "bad" : "good",
    },
    {
      label: t.dash.bills,
      value: c.totalBills.count,
      sub: money(c.totalBills.amount),
    },
    { label: t.dash.docs, value: c.documents },
    { label: t.dash.done, value: c.tasksDone, tone: "good" },
    {
      label: t.dash.left,
      value: c.tasksRemaining,
      tone: c.tasksRemaining ? "warn" : "",
    },
    { label: t.dash.tenders, value: c.tenders },
    { label: t.dash.estimates, value: c.estimates },
  ];
  const quick = [
    ["/admin?new=1", t.nav.admin],
    ["/estimate?tab=estimates&new=1", t.tabs.estimates],
    ["/estimate?tab=tenders&new=1", t.tabs.tenders],
    ["/accounts?tab=budget&new=1", t.tabs.budget],
    ["/accounts?tab=bill&new=1", t.tabs.bill],
    ["/management?new=1", t.nav.management],
  ];
  const reminderText = (r) => {
    if (r.kind === "notice")
      return `📢 ${t.dash.notice}: ${r.text} (${fmtDate(r.date)}${r.upcoming ? `, ${t.dash.upcoming}` : ""})`;
    if (r.kind === "task") return `${t.dash.task}: ${r.text}`;
    if (r.kind === "bill")
      return `${t.dash.unpaidBill}: ${r.text} (${(t.st && t.st[r.status]) || r.status || ""}) — ${money(r.pending)}`;
    return `${t.dash.overspent}: ${r.text}`;
  };

  return (
    <div className="page dashboard">
      <div className="cards">
        {cards.map((x) => (
          <div key={x.label} className={`card stat ${x.tone || ""}`}>
            <span className="label">{x.label}</span>
            <b className="value">{x.value}</b>
            {x.sub && <small>{x.sub}</small>}
          </div>
        ))}
      </div>

      <section className="panel">
        <h2>{t.dash.quick}</h2>
        <div className="quick">
          {quick.map(([to, label]) => (
            <Link key={to} to={to} className="btn ghost">
              ＋ {label}
            </Link>
          ))}
        </div>
      </section>

      {codes.length > 0 && (
        <section className="panel">
          <h2>{t.rep.codewise}</h2>
          <div className="bars">
            {codes.map((b) => {
              const base = Math.max(b._total, 1);
              const a = Math.min(100, (b._actual / base) * 100);
              const p = Math.min(100 - a, (b._pending / base) * 100);
              return (
                <div key={b.id} className="bar-row">
                  <div className="bar-title">
                    <b>{b.economicCode}</b> <span>{b.description}</span>
                  </div>
                  <div
                    className="bar"
                    title={`${t.budget.actual} ${fmt(b._actual, lakh)} · ${t.budget.pending} ${fmt(b._pending, lakh)}`}
                  >
                    <i className="seg-actual" style={{ width: `${a}%` }} />
                    <i className="seg-pending" style={{ width: `${p}%` }} />
                  </div>
                  <div className={`bar-meta ${b._remaining < 0 ? "neg" : ""}`}>
                    {t.budget.remaining}: <b>{fmt(b._remaining, lakh)}</b>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="legend">
            <span>
              <i className="seg-actual" /> {t.budget.actual}
            </span>
            <span>
              <i className="seg-pending" /> {t.budget.pending}
            </span>
          </div>
        </section>
      )}

      <div className="two-col">
        <section className="panel">
          <h2>{t.dash.recent}</h2>
          {d.recent.length === 0 ? (
            <Empty>{t.dash.none}</Empty>
          ) : (
            <ul className="feed">
              {d.recent.map((r) => (
                <li key={`${r.kind}-${r.id}`}>
                  <Link to={KIND_LINK[r.kind]}>
                    <span className="tag">{kindName[r.kind]}</span> {r.title}
                    {r.cancelled && (
                      <span className="badge muted" style={{ marginLeft: 6 }}>
                        {t.cancelled}
                      </span>
                    )}
                  </Link>
                  <small>{fmtDate(r.at)}</small>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel">
          <h2>{t.dash.reminders}</h2>
          {d.reminders.length === 0 ? (
            <Empty>{t.dash.none}</Empty>
          ) : (
            <ul className="feed">
              {d.reminders.map((r, i) => (
                <li key={i} className={`rem ${r.kind}`}>
                  {reminderText(r)}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
