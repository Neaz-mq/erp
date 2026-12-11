"use strict";
// Excel (.xlsx) বা CSV থেকে একসাথে অনেক রেকর্ড ঢোকানো (Settings → ডেটা Import)।
// প্রথম সারিতে কলামের নাম (বাংলা লেবেল, English লেবেল বা ফিল্ডের নাম, যেকোনোটা চলবে)।
// টাকা "টাকায়" লেখা হয় (পয়সায় নয়); তারিখ dd/mm/yyyy, dd-mm-yyyy, yyyy-mm-dd বা Excel-এর তারিখ ঘর।
const ExcelJS = require("exceljs");
const { collections } = require("../config/collections");

// পেমেন্ট আলাদা করে ঢোকানো যায় না (কোন বিলের, সেটা অ্যাপের ভেতর থেকেই ঠিক হয়)
const IMPORTABLE = [
  "documents",
  "estimates",
  "tenders",
  "budgets",
  "bills",
  "management",
];
const MAX_ROWS = 2000;
const MAX_BYTES = 5 * 1024 * 1024;

const fieldsOf = (name) =>
  collections[name].fields.filter((f) => !f.hidden && !f.readOnly);

const norm = (s) =>
  String(s || "")
    .replace(/\*/g, "")
    .trim()
    .toLowerCase();

/** ডাউনলোডের জন্য খালি টেমপ্লেট: প্রথম শিটে কলাম, দ্বিতীয় শিটে নির্দেশনা */
async function buildTemplate(name, lang = "bn") {
  const L = lang === "en" ? "en" : "bn";
  const fields = fieldsOf(name);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Smart Office ERP";
  const ws = wb.addWorksheet(collections[name].label.en.slice(0, 31));
  ws.addRow(fields.map((f) => f.label[L] + (f.required ? " *" : "")));
  ws.getRow(1).font = { bold: true };
  fields.forEach((f, i) => {
    ws.getColumn(i + 1).width = Math.max(14, f.label[L].length + 6);
  });
  const help = wb.addWorksheet(L === "en" ? "Instructions" : "নির্দেশনা");
  help.addRow(
    L === "en"
      ? ["Column", "Required", "How to write"]
      : ["কলাম", "আবশ্যক", "কীভাবে লিখবেন"],
  );
  help.getRow(1).font = { bold: true };
  const how = (f) => {
    if (f.type === "date")
      return L === "en"
        ? "Date: dd/mm/yyyy (e.g. 25/11/2026)"
        : "তারিখ: dd/mm/yyyy (যেমন 25/11/2026)";
    if (f.type === "money")
      return L === "en"
        ? "Amount in Taka (e.g. 85000 or 85000.50)"
        : "টাকায় পরিমাণ (যেমন 85000 বা 85000.50)";
    if (f.type === "enum")
      return `${L === "en" ? "One of" : "এর একটি"}: ${f.options.join(", ")}`;
    if (f.ref === "budgets")
      return L === "en"
        ? "An economic code that already exists in Budget"
        : "Budget-এ আগে থেকে আছে এমন অর্থনৈতিক কোড";
    return L === "en" ? "Text" : "লেখা";
  };
  fields.forEach((f) =>
    help.addRow([
      f.label[L],
      f.required ? (L === "en" ? "Yes" : "হ্যাঁ") : "",
      how(f),
    ]),
  );
  help.getColumn(1).width = 30;
  help.getColumn(2).width = 10;
  help.getColumn(3).width = 70;
  return Buffer.from(await wb.xlsx.writeBuffer());
}

// সাধারণ CSV পড়া (উদ্ধৃতিচিহ্ন ও কমা-সহ ঘর চলে)
function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (q) {
      if (ch === '"' && s[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

// Excel ঘরের মান → সাধারণ মান
function plain(v) {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v;
  if (typeof v === "object") {
    if ("result" in v) return plain(v.result);
    if (Array.isArray(v.richText))
      return v.richText.map((r) => r.text).join("");
    if ("text" in v) return String(v.text);
    return "";
  }
  return v;
}

async function readRows(buffer) {
  const isZip = buffer.length > 3 && buffer[0] === 0x50 && buffer[1] === 0x4b;
  if (!isZip) return parseCsv(buffer.toString("utf8"));
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer);
  const ws = wb.worksheets[0];
  if (!ws) return [];
  const out = [];
  ws.eachRow({ includeEmpty: true }, (r, n) => {
    const vals = [];
    for (let c = 1; c <= ws.columnCount; c++)
      vals.push(plain(r.getCell(c).value));
    out[n - 1] = vals;
  });
  for (let i = 0; i < out.length; i++) if (!out[i]) out[i] = [];
  return out;
}

const pad = (n) => String(n).padStart(2, "0");
function toIsoDate(v) {
  if (v instanceof Date)
    return `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
  const s = String(v).trim();
  let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;
  m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  return s; // যাচাইয়ে ভুল ধরা পড়বে
}

function convert(f, v) {
  if (v === "" || v === null || v === undefined) return "";
  if (f.type === "date") return toIsoDate(v);
  if (f.type === "money") {
    if (typeof v === "number") return String(v);
    return String(v).replace(/[,\s৳]/g, "");
  }
  if (f.type === "enum") {
    const hit = f.options.find((o) => norm(o) === norm(v));
    return hit || String(v).trim();
  }
  if (v instanceof Date) return toIsoDate(v);
  return String(v).trim();
}

/**
 * ফাইল পড়ে { rows: [{ line, body }], unknown: [অচেনা কলাম] } ফেরত দেয়।
 * ভুল হলে Error (বাংলা বার্তা)।
 */
async function parseImport(name, buffer) {
  let table;
  try {
    table = await readRows(buffer);
  } catch {
    throw new Error("ফাইলটি পড়া যায়নি। Excel (.xlsx) অথবা CSV দিন");
  }
  const header = (table[0] || []).map((h) => norm(plain(h)));
  const fields = fieldsOf(name);
  const map = header.map((h) =>
    h
      ? fields.find(
          (f) =>
            norm(f.name) === h ||
            norm(f.label.bn) === h ||
            norm(f.label.en) === h,
        ) || null
      : null,
  );
  if (!map.some(Boolean))
    throw new Error(
      "প্রথম সারিতে কোনো চেনা কলামের নাম পাওয়া যায়নি। টেমপ্লেট ডাউনলোড করে সেটাতে লিখুন",
    );
  const unknown = header.filter((h, i) => h && !map[i]);
  const rows = [];
  for (let i = 1; i < table.length; i++) {
    const r = table[i] || [];
    if (r.every((v) => plain(v) === "" || plain(v) === null)) continue;
    const body = {};
    map.forEach((f, c) => {
      if (f) body[f.name] = convert(f, plain(r[c]));
    });
    rows.push({ line: i + 1, body });
  }
  if (!rows.length) throw new Error("ফাইলে কোনো তথ্যের সারি নেই");
  if (rows.length > MAX_ROWS)
    throw new Error(`একবারে সর্বোচ্চ ${MAX_ROWS}টি সারি ঢোকানো যায়`);
  return { rows, unknown };
}

module.exports = {
  IMPORTABLE,
  MAX_BYTES,
  buildTemplate,
  parseImport,
  parseCsv,
};
