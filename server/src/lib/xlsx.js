"use strict";
const ExcelJS = require("exceljs");
const { excelDateFmt } = require("./prefs");

// ভারতীয়/বাংলাদেশি লাখ-কোটি কমা (ধনাত্মক সংখ্যায়)। ঋণাত্মক সংখ্যা সাধারণ কমায় দেখায়।
const LAKH_FMT =
  "[>=10000000]##\\,##\\,##\\,##0.00;[>=100000]##\\,##\\,##0.00;##,##0.00";
const PLAIN_FMT = "#,##0.00";
const FONT = "Nirmala UI"; // Windows-এ বাংলা ও ইংরেজি দুটোই ঠিকমতো দেখায়

const sheetName = (s, used) => {
  let n =
    String(s || "Sheet")
      .replace(/[\\/*?:[\]]/g, " ")
      .trim()
      .slice(0, 31) || "Sheet";
  let k = 2;
  const base = n;
  while (used.has(n.toLowerCase())) n = `${base.slice(0, 28)} ${k++}`;
  used.add(n.toLowerCase());
  return n;
};

function cellOf(col, raw, lakh, dateFmt = "dd/mm/yyyy") {
  const c =
    raw && typeof raw === "object" && "v" in raw
      ? { ...col, type: raw.type || col.type, v: raw.v }
      : { ...col, v: raw };
  const v = c.v;
  if (v === "" || v === undefined || v === null) return { value: null };
  if (c.type === "money")
    return { value: Math.round(v) / 100, numFmt: lakh ? LAKH_FMT : PLAIN_FMT };
  if (c.type === "int") return { value: Number(v), numFmt: "0" };
  if (c.type === "pct") return { value: Number(v), numFmt: "0.00" };
  if (c.type === "date") {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return m
      ? {
          value: new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])),
          numFmt: dateFmt,
        }
      : { value: String(v) };
  }
  // শুধু অঙ্কের কোড (যেমন 3255101) সংখ্যা হিসেবে যায়, নইলে Excel সবুজ সতর্কতা দেখায়। শূন্য দিয়ে শুরু হলে লেখাই থাকে।
  if (/^[1-9]\d{0,14}$/.test(String(v)) && c.type === "text")
    return { value: Number(v), numFmt: "0" };
  return { value: String(v) };
}

const visLen = (v) => {
  if (v === null || v === undefined) return 0;
  const s = v instanceof Date ? "00/00/0000" : String(v);
  let n = 0;
  for (const ch of s) n += ch.charCodeAt(0) > 0x7f ? 1.5 : 1;
  return n;
};

async function renderXlsx(spec, { lakh = true, dateFormat } = {}) {
  const dateFmt = excelDateFmt(dateFormat);
  const wb = new ExcelJS.Workbook();
  wb.creator = "Smart Office ERP";
  wb.created = new Date();
  const used = new Set();
  const thin = { style: "thin", color: { argb: "FFB8C4D4" } };
  const border = { top: thin, bottom: thin, left: thin, right: thin };

  for (const sec of spec.sections) {
    const ws = wb.addWorksheet(
      sheetName(sec.sheet || sec.heading || spec.title, used),
      {
        pageSetup: {
          paperSize: 9,
          orientation: spec.landscape ? "landscape" : "portrait",
          fitToPage: true,
          fitToWidth: 1,
          fitToHeight: 0,
        },
      },
    );
    const n = sec.columns.length;
    let r = 1;
    const banner = (text, size, bold, color) => {
      if (!text) return;
      ws.mergeCells(r, 1, r, Math.max(n, 1));
      const c = ws.getCell(r, 1);
      c.value = text;
      c.font = { name: FONT, size, bold, color: { argb: color } };
      c.alignment = { vertical: "middle", wrapText: false };
      r += 1;
    };
    banner(spec.title, 14, true, "FF0F2A4A");
    if (sec.heading && sec.heading !== spec.title)
      banner(sec.heading, 11, true, "FF0F2A4A");
    (spec.lines || []).forEach((l) => banner(l, 10, false, "FF475569"));
    r += 1;

    if (sec.groups) {
      let ci = 1;
      sec.groups.forEach((g) => {
        if (g.label) {
          if (g.span > 1) ws.mergeCells(r, ci, r, ci + g.span - 1);
          const c = ws.getCell(r, ci);
          c.value = g.label;
          c.font = { name: FONT, bold: true, color: { argb: "FF0F2A4A" } };
          c.alignment = { horizontal: "center", vertical: "middle" };
          for (let k = ci; k < ci + g.span; k++) {
            ws.getCell(r, k).fill = {
              type: "pattern",
              pattern: "solid",
              fgColor: { argb: "FFDBE5F1" },
            };
            ws.getCell(r, k).border = border;
          }
        }
        ci += g.span;
      });
      r += 1;
    }

    const headerRow = r;
    sec.columns.forEach((col, i) => {
      const c = ws.getCell(r, i + 1);
      c.value = col.label;
      c.font = { name: FONT, bold: true, color: { argb: "FF0F2A4A" } };
      c.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE8EEF6" },
      };
      c.alignment = {
        horizontal: col.align === "right" ? "right" : "left",
        vertical: "middle",
        wrapText: true,
      };
      c.border = border;
    });
    r += 1;

    const widths = sec.columns.map((c) =>
      Math.min(
        60,
        Math.max(8, visLen(c.label) * (visLen(c.label) > 16 ? 0.6 : 1) + 2),
      ),
    );
    const put = (row, raw, bold, fill) => {
      raw.forEach((v, i) => {
        const col = sec.columns[i];
        const { value, numFmt } = cellOf(col, v, lakh, dateFmt);
        const c = ws.getCell(row, i + 1);
        c.value = value;
        if (numFmt) c.numFmt = numFmt;
        c.font = { name: FONT, bold };
        c.alignment = {
          horizontal:
            col.align === "right" || ["money", "int", "pct"].includes(col.type)
              ? "right"
              : "left",
          vertical: "top",
          wrapText: true,
        };
        c.border = border;
        if (fill)
          c.fill = {
            type: "pattern",
            pattern: "solid",
            fgColor: { argb: fill },
          };
        widths[i] = Math.min(
          60,
          Math.max(
            widths[i],
            visLen(
              value instanceof Date
                ? value
                : numFmt && typeof value === "number"
                  ? value.toFixed(2) + ",,,,"
                  : value,
            ) + 2,
          ),
        );
      });
    };
    sec.rows.forEach((row) => {
      put(r, row, false);
      r += 1;
    });
    if (sec.totals) {
      put(r, sec.totals, true, "FFEEF2F7");
      r += 1;
    }
    if (!sec.rows.length && spec.emptyText) {
      ws.getCell(r, 1).value = spec.emptyText;
      ws.getCell(r, 1).font = { name: FONT, italic: true };
    }

    widths.forEach((w, i) => {
      ws.getColumn(i + 1).width = w;
    });
    ws.views = [{ state: "frozen", ySplit: headerRow }];
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

module.exports = { renderXlsx };