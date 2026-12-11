"use strict";
const { billState, budgetSummary, totals } = require("../lib/calc");

const datePart = (s) => (s ? String(s).slice(0, 10) : "");

function inPeriod(date, { type, year, month, from, to }) {
  if (type === "all") return true;
  const d = datePart(date);
  if (!d) return false;
  if (type === "range") return (!from || d >= from) && (!to || d <= to);
  if (type === "yearly") return d.startsWith(`${year}-`);
  return d.startsWith(`${year}-${month}`);
}
const mgmtDate = (m) =>
  datePart(m.disbursedDate) ||
  datePart(m.receivedDate) ||
  datePart(m.createdAt);

async function loadAll(store) {
  const names = [
    "budgets",
    "bills",
    "payments",
    "documents",
    "estimates",
    "tenders",
    "management",
  ];
  const out = {};
  await Promise.all(
    names.map(async (n) => {
      out[n] = await store.collection(n).list();
    }),
  );
  return out;
}

function normalizePeriod(q = {}) {
  const now = new Date();
  const type = ["monthly", "yearly", "all", "range"].includes(q.period)
    ? q.period
    : "all";
  if (type === "range") {
    // তারিখ অনুযায়ী রিপোর্ট: from/to (yyyy-mm-dd), যেকোনো একটা ফাঁকা থাকতে পারে
    const ok = (s) => (/^\d{4}-\d{2}-\d{2}$/.test(s || "") ? s : "");
    let from = ok(q.from);
    let to = ok(q.to);
    if (from && to && from > to) [from, to] = [to, from];
    return { type, from, to };
  }
  const year = /^\d{4}$/.test(q.year || "")
    ? q.year
    : String(now.getFullYear());
  const month = /^(0[1-9]|1[0-2])$/.test(q.month || "")
    ? q.month
    : String(now.getMonth() + 1).padStart(2, "0");
  return { type, year, month };
}

// অর্থনৈতিক কোড দিয়ে ছোট করা: বাজেট, ওই কোডের বিল ও সেই বিলের পেমেন্ট।
// Documents, Tender, Estimate, Management-এ কোড নেই, তাই সেগুলো বদলায় না।
function scopeToCode(data, code) {
  const budgets = data.budgets.filter((b) => b.economicCode === code);
  const bills = data.bills.filter((b) => b.economicCode === code);
  const ids = new Set(bills.map((b) => b.id));
  const payments = data.payments.filter((p) => ids.has(p.billId));
  return { ...data, budgets, bills, payments };
}

function summary(full, periodQuery = {}) {
  const period = normalizePeriod(periodQuery);
  const code =
    typeof periodQuery.code === "string" ? periodQuery.code.trim() : "";
  const data = code ? scopeToCode(full, code) : full;
  const t = totals(data.budgets, data.bills, data.payments);
  const bills = data.bills.filter(
    (b) => !b.cancelled && inPeriod(b.billDate, period),
  );
  const payments = data.payments.filter((p) => inPeriod(p.paymentDate, period));
  const tasks = data.management.filter(
    (m) => m.task && inPeriod(mgmtDate(m), period),
  );
  const amounts = data.management.filter(
    (m) => m.type === "Amount" && inPeriod(mgmtDate(m), period),
  );
  const sumBy = (rows, key) => rows.reduce((s, r) => s + (r[key] || 0), 0);

  const result = {
    period,
    code,
    cards: {
      totalBudget: t.allocated, // অনুমান: বাজেট-সংক্রান্ত কার্ড সময় দিয়ে ফিল্টার হয় না (প্রশ্ন ২৯-এর উত্তরে বদলাতে পারে)
      totalBills: { count: bills.length, amount: sumBy(bills, "amount") },
      remainingBudget: t.remaining,
      documents: data.documents.filter((d) => inPeriod(d.docDate, period))
        .length,
      tasksDone: tasks.filter((m) => m.task === "Done").length,
      tasksRemaining: tasks.filter((m) => m.task === "Remaining").length,
      tenders: data.tenders.filter((x) => inPeriod(x.date, period)).length,
      estimates: data.estimates.filter((x) => inPeriod(x.date, period)).length,
    },
    extra: {
      paidInPeriod: sumBy(payments, "amount"),
      actualAll: t.actual,
      pendingAll: t.pending,
      income: sumBy(
        amounts.filter((m) => m.flow === "Income"),
        "amount",
      ),
      expense: sumBy(
        amounts.filter((m) => m.flow === "Expense"),
        "amount",
      ),
    },
  };

  if (period.type === "yearly") {
    result.months = Array.from({ length: 12 }, (_, i) => {
      const mm = String(i + 1).padStart(2, "0");
      const p = { type: "monthly", year: period.year, month: mm };
      const mb = data.bills.filter(
        (b) => !b.cancelled && inPeriod(b.billDate, p),
      );
      const mp = data.payments.filter((x) => inPeriod(x.paymentDate, p));
      const mm2 = data.management.filter(
        (m) => m.type === "Amount" && inPeriod(mgmtDate(m), p),
      );
      return {
        month: mm,
        billCount: mb.length,
        billAmount: sumBy(mb, "amount"),
        paid: sumBy(mp, "amount"),
        income: sumBy(
          mm2.filter((m) => m.flow === "Income"),
          "amount",
        ),
        expense: sumBy(
          mm2.filter((m) => m.flow === "Expense"),
          "amount",
        ),
      };
    });

    // মাস শেষে অবস্থা (জমা হিসাব): প্রকৃত ব্যয়, প্রক্রিয়াধীন, অবশিষ্ট বাজেট ও ব্যয়ের হার।
    // বাজেটে মাসের ঘর নেই, তাই মোট বরাদ্দ থেকে মাস শেষ পর্যন্ত হওয়া বিলের পরিমাণ বাদ দিয়ে অবশিষ্ট ধরা হয়
    // (অবশিষ্ট = বরাদ্দ − প্রকৃত − প্রক্রিয়াধীন, বাজেট ট্যাবের সূত্রই)।
    const codeSet = new Set(data.budgets.map((b) => b.economicCode));
    const liveBills = data.bills.filter(
      (b) => !b.cancelled && codeSet.has(b.economicCode),
    );
    result.budgetMonths = Array.from({ length: 12 }, (_, i) => {
      const mm = String(i + 1).padStart(2, "0");
      const end = `${period.year}-${mm}-31`;
      const billsSoFar = liveBills.filter((b) => {
        const d = datePart(b.billDate);
        return d && d <= end;
      });
      const ids = new Set(billsSoFar.map((b) => b.id));
      const billed = sumBy(billsSoFar, "amount");
      const paid = sumBy(
        data.payments.filter((p) => {
          const d = datePart(p.paymentDate);
          return ids.has(p.billId) && d && d <= end;
        }),
        "amount",
      );
      return {
        month: mm,
        actual: paid,
        pending: billed - paid,
        remaining: t.allocated - billed,
        rate:
          t.allocated > 0 ? Math.round((paid * 10000) / t.allocated) / 100 : 0,
      };
    });
  }
  return result;
}

