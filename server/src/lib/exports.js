"use strict";
// Excel ও PDF-এর জন্য একই "spec" বানানো হয়; তারপর xlsx.js ও pdf.js আলাদাভাবে আঁকে।
// spec = { title, lines, landscape, emptyText, footerLeft, pageWord, sections: [{ heading, sheet, groups?, columns, rows, totals? }] }
// কলাম type: text | money (পয়সা) | int | pct | date (yyyy-mm-dd)
const { formatTaka } = require("./money");
const prefs = require("./prefs");

const S = {
  bn: {
    generated: "তৈরি",
    page: "পাতা",
    total: "সর্বমোট",
    search: "খোঁজা",
    from: "থেকে",
    to: "পর্যন্ত",
    empty: "কোনো তথ্য নেই",
    paid: "পরিশোধিত",
    pending: "প্রক্রিয়াধীন",
    status: "অবস্থা",
    unit: "(টাকায়)",
    sign: ["প্রস্তুতকারী", "যাচাইকারী", "অনুমোদনকারী"],
    st: {
      Unpaid: "অপরিশোধিত",
      Partial: "আংশিক",
      Paid: "পরিশোধিত",
      Cancelled: "বাতিল",
    },
    income: "মোট আয়",
    expense: "মোট ব্যয়",
    exclCancelled: "বাতিল বিল বাদে",
    approved: "অনুমোদিত",
    unapproved: "অননুমোদিত",
    btotal: "মোট",
    bpending: "ব্যয় (প্রক্রিয়াধীন)",
    actual: "প্রকৃত ব্যয়",
    remaining: "অবশিষ্ট",
    rate: "বিতরণকৃত অর্থের ব্যয়ের হার (%)",
    dist: "বিতরণ",
    wd: "প্রত্যাহার",
    rep: {
      title: "রিপোর্ট",
      summary: "সারসংক্ষেপ",
      item: "বিবরণ",
      value: "মান",
      monthly: "Monthly (মাসিক)",
      yearly: "Yearly (বার্ষিক)",
      all: "All-time (সর্বমোট)",
      range: "তারিখ অনুযায়ী",
      totalBudget: "মোট বাজেট",
      bills: "মোট Bills (সংখ্যা)",
      billAmount: "বিলের পরিমাণ",
      remainingBudget: "অবশিষ্ট বাজেট",
      docs: "Office Documents",
      done: "Tasks Done",
      left: "Tasks Remaining",
      tenders: "মোট Tender",
      estimates: "মোট Estimate",
      period: "রিপোর্টের সময়কাল",
      paidIn: "এই সময়ে পরিশোধ",
      income: "Management আয়",
      expense: "Management ব্যয়",
      actualAll: "প্রকৃত ব্যয় (সর্বমোট)",
      pendingAll: "ব্যয় (প্রক্রিয়াধীন, সর্বমোট)",
      months: "মাসভিত্তিক হিসাব",
      budgetMonths: "মাস শেষে বাজেট ও ব্যয় (জমা হিসাব)",
      rate: "ব্যয়ের হার (%)",
      month: "মাস",
      codewise: "কোডভিত্তিক বাজেট ও ব্যয়",
      code: "কোড",
      desc: "বিবরণ",
      billCount: "বিল (সংখ্যা)",
      note: "বাজেট-সংক্রান্ত মান (মোট ও অবশিষ্ট) সময় দিয়ে ফিল্টার হয় না।",
    },
    months: [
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
  },
  en: {
    generated: "Generated",
    page: "Page",
    total: "Grand total",
    search: "Search",
    from: "From",
    to: "To",
    empty: "No data",
    paid: "Paid",
    pending: "Pending",
    status: "Status",
    unit: "(BDT)",
    sign: ["Prepared by", "Checked by", "Approved by"],
    st: {
      Unpaid: "Unpaid",
      Partial: "Partial",
      Paid: "Paid",
      Cancelled: "Cancelled",
    },
    income: "Total income",
    expense: "Total expense",
    exclCancelled: "excluding cancelled bills",
    approved: "Approved",
    unapproved: "Unapproved",
    btotal: "Total",
    bpending: "Expense (Pending)",
    actual: "Actual Expense",
    remaining: "Remaining",
    rate: "Expense rate on distributed (%)",
    dist: "Distribution",
    wd: "Withdrawal",
    rep: {
      title: "Report",
      summary: "Summary",
      item: "Item",
      value: "Value",
      monthly: "Monthly",
      yearly: "Yearly",
      all: "All-time",
      range: "Date range",
      totalBudget: "Total Budget",
      bills: "Total Bills (count)",
      billAmount: "Bill amount",
      remainingBudget: "Remaining Budget",
      docs: "Office Documents",
      done: "Tasks Done",
      left: "Tasks Remaining",
      tenders: "Total Tenders",
      estimates: "Total Estimates",
      period: "Report period",
      paidIn: "Paid in this period",
      income: "Management income",
      expense: "Management expense",
      actualAll: "Actual expense (all)",
      pendingAll: "Expense (pending, all)",
      months: "Month-wise summary",
      budgetMonths: "Budget & expenditure at month end (cumulative)",
      rate: "Spend rate (%)",
      month: "Month",
      codewise: "Code-wise budget & expenditure",
      code: "Code",
      desc: "Description",
      billCount: "Bills (count)",
      note: "Budget figures (total and remaining) are not filtered by period.",
    },
    months: [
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
  },
};
const L = (lang) => (lang === "en" ? S.en : S.bn);

// তারিখ Settings-এর ফরম্যাটে (ডিফল্ট dd/mm/yyyy)
const fmtDate = (s, format) => prefs.formatDate(s, format);
const nowText = (format) => {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Dhaka",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  const hh = p.hour === "24" ? "00" : p.hour;
  return `${fmtDate(`${p.year}-${p.month}-${p.day}`, format)} ${hh}:${p.minute}`;
};
const stamp = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(
    new Date(),
  ); // yyyy-mm-dd

const sum = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);

// প্রিন্ট সেটিং: অফিসের তথ্য/লোগো দেখানো, স্বাক্ষরের ঘর, তারিখ ফরম্যাট
function header(settings, lang, extra = []) {
  const T = L(lang);
  const lines = [];
  const showHead = settings.printHeader !== false;
  if (showHead) {
    if (settings.officeName) lines.push(settings.officeName);
    const contact = [settings.address, settings.phone, settings.email]
      .filter(Boolean)
      .join(" | ");
    if (contact) lines.push(contact);
  }
  lines.push(...extra);
  const df = settings.dateFormat;
  return {
    lines,
    footerLeft: `${T.generated}: ${nowText(df)}${settings.officeName ? ` | ${settings.officeName}` : ""}`,
    pageWord: T.page,
    dateFormat: df,
    logo: showHead && settings.logo ? settings.logo : "",
    signatures: settings.printSignature ? T.sign : null,
  };
}
// PDF-এর দিক: Settings-এ portrait/landscape বেছে রাখলে সেটাই, নইলে টেবিল দেখে নিজে
const orient = (settings, auto) =>
  settings.printOrientation === "portrait"
    ? false
    : settings.printOrientation === "landscape"
      ? true
      : auto;

const typeOf = (f) =>
  f.type === "money"
    ? "money"
    : f.type === "date"
      ? "date"
      : f.type === "number"
        ? "int"
        : "text";
const weightOf = (f) =>
  f.type === "money"
    ? 1.3
    : f.type === "date"
      ? 1.05
      : f.type === "number"
        ? 0.55
        : f.type === "text"
          ? 1.8
          : f.name === "subject" ||
              f.name === "projectName" ||
              f.name === "tenderName" ||
              f.name === "description"
            ? 2.2
            : 1.3;

/** একটি সংগ্রহের তালিকা (বর্তমান খোঁজা/তারিখ ফিল্টারসহ)। rows আগেই decorate করা। */
function buildListSpec({ name, cfg, rows, settings, lang, query = {} }) {
  const T = L(lang);
  const lbl = (f) => f.label[lang === "en" ? "en" : "bn"];
  const title = lbl({ label: cfg.label });
  const filt = [];
  if (query.q) filt.push(`${T.search}: ${query.q}`);
  if (query.from)
    filt.push(`${T.from}: ${fmtDate(query.from, settings.dateFormat)}`);
  if (query.to) filt.push(`${T.to}: ${fmtDate(query.to, settings.dateFormat)}`);
  const extraLines = [];

  if (name === "budgets") {
    const f = (n) => cfg.fields.find((x) => x.name === n);
    const m = (key, label, w = 1.15) => ({
      key,
      label,
      type: "money",
      align: "right",
      w,
    });
    const columns = [
      {
        key: "institutionalCode",
        label: lbl(f("institutionalCode")),
        type: "text",
        w: 1,
      },
      {
        key: "operatingUnit",
        label: lbl(f("operatingUnit")),
        type: "text",
        w: 0.8,
      },
      {
        key: "fieldOfficeCode",
        label: lbl(f("fieldOfficeCode")),
        type: "text",
        w: 0.8,
      },
      {
        key: "economicCode",
        label: lbl(f("economicCode")),
        type: "text",
        w: 1.1,
      },
      { key: "description", label: lbl(f("description")), type: "text", w: 2 },
      m("budget", lbl(f("budget"))),
      m("revised", lbl(f("revised"))),
      m("distribution", lbl(f("distribution"))),
      m("withdrawal", lbl(f("withdrawal"))),
      m("_total", T.btotal),
      m("_pending", T.bpending),
      m("_actual", T.actual),
      m("_remaining", T.remaining),
      { key: "_rate", label: T.rate, type: "pct", align: "right", w: 1 },
      m("unapprovedDistribution", T.dist),
      m("unapprovedWithdrawal", T.wd),
    ];
    const totals = columns.map((c, i) => {
      if (i === 0) return T.total;
      if (c.type === "money") return sum(rows, c.key);
      if (c.key === "_rate") {
        const t = sum(rows, "_total");
        return t > 0 ? Math.round((sum(rows, "_actual") * 10000) / t) / 100 : 0;
      }
      return "";
    });
    return {
      title: `${title} ${T.unit}`,
      ...header(settings, lang, filt),
      landscape: orient(settings, true),
      emptyText: T.empty,
      sections: [
        {
          sheet: title,
          groups: [
            { label: "", span: 5 },
            { label: T.approved, span: 9 },
            { label: T.unapproved, span: 2 },
          ],
          columns,
          rows: rows.map((r) => columns.map((c) => r[c.key] ?? "")),
          totals: rows.length ? totals : null,
        },
      ],
    };
  }

  const fields = cfg.fields.filter((f) => !f.hidden);
  const columns = fields.map((f) => ({
    key: f.name,
    label: lbl(f),
    type: typeOf(f),
    align: f.type === "money" || f.type === "number" ? "right" : "left",
    w: weightOf(f),
  }));
  let rowsOut = rows.map((r) => columns.map((c) => r[c.key] ?? ""));

  if (name === "bills") {
    columns.push(
      { key: "_paid", label: T.paid, type: "money", align: "right", w: 1.2 },
      {
        key: "_pending",
        label: T.pending,
        type: "money",
        align: "right",
        w: 1.2,
      },
      { key: "_status", label: T.status, type: "text", w: 1 },
    );
    rowsOut = rows.map((r) =>
      columns.map((c) =>
        c.key === "_status"
          ? r.cancelled
            ? T.st.Cancelled
            : T.st[r._status] || r._status || ""
          : (r[c.key] ?? ""),
      ),
    );
    const live = rows.filter((r) => !r.cancelled);
    const totals = columns.map((c, i) =>
      i === 0
        ? `${T.total} (${T.exclCancelled})`
        : c.key === "amount"
          ? sum(live, "amount")
          : c.key === "_paid"
            ? sum(live, "_paid")
            : c.key === "_pending"
              ? sum(live, "_pending")
              : "",
    );
    return {
      title,
      ...header(settings, lang, filt),
      landscape: orient(settings, true),
      emptyText: T.empty,
      sections: [
        {
          sheet: title,
          columns,
          rows: rowsOut,
          totals: rows.length ? totals : null,
        },
      ],
    };
  }

  let totals = null;
  const moneyCols = columns.filter((c) => c.type === "money");
  if (name === "management") {
    const amt = rows.filter((r) => r.type === "Amount");
    extraLines.push(
      `${T.income}: ${formatTaka(
        sum(
          amt.filter((r) => r.flow === "Income"),
          "amount",
        ),
        { lakh: settings.lakh !== false },
      )} | ${T.expense}: ${formatTaka(
        sum(
          amt.filter((r) => r.flow === "Expense"),
          "amount",
        ),
        { lakh: settings.lakh !== false },
      )}`,
    );
  } else if (moneyCols.length && rows.length) {
    totals = columns.map((c, i) =>
      i === 0 ? T.total : c.type === "money" ? sum(rows, c.key) : "",
    );
  }
  return {
    title,
    ...header(settings, lang, [...filt, ...extraLines]),
    landscape: orient(settings, columns.length > 7),
    emptyText: T.empty,
    sections: [{ sheet: title, columns, rows: rowsOut, totals }],
  };
}

/** Reports: সারসংক্ষেপ, (বার্ষিক হলে) মাসভিত্তিক, কোডভিত্তিক। */
function buildReportSpec({ data, codes, settings, lang }) {
  const T = L(lang);
  const R = T.rep;
  const p = data.period;
  const periodText =
    p.type === "all"
      ? R.all
      : p.type === "range"
        ? `${R.range}: ${p.from ? fmtDate(p.from, settings.dateFormat) : "…"} – ${p.to ? fmtDate(p.to, settings.dateFormat) : "…"}`
        : p.type === "yearly"
        ? `${R.yearly}: ${p.year}`
        : `${R.monthly}: ${T.months[Number(p.month) - 1]} ${p.year}`;
  const c = data.cards;
  const x = data.extra;
  const money = (v) => ({ v, type: "money" });
  const int = (v) => ({ v, type: "int" });
  const summaryRows = [
    [R.period, periodText],
    ...(data.code ? [[R.code, data.code]] : []),
    [R.totalBudget, money(c.totalBudget)],
    [R.remainingBudget, money(c.remainingBudget)],
    [R.bills, int(c.totalBills.count)],
    [R.billAmount, money(c.totalBills.amount)],
    [R.paidIn, money(x.paidInPeriod)],
    [R.actualAll, money(x.actualAll)],
    [R.pendingAll, money(x.pendingAll)],
    [R.docs, int(c.documents)],
    [R.done, int(c.tasksDone)],
    [R.left, int(c.tasksRemaining)],
    [R.tenders, int(c.tenders)],
    [R.estimates, int(c.estimates)],
    [R.income, money(x.income)],
    [R.expense, money(x.expense)],
  ];
  const sections = [
    {
      heading: R.summary,
      sheet: R.summary,
      columns: [
        { label: R.item, type: "text", w: 3 },
        { label: R.value, type: "text", align: "right", w: 2 },
      ],
      rows: summaryRows,
    },
  ];

  if (data.months) {
    const cols = [
      { label: R.month, type: "text", w: 1.6 },
      { label: R.billCount, type: "int", align: "right", w: 1 },
      { label: R.billAmount, type: "money", align: "right", w: 1.5 },
      { label: R.paidIn, type: "money", align: "right", w: 1.5 },
      { label: R.income, type: "money", align: "right", w: 1.5 },
      { label: R.expense, type: "money", align: "right", w: 1.5 },
    ];
    sections.push({
      heading: R.months,
      sheet: R.months,
      columns: cols,
      rows: data.months.map((m) => [
        T.months[Number(m.month) - 1],
        m.billCount,
        m.billAmount,
        m.paid,
        m.income,
        m.expense,
      ]),
      totals: [
        T.total,
        sum(data.months, "billCount"),
        sum(data.months, "billAmount"),
        sum(data.months, "paid"),
        sum(data.months, "income"),
        sum(data.months, "expense"),
      ],
    });
  }

  if (data.budgetMonths) {
    const bcols = [
      { label: R.month, type: "text", w: 1.6 },
      { label: T.actual, type: "money", align: "right", w: 1.5 },
      { label: T.bpending, type: "money", align: "right", w: 1.5 },
      { label: T.remaining, type: "money", align: "right", w: 1.6 },
      { label: R.rate, type: "pct", align: "right", w: 1 },
    ];
    sections.push({
      heading: R.budgetMonths,
      sheet: R.budgetMonths.slice(0, 30),
      columns: bcols,
      rows: data.budgetMonths.map((m) => [
        T.months[Number(m.month) - 1],
        m.actual,
        m.pending,
        m.remaining,
        m.rate,
      ]),
      totals: null,
    });
  }

  const ccols = [
    { label: R.code, type: "text", w: 1.2 },
    { label: R.desc, type: "text", w: 2.4 },
    { label: T.btotal, type: "money", align: "right", w: 1.4 },
    { label: T.actual, type: "money", align: "right", w: 1.4 },
    { label: T.bpending, type: "money", align: "right", w: 1.4 },
    { label: T.remaining, type: "money", align: "right", w: 1.4 },
    { label: "%", type: "pct", align: "right", w: 0.8 },
  ];
  const tt = sum(codes, "_total");
  sections.push({
    heading: R.codewise,
    sheet: R.codewise,
    columns: ccols,
    rows: codes.map((b) => [
      b.economicCode,
      b.description || "",
      b._total,
      b._actual,
      b._pending,
      b._remaining,
      b._rate,
    ]),
    totals: codes.length
      ? [
          T.total,
          "",
          tt,
          sum(codes, "_actual"),
          sum(codes, "_pending"),
          sum(codes, "_remaining"),
          tt > 0 ? Math.round((sum(codes, "_actual") * 10000) / tt) / 100 : 0,
        ]
      : null,
  });
  return {
    title: `${R.title}: ${periodText}`,
    ...header(settings, lang, [R.note]),
    landscape: orient(settings, false),
    emptyText: T.empty,
    sections,
  };
}

/** PDF-এর জন্য সব ঘর লেখায় বদলায় (Excel আসল মান নেয়)। */
function toPdfSpec(spec, lakh = true) {
  const fmt = (col, raw) => {
    const o =
      raw && typeof raw === "object" && "v" in raw
        ? raw
        : { v: raw, type: col.type };
    const v = o.v;
    if (v === "" || v === undefined || v === null) return "";
    if (o.type === "money") return formatTaka(Math.round(v), { lakh });
    if (o.type === "pct") return Number(v).toFixed(2);
    if (o.type === "date") return fmtDate(String(v), spec.dateFormat);
    return String(v);
  };
  return {
    ...spec,
    sections: spec.sections.map((s) => ({
      ...s,
      rows: s.rows.map((r) => r.map((v, i) => fmt(s.columns[i], v))),
      totals: s.totals ? s.totals.map((v, i) => fmt(s.columns[i], v)) : null,
    })),
  };
}

module.exports = { buildListSpec, buildReportSpec, toPdfSpec, stamp, L };