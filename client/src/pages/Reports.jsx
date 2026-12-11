import React, { useEffect, useState } from "react";
import { api } from "../api.js";
import { fmt, fmtDate } from "../money.js";
import DateInput from "../components/DateInput.jsx";
import { useApp } from "../AppContext.jsx";
import ExportButtons from "../components/ExportButtons.jsx";

const MONTHS = {
  bn: [
    "জানুয়ারি",
    "ফেব্রুয়ারি",
    "মার্চ",
    "এপ্রিল",
    "মে",
    "জুন",
    "জুলাই",
    "আগস্ট",
    "সেপ্টেম্বর",
    "অক্টোবর",
    "নভেম্বর",
    "ডিসেম্বর",
  ],
  en: [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ],
};

export default function Reports() {
  const { t, lang, lakh } = useApp();
  const now = new Date();
  const [period, setPeriod] = useState("monthly");
  const [year, setYear] = useState(String(now.getFullYear()));
  const [month, setMonth] = useState(
    String(now.getMonth() + 1).padStart(2, "0"),
  );
  const [code, setCode] = useState("");
  // তারিখ অনুযায়ী রিপোর্ট (from–to); ডিফল্ট: এই মাসের ১ তারিখ থেকে আজ
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const [from, setFrom] = useState(today.slice(0, 8) + "01");
  const [to, setTo] = useState(today);
  const [data, setData] = useState(null);
  const [codes, setCodes] = useState([]);
  const [error, setError] = useState("");
  const [exportError, setExportError] = useState("");

  useEffect(() => {
    if (period !== "all" && period !== "range" && !/^\d{4}$/.test(year)) return;
    setError("");
    api
      .get(
        `/api/reports/summary?period=${period}&year=${year}&month=${month}&from=${from}&to=${to}&code=${encodeURIComponent(code)}`,
      )
      .then((r) => setData(r.data))
      .catch((e) => setError(e.message));
  }, [period, year, month, from, to, code]);
  useEffect(() => {
    api
      .get("/api/budgets")
      .then((r) => setCodes(r.data))
      .catch(() => {});
  }, []);

  const money = (v) => fmt(v, lakh);
  const monthName = (mm) => MONTHS[lang][Number(mm) - 1];
  const basePeriodText =
    period === "all"
      ? t.rep.all
      : period === "range"
        ? `${t.rep.range}: ${from ? fmtDate(from) : "…"} – ${to ? fmtDate(to) : "…"}`
        : period === "yearly"
          ? `${t.rep.yearly}: ${year}`
          : `${t.rep.monthly}: ${monthName(month)} ${year}`;
  const periodText = code
    ? `${basePeriodText} | ${t.rep.code}: ${code}`
    : basePeriodText;
  // একই কোড একাধিক সারিতে থাকলে ড্রপডাউনে একবারই আসে
  const codeOptions = [
    ...new Map(codes.map((b) => [b.economicCode, b])).values(),
  ].sort((a, b) =>
    String(a.economicCode).localeCompare(String(b.economicCode), undefined, {
      numeric: true,
    }),
  );
  const shownCodes = code
    ? codes.filter((b) => b.economicCode === code)
    : codes;

  if (error)
    return (
      <div className="form-error" role="alert">
        {error}
      </div>
    );
  if (!data) return <p className="muted">{t.loading}</p>;
  const c = data.cards;
  const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);

  // ক্লায়েন্টের অনুমোদিত ৩×৩ নকশা; নবম কার্ডই সময়কাল বাছাই করে
  const grid = [
    [t.dash.totalBudget, `৳ ${money(c.totalBudget)}`],
    [t.dash.bills, c.totalBills.count, money(c.totalBills.amount)],
    [t.dash.remaining, `৳ ${money(c.remainingBudget)}`],
    [t.dash.docs, c.documents],
    [t.dash.done, c.tasksDone],
    [t.dash.left, c.tasksRemaining],
    [t.dash.tenders, c.tenders],
    [t.dash.estimates, c.estimates],
  ];

  return (
    <div className="page reports">
      <div className="toolbar no-print">
        <span className="spacer" />
        <ExportButtons
          path="/api/reports/export"
          base={`report-${period}`}
          params={
            period === "range"
              ? { period, from, to, code }
              : { period, year, month, code }
          }
          onError={setExportError}
        />
        <button className="btn primary" onClick={() => window.print()}>
          🖨 {t.print}
        </button>
      </div>
      {exportError && (
        <div className="form-error no-print" role="alert">
          {exportError}
        </div>
      )}
      <h2 className="print-only report-title">{periodText}</h2>

      <div className="rep-grid">
        {grid.map(([label, value, sub]) => (
          <div key={label} className="card stat">
            <span className="label">{label}</span>
            <b className="value">{value}</b>
            {sub && <small>৳ {sub}</small>}
          </div>
        ))}
        <div className="card stat period">
          <span className="label">{t.rep.period}</span>
          <span className="print-only">{periodText}</span>
          <select
            value={period}
            onChange={(e) => setPeriod(e.target.value)}
            aria-label={t.rep.period}
          >
            <option value="monthly">{t.rep.monthly}</option>
            <option value="yearly">{t.rep.yearly}</option>
            <option value="all">{t.rep.all}</option>
            <option value="range">{t.rep.range}</option>
          </select>
          {period === "range" && (
            <div className="period-row no-print">
              <DateInput
                value={from}
                onChange={setFrom}
                aria-label={t.from}
                title={t.from}
              />
              <DateInput
                value={to}
                onChange={setTo}
                aria-label={t.to}
                title={t.to}
              />
            </div>
          )}
          {period !== "all" && period !== "range" && (
            <div className="period-row">
              <input
                type="number"
                min="2000"
                max="2100"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                aria-label={t.rep.year}
              />
              {period === "monthly" && (
                <select
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  aria-label={t.rep.month}
                >
                  {MONTHS[lang].map((m, i) => (
                    <option key={m} value={String(i + 1).padStart(2, "0")}>
                      {m}
                    </option>
                  ))}
                </select>
              )}
            </div>
          )}
          <select
            className="no-print"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            aria-label={t.rep.codeFilter}
          >
            <option value="">{t.rep.allCodes}</option>
            {codeOptions.map((b) => (
              <option key={b.economicCode} value={b.economicCode}>
                {b.economicCode}
                {b.description ? ` — ${b.description}` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="stats strip">
        <div>
          <small>{t.rep.billAmount}</small>
          <b>{money(c.totalBills.amount)}</b>
        </div>
        <div>
          <small>{t.rep.paidIn}</small>
          <b>{money(data.extra.paidInPeriod)}</b>
        </div>
        <div>
          <small>{t.rep.income}</small>
          <b>{money(data.extra.income)}</b>
        </div>
        <div>
          <small>{t.rep.expense}</small>
          <b>{money(data.extra.expense)}</b>
        </div>
      </div>

      {data.months && (
        <section className="panel">
          <h2>{t.rep.months}</h2>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t.rep.month}</th>
                  <th className="num">{t.dash.bills}</th>
                  <th className="num">{t.rep.billAmount}</th>
                  <th className="num">{t.rep.paidIn}</th>
                  <th className="num">{t.rep.income}</th>
                  <th className="num">{t.rep.expense}</th>
                </tr>
              </thead>
              <tbody>
                {data.months.map((m) => (
                  <tr key={m.month}>
                    <td>{monthName(m.month)}</td>
                    <td className="num">{m.billCount}</td>
                    <td className="num">{money(m.billAmount)}</td>
                    <td className="num">{money(m.paid)}</td>
                    <td className="num">{money(m.income)}</td>
                    <td className="num">{money(m.expense)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td>{t.budget.sum}</td>
                  <td className="num">{sum(data.months, "billCount")}</td>
                  <td className="num">
                    {money(sum(data.months, "billAmount"))}
                  </td>
                  <td className="num">{money(sum(data.months, "paid"))}</td>
                  <td className="num">{money(sum(data.months, "income"))}</td>
                  <td className="num">{money(sum(data.months, "expense"))}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        </section>
      )}

      {data.budgetMonths && (
        <section className="panel">
          <h2>{t.rep.budgetMonths}</h2>
          <p className="hint" style={{ marginTop: 0 }}>
            {t.rep.budgetMonthsNote}
          </p>
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>{t.rep.month}</th>
                  <th className="num">{t.budget.actual}</th>
                  <th className="num">{t.budget.pending}</th>
                  <th className="num">{t.budget.remaining}</th>
                  <th className="num">{t.rep.rate}</th>
                </tr>
              </thead>
              <tbody>
                {data.budgetMonths.map((m) => (
                  <tr key={m.month}>
                    <td>{monthName(m.month)}</td>
                    <td className="num">{money(m.actual)}</td>
                    <td className="num">{money(m.pending)}</td>
                    <td className="num">{money(m.remaining)}</td>
                    <td className="num">{m.rate.toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section className="panel">
        <h2>{t.rep.codewise}</h2>
        <div className="table-wrap">
          <table className="table">
            <thead>
              <tr>
                <th>{t.rep.code}</th>
                <th />
                <th className="num">{t.budget.total}</th>
                <th className="num">{t.budget.actual}</th>
                <th className="num">{t.budget.pending}</th>
                <th className="num">{t.budget.remaining}</th>
                <th className="num">%</th>
              </tr>
            </thead>
            <tbody>
              {shownCodes.map((b) => (
                <tr key={b.id}>
                  <td>
                    <b>{b.economicCode}</b>
                  </td>
                  <td>{b.description}</td>
                  <td className="num">{money(b._total)}</td>
                  <td className="num">{money(b._actual)}</td>
                  <td className="num">{money(b._pending)}</td>
                  <td className={`num strong ${b._remaining < 0 ? "neg" : ""}`}>
                    {money(b._remaining)}
                  </td>
                  <td className="num">{b._rate.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
            {shownCodes.length > 0 && (
              <tfoot>
                <tr>
                  <td>{t.budget.sum}</td>
                  <td />
                  <td className="num">{money(sum(shownCodes, "_total"))}</td>
                  <td className="num">{money(sum(shownCodes, "_actual"))}</td>
                  <td className="num">{money(sum(shownCodes, "_pending"))}</td>
                  <td className="num">
                    {money(sum(shownCodes, "_remaining"))}
                  </td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>
      <p className="hint no-print">{t.rep.note}</p>
    </div>
  );
}