// ঢাকার আজকের তারিখ yyyy-mm-dd
const todayDhaka = (now) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(now);
const addDays = (iso, n) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

function dashboard(data, now = new Date()) {
  const t = totals(data.budgets, data.bills, data.payments);
  const all = summary(data, { period: "all" });
  const label = (kind, r, title, extra = {}) => ({
    kind,
    id: r.id,
    title,
    at: r.updatedAt || r.createdAt || "",
    ...extra,
  });
  const recent = [
    ...data.documents.map((r) => label("documents", r, r.subject)),
    ...data.estimates.map((r) => label("estimates", r, r.projectName)),
    ...data.tenders.map((r) => label("tenders", r, r.tenderName)),
    ...data.bills.map((r) =>
      label(
        "bills",
        r,
        [r.billNo, r.vendor || r.description].filter(Boolean).join(" - "),
        { cancelled: !!r.cancelled },
      ),
    ),
    ...data.management.map((r) => label("management", r, r.description)),
  ]
    .sort((a, b) => (a.at < b.at ? 1 : -1))
    .slice(0, 8);

  const reminders = [];
  // গুরুত্বপূর্ণ নোটিশ: গত ৩০ দিনের বা সামনের তারিখের Notice নথি (নতুনটা আগে)
  const today = todayDhaka(now);
  const since = addDays(today, -30);
  for (const d of data.documents
    .filter((x) => x.docType === "Notice" && datePart(x.docDate) >= since)
    .sort((a, b) => (a.docDate < b.docDate ? 1 : -1))
    .slice(0, 3))
    reminders.push({
      kind: "notice",
      text: d.subject,
      date: datePart(d.docDate),
      upcoming: datePart(d.docDate) > today,
    });
  for (const m of data.management
    .filter((x) => x.task === "Remaining")
    .slice(0, 5))
    reminders.push({ kind: "task", text: m.description });
  for (const b of data.bills) {
    const s = billState(b, data.payments);
    if (s.status === "Unpaid" || s.status === "Partial")
      reminders.push({
        kind: "bill",
        text: b.billNo,
        status: s.status,
        pending: s.pending,
      });
  }
  for (const r of t.rows.filter((x) => x.remaining < 0))
    reminders.push({
      kind: "overspent",
      text: r.economicCode,
      remaining: r.remaining,
    });

  return {
    cards: { ...all.cards, actual: t.actual, pending: t.pending },
    recent,
    reminders: reminders.slice(0, 10),
  };
}

module.exports = { summary, dashboard, loadAll, normalizePeriod, inPeriod };