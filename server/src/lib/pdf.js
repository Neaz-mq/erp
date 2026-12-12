"use strict";
// A4 PDF তৈরি। বাংলা যুক্তাক্ষর নির্ভুল রাখতে HarfBuzz দিয়ে লেখা শেপ করা হয় এবং
// প্রতিটি অক্ষরের আকৃতি (vector path) সরাসরি PDF-এ আঁকা হয়। তাই কোনো ফন্ট লাগে না, যেকোনো ডিভাইসে একই দেখায়।
// (অসুবিধা: PDF-এর লেখা নির্বাচন/কপি/খোঁজা যায় না।)
const fs = require("fs");
const path = require("path");
const PDFDocument = require("pdfkit");
const { logoBuffer } = require("./prefs");

const FONT_DIR = path.join(__dirname, "..", "..", "assets", "fonts");

let ready = null;
function init() {
  if (!ready) {
    // harfbuzzjs 0.4.x (CommonJS): require করলে WebAssembly-র promise আসে
    ready = require("harfbuzzjs").then((hb) => {
      const load = (file) => {
        const data = new Uint8Array(fs.readFileSync(path.join(FONT_DIR, file)));
        const blob = hb.createBlob(data);
        const face = hb.createFace(blob, 0);
        const font = hb.createFont(face);
        return { font, upem: face.upem, paths: new Map(), shapes: new Map() };
      };
      return {
        hb,
        f: {
          bn: load("bn-regular.ttf"),
          bnb: load("bn-bold.ttf"),
          la: load("latin-regular.ttf"),
          lab: load("latin-bold.ttf"),
        },
      };
    });
  }
  return ready;
}

// বাংলা ব্লক, দাঁড়ি (।) ও ZWJ/ZWNJ বাংলা ফন্টে; বাকি সব (ইংরেজি, সংখ্যা, চিহ্ন, স্পেস) Latin ফন্টে
const isBn = (cp) =>
  (cp >= 0x0980 && cp <= 0x09ff) ||
  cp === 0x0964 ||
  cp === 0x0965 ||
  cp === 0x200c ||
  cp === 0x200d;

function runsOf(text) {
  const runs = [];
  let cur = null;
  for (const ch of String(text)) {
    const kind = isBn(ch.codePointAt(0)) ? "bn" : "la";
    if (!cur || cur.kind !== kind) {
      cur = { kind, text: "" };
      runs.push(cur);
    }
    cur.text += ch;
  }
  return runs;
}

function shapeRun(ctx, kind, bold, text) {
  const F = ctx.f[kind === "bn" ? (bold ? "bnb" : "bn") : bold ? "lab" : "la"];
  let glyphs = F.shapes.get(text);
  if (!glyphs) {
    const b = ctx.hb.createBuffer();
    b.addText(text);
    b.guessSegmentProperties();
    ctx.hb.shape(F.font, b);
    // json(): [{ g: glyph id, ax: advance, dx, dy: offset }]
    glyphs = b
      .json()
      .map((g) => ({ gid: g.g, adv: g.ax, xo: g.dx || 0, yo: g.dy || 0 }));
    b.destroy();
    F.shapes.set(text, glyphs);
  }
  return { F, glyphs };
}

function widthOf(ctx, text, size, bold) {
  let w = 0;
  for (const r of runsOf(text)) {
    const { F, glyphs } = shapeRun(ctx, r.kind, bold, r.text);
    for (const g of glyphs) w += (g.adv * size) / F.upem;
  }
  return w;
}

function drawText(ctx, doc, text, x, baseline, size, bold, color) {
  doc.fillColor(color || "#000000");
  let cx = x;
  for (const r of runsOf(text)) {
    const { F, glyphs } = shapeRun(ctx, r.kind, bold, r.text);
    const k = size / F.upem;
    for (const g of glyphs) {
      let p = F.paths.get(g.gid);
      if (p === undefined) {
        p = F.font.glyphToPath(g.gid) || "";
        F.paths.set(g.gid, p);
      }
      if (p) {
        doc.save();
        doc.transform(k, 0, 0, -k, cx + g.xo * k, baseline - g.yo * k);
        doc.path(p).fill();
        doc.restore();
      }
      cx += g.adv * k;
    }
  }
  return cx - x;
}

const graphemes = (s) =>
  typeof Intl !== "undefined" && Intl.Segmenter
    ? Array.from(
        new Intl.Segmenter("bn", { granularity: "grapheme" }).segment(s),
        (x) => x.segment,
      )
    : Array.from(s);

function wrap(ctx, text, maxW, size, bold) {
  const lines = [];
  for (const para of String(text ?? "").split(/\r?\n/)) {
    let line = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const trial = line ? `${line} ${word}` : word;
      if (widthOf(ctx, trial, size, bold) <= maxW) {
        line = trial;
        continue;
      }
      if (line) {
        lines.push(line);
        line = "";
      }
      if (widthOf(ctx, word, size, bold) <= maxW) {
        line = word;
        continue;
      }
      let piece = "";
      for (const g of graphemes(word)) {
        if (piece && widthOf(ctx, piece + g, size, bold) > maxW) {
          lines.push(piece);
          piece = g;
        } else piece += g;
      }
      line = piece;
    }
    lines.push(line);
  }
  return lines.length ? lines : [""];
}

/**
 * spec: { title, lines: [string], landscape, sections: [{ heading, groups?, columns, rows, totals? }], footerLeft, pageWord }
 * কলাম: { label, w (ওজন), align }। সারির ঘর: আগে থেকে সাজানো লেখা (string)।
 */
async function renderPdf(spec) {
  const ctx = await init();
  const landscape = !!spec.landscape;
  const doc = new PDFDocument({
    size: "A4",
    layout: landscape ? "landscape" : "portrait",
    margin: 0,
    bufferPages: true,
    info: { Title: spec.title || "Report", Producer: "Smart Office ERP" },
  });
  const chunks = [];
  doc.on("data", (c) => chunks.push(c));
  const done = new Promise((resolve) =>
    doc.on("end", () => resolve(Buffer.concat(chunks))),
  );

  const PW = doc.page.width;
  const PH = doc.page.height;
  const M = 28;
  const usable = PW - 2 * M;
  const bottom = PH - M - 14;
  const fs0 = landscape ? 7.5 : 8.5;
  const pad = 3;
  const lh = (s) => s * 1.45;
  let y = M;

  const rule = (yy, x0, x1, c = "#94a3b8", w = 0.5) =>
    doc
      .save()
      .lineWidth(w)
      .strokeColor(c)
      .moveTo(x0, yy)
      .lineTo(x1, yy)
      .stroke()
      .restore();

  // শিরোনাম অংশ (শুধু প্রথম পাতায়)। লোগো থাকলে বাঁয়ে, লেখা তার ডানে।
  y += 2;
  const top = y;
  let tx = M;
  const LOGO = 46;
  const logo = logoBuffer(spec.logo);
  if (logo) {
    try {
      doc.image(logo, M, y, { fit: [LOGO, LOGO] });
      tx = M + LOGO + 10;
    } catch (e) {
      // ভাঙা বা অসমর্থিত ছবি হলে লোগো ছাড়াই PDF; কারণটা সার্ভারের লগে
      console.warn("PDF-এ লোগো আঁকা যায়নি:", e.message);
    }
  }
  const tw = usable - (tx - M);
  if (spec.title) {
    drawText(ctx, doc, spec.title, tx, y + 13, 14, true, "#0f2a4a");
    y += 22;
  }
  for (const l of spec.lines || []) {
    for (const ln of wrap(ctx, l, tw, 9, false)) {
      drawText(ctx, doc, ln, tx, y + 9, 9, false, "#475569");
      y += lh(9);
    }
  }
  if (tx > M) y = Math.max(y, top + LOGO);
  y += 4;
  rule(y, M, M + usable, "#0f2a4a", 1);
  y += 8;

  for (const sec of spec.sections) {
    const cols = sec.columns;
    // কলামের প্রস্থ: ওজন অনুযায়ী ভাগ, কিন্তু সংখ্যা কখনো ভাঙে না এবং কোনো শব্দ মাঝখানে কাটে না
    const total = cols.reduce((s, c) => s + (c.w || 1), 0);
    let widths = cols.map((c) => ((c.w || 1) / total) * usable);
    const need = cols.map((c, i) => {
      let m = 0;
      for (const w of String(c.label || "").split(/\s+/))
        m = Math.max(m, widthOf(ctx, w, fs0, true));
      if (c.align === "right") {
        for (const r of sec.rows)
          m = Math.max(m, widthOf(ctx, r[i] || "", fs0, false));
        if (sec.totals)
          m = Math.max(m, widthOf(ctx, sec.totals[i] || "", fs0, true));
      }
      // যে লেখায় ফাঁকা নেই (যেমন মেমো নম্বর) সেটা যেন ভেঙে দুই লাইনে না যায়
      if (c.align !== "right") {
        for (const r of sec.rows) {
          const t = String(r[i] === undefined || r[i] === null ? "" : r[i]);
          if (t && !/\s/.test(t))
            m = Math.max(m, Math.min(widthOf(ctx, t, fs0, false), 130));
        }
      }
      return m + 2 * pad + 1;
    });
    widths = widths.map((w, i) => Math.max(w, need[i]));
    const over = widths.reduce((a, b) => a + b, 0) - usable;
    if (over > 0) {
      const slack = widths.map((w, i) => w - need[i]);
      const ts = slack.reduce((a, b) => a + b, 0);
      if (ts >= over) widths = widths.map((w, i) => w - (slack[i] * over) / ts);
      else {
        const k = usable / widths.reduce((a, b) => a + b, 0);
        widths = widths.map((w) => w * k);
      }
    }
    const xs = [];
    widths.reduce((acc, w, i) => {
      xs[i] = acc;
      return acc + w;
    }, M);

    const cellX = (i, line, bold) => {
      const c = cols[i];
      if (c.align === "right")
        return xs[i] + widths[i] - pad - widthOf(ctx, line, fs0, bold);
      if (c.align === "center")
        return xs[i] + (widths[i] - widthOf(ctx, line, fs0, bold)) / 2;
      return xs[i] + pad;
    };
    // spill=true (মোট সারি): বাঁ-সারির লেখা পরের ফাঁকা ঘরগুলোর ওপর দিয়ে চলে যেতে পারে
    const rowBox = (cells, bold, spill) => {
      const lines = cells.map((t, i) => {
        let avail = widths[i];
        if (spill && cols[i].align !== "right" && t)
          for (let j = i + 1; j < cells.length && !cells[j]; j++)
            avail += widths[j];
        return wrap(ctx, t, avail - 2 * pad, fs0, bold);
      });
      const n = Math.max(1, ...lines.map((l) => l.length));
      return { lines, h: n * lh(fs0) + 2 * pad };
    };
    const drawRow = (box, bold, fill, color) => {
      if (fill) doc.save().rect(M, y, usable, box.h).fill(fill).restore();
      box.lines.forEach((ls, i) =>
        ls.forEach((ln, k) =>
          drawText(
            ctx,
            doc,
            ln,
            cellX(i, ln, bold),
            y + pad + lh(fs0) * (k + 0.78),
            fs0,
            bold,
            color,
          ),
        ),
      );
      y += box.h;
    };
    const headerBlock = () => {
      if (sec.groups) {
        let gi = 0;
        sec.groups.forEach((g) => {
          const x0 = xs[gi];
          const x1 = xs[gi + g.span - 1] + widths[gi + g.span - 1];
          if (g.label) {
            doc
              .save()
              .rect(x0, y, x1 - x0, lh(fs0) + 2 * pad)
              .fill("#dbe5f1")
              .restore();
            const w = widthOf(ctx, g.label, fs0, true);
            drawText(
              ctx,
              doc,
              g.label,
              x0 + (x1 - x0 - w) / 2,
              y + pad + lh(fs0) * 0.78,
              fs0,
              true,
              "#0f2a4a",
            );
            rule(y, x0, x1, "#ffffff", 0.8);
          }
          gi += g.span;
        });
        y += lh(fs0) + 2 * pad;
      }
      const box = rowBox(
        cols.map((c) => c.label),
        true,
      );
      drawRow(box, true, "#e8eef6", "#0f2a4a");
      rule(y, M, M + usable, "#64748b", 0.8);
    };

    const rowsBoxes = sec.rows.map((r) => rowBox(r, false));
    const totBox = sec.totals ? rowBox(sec.totals, true, true) : null;
    const firstH =
      (rowsBoxes[0] ? rowsBoxes[0].h : 0) +
      40 +
      (sec.heading ? 18 : 0) +
      (sec.groups ? lh(fs0) + 2 * pad : 0);
    // ছোট টেবিল দুই পাতায় না ভেঙে পুরোটা নতুন পাতায় যাবে
    const fullH =
      40 +
      (sec.heading ? 18 : 0) +
      (sec.groups ? lh(fs0) + 2 * pad : 0) +
      rowsBoxes.reduce((a, b) => a + b.h, 0) +
      (totBox ? totBox.h : 0);
    const fitsOnFreshPage = fullH <= (bottom - M) * 0.5; // শুধু ছোট টেবিল ভাঙবে না
    if (
      y + firstH > bottom ||
      (fitsOnFreshPage && y > M && y + fullH > bottom)
    ) {
      doc.addPage();
      y = M;
    }
    if (sec.heading) {
      drawText(ctx, doc, sec.heading, M, y + 10, 10.5, true, "#0f2a4a");
      y += 18;
    }
    headerBlock();

    rowsBoxes.forEach((box, ri) => {
      if (y + box.h > bottom) {
        doc.addPage();
        y = M;
        headerBlock();
      }
      drawRow(box, false, ri % 2 ? "#f6f8fb" : null, "#111827");
      rule(y, M, M + usable, "#e2e8f0", 0.4);
    });
    if (!rowsBoxes.length) {
      const e = rowBox([spec.emptyText || "—"], false);
      doc.save();
      drawText(
        ctx,
        doc,
        spec.emptyText || "—",
        M + pad,
        y + pad + lh(fs0) * 0.78,
        fs0,
        false,
        "#64748b",
      );
      doc.restore();
      y += e.h;
    }
    if (totBox) {
      if (y + totBox.h > bottom) {
        doc.addPage();
        y = M;
        headerBlock();
      }
      rule(y, M, M + usable, "#0f2a4a", 0.9);
      drawRow(totBox, true, "#eef2f7", "#0f2a4a");
      rule(y, M, M + usable, "#0f2a4a", 0.9);
    }
    y += 14;
  }

  // স্বাক্ষরের ঘর (Settings → Print Settings-এ চালু থাকলে), শেষ লেখার নিচে
  if (spec.signatures && spec.signatures.length) {
    const need = 56;
    if (y + need > bottom) {
      doc.addPage();
      y = M;
    }
    y += 34;
    const n = spec.signatures.length;
    const gap = 30;
    const w = (usable - gap * (n - 1)) / n;
    spec.signatures.forEach((label, i) => {
      const x = M + i * (w + gap);
      rule(y, x, x + w, "#334155", 0.7);
      drawText(
        ctx,
        doc,
        label,
        x + (w - widthOf(ctx, label, 8.5, false)) / 2,
        y + 12,
        8.5,
        false,
        "#334155",
      );
    });
    y += 18;
  }

  // প্রতি পাতার নিচে: তৈরির সময় ও পাতা নম্বর
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const fy = PH - M + 2;
    rule(fy - 6, M, M + usable, "#cbd5e1", 0.5);
    if (spec.footerLeft)
      drawText(ctx, doc, spec.footerLeft, M, fy + 6, 7.5, false, "#64748b");
    const pg = `${spec.pageWord || "Page"} ${i + 1} / ${range.count}`;
    drawText(
      ctx,
      doc,
      pg,
      M + usable - widthOf(ctx, pg, 7.5, false),
      fy + 6,
      7.5,
      false,
      "#64748b",
    );
  }
  doc.end();
  return done;
}

module.exports = { renderPdf };
