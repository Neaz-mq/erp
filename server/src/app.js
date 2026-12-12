"use strict";
const path = require("path");
const fs = require("fs");
const express = require("express");
const cors = require("cors");
const { randomUUID } = require("crypto");
const { collections } = require("./config/collections");
const { validate } = require("./config/validate");
const { hooks, HttpError } = require("./routes/hooks");
const { summary, dashboard, loadAll } = require("./routes/reports");
const { billState, budgetSummary, totals } = require("./lib/calc");
const auth = require("./lib/auth");
const filesLib = require("./lib/files");
const backupLib = require("./lib/backup");
const { createLinkSigner } = require("./lib/filelink");
const exportsLib = require("./lib/exports");
const { renderPdf } = require("./lib/pdf");
const { renderXlsx } = require("./lib/xlsx");
const prefs = require("./lib/prefs");
const importer = require("./lib/importer");

// সংস্করণ package.json থেকে (Software Information-এ দেখানোর জন্য)
const readVersion = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")).version || "";
  } catch {
    return "";
  }
};
const SERVER_VERSION = readVersion(path.join(__dirname, "..", "package.json"));
const CLIENT_VERSION = readVersion(
  path.join(__dirname, "..", "..", "client", "package.json"),
);

const DEFAULT_SETTINGS = {
  officeName: "",
  address: "",
  phone: "",
  email: "",
  budgetPolicy: "warn",
  lakh: true,
  language: "bn",
  dateFormat: prefs.DEFAULT_DATE_FORMAT, // শুধু দেখানোর জায়গায়; তারিখ লেখার ঘর সবসময় dd/mm/yyyy
  logo: "", // data URL (PNG/JPEG)
  printOrientation: "auto", // PDF: auto | portrait | landscape
  printHeader: true, // PDF/প্রিন্টে অফিসের নাম-ঠিকানা-লোগো
  printSignature: false, // PDF-এর শেষে স্বাক্ষরের ঘর
};
const SETTING_KEYS = [
  "officeName",
  "address",
  "phone",
  "email",
  "budgetPolicy",
  "lakh",
  "language",
  "dateFormat",
  "logo",
  "printOrientation",
  "printHeader",
  "printSignature",
];

function createApp({ store, clientDist, files, linkTtlMs, storeKind } = {}) {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "1mb" }));

  const wrap = (fn) => (req, res, next) =>
    Promise.resolve(fn(req, res, next)).catch(next);

  // pinHash ও authSecret কখনো বাইরে যায় না (API, ব্যাকআপ কোথাওই না)
  const rawSettings = async () =>
    (await store.collection("settings").list())[0] || {};
  async function getSettings() {
    const { pinHash, authSecret, ...saved } = await rawSettings();
    return {
      ...DEFAULT_SETTINGS,
      ...saved,
      pinEnabled: !!pinHash,
      budgetPolicy:
        saved.budgetPolicy ||
        process.env.BUDGET_POLICY ||
        DEFAULT_SETTINGS.budgetPolicy,
    };
  }
  async function patchSettings(patch) {
    const c = store.collection("settings");
    const row = (await c.list())[0];
    if (row) await c.update(row.id, patch);
    else await c.create({ id: randomUUID(), ...patch });
  }

  // ---- লগইন (PIN/পাসওয়ার্ড)। PIN সেট না থাকলে সব আগের মতো খোলা ----
  const SESSION_MS = 7 * 24 * 3600 * 1000;
  const throttle = auth.createThrottle();
  const guard = async () => {
    const w = throttle.wait();
    if (w > 0)
      throw new HttpError(
        429,
        `অনেকবার ভুল হয়েছে। ${Math.ceil(w / 1000)} সেকেন্ড পরে আবার চেষ্টা করুন`,
        { retryAfter: Math.ceil(w / 1000) },
      );
  };
  const checkPin = async (raw, pin) => {
    await guard();
    if (await auth.verifyPin(pin, raw.pinHash)) {
      throttle.ok();
      return;
    }
    throttle.fail();
    throw new HttpError(401, "PIN সঠিক নয়");
  };

  app.use(
    "/api",
    wrap(async (req, res, next) => {
      if (
        req.path === "/health" ||
        req.path.startsWith("/auth/") ||
        req.path.startsWith("/files/") // সই-করা ছোট মেয়াদের ফাইল-লিংক, টোকেনই প্রমাণ
      )
        return next();
      const raw = await rawSettings();
      if (!raw.pinHash) return next();
      const token = String(req.headers.authorization || "").replace(
        /^Bearer /,
        "",
      );
      if (auth.verifyToken(raw.authSecret, token)) return next();
      res.status(401).json({ error: "লগইন করুন", code: "AUTH_REQUIRED" });
    }),
  );

  app.get(
    "/api/auth/status",
    wrap(async (req, res) => {
      const raw = await rawSettings();
      res.json({
        required: !!raw.pinHash,
        officeName: raw.officeName || "",
        language: raw.language || "bn",
        logo: raw.logo || "",
      });
    }),
  );
  app.post(
    "/api/auth/login",
    wrap(async (req, res) => {
      const raw = await rawSettings();
      if (!raw.pinHash) throw new HttpError(400, "কোনো PIN সেট করা নেই");
      await checkPin(raw, (req.body || {}).pin);
      res.json({ token: auth.signToken(raw.authSecret, SESSION_MS) });
    }),
  );
  // PIN চালু করা বা বদলানো। আগে থেকে PIN থাকলে লগইন করা অবস্থায় এবং বর্তমান PIN দিতে হবে।
  app.put(
    "/api/auth/pin",
    wrap(async (req, res) => {
      const { currentPin, newPin } = req.body || {};
      const raw = await rawSettings();
      if (raw.pinHash) {
        const token = String(req.headers.authorization || "").replace(
          /^Bearer /,
          "",
        );
        if (!auth.verifyToken(raw.authSecret, token))
          return res
            .status(401)
            .json({ error: "লগইন করুন", code: "AUTH_REQUIRED" });
        await checkPin(raw, currentPin);
      }
      if (!auth.validPin(newPin))
        throw new HttpError(400, "PIN কমপক্ষে ৪ অক্ষরের হতে হবে");
      const authSecret = auth.newSecret();
      await patchSettings({ pinHash: await auth.hashPin(newPin), authSecret });
      res.json({ ok: true, token: auth.signToken(authSecret, SESSION_MS) });
    }),
  );
  app.post(
    "/api/auth/pin/remove",
    wrap(async (req, res) => {
      const raw = await rawSettings();
      if (!raw.pinHash) throw new HttpError(400, "কোনো PIN সেট করা নেই");
      const token = String(req.headers.authorization || "").replace(
        /^Bearer /,
        "",
      );
      if (!auth.verifyToken(raw.authSecret, token))
        return res
          .status(401)
          .json({ error: "লগইন করুন", code: "AUTH_REQUIRED" });
      await checkPin(raw, (req.body || {}).currentPin);
      await patchSettings({ pinHash: "", authSecret: "" });
      res.json({ ok: true });
    }),
  );

  // ---- হিসাব-সহ সারি (Budget ও Bill-এ _ দিয়ে শুরু হওয়া ঘর হিসাব করা মান) ----
  // স্টোরেজের ভেতরের ref বাইরে যায় না (শুধু id, নাম, সাইজ, ধরন)
  const hideRef = (rows) =>
    rows.map((r) =>
      r.attachments
        ? { ...r, attachments: r.attachments.map(({ ref, ...a }) => a) }
        : r,
    );
  async function decorate(name, rows) {
    rows = hideRef(rows);
    if (name === "budgets") {
      const [bills, payments] = [
        await store.collection("bills").list(),
        await store.collection("payments").list(),
      ];
      return rows.map((b) => {
        const s = budgetSummary(b, bills, payments);
        return {
          ...b,
          _total: s.allocated,
          _pending: s.pending,
          _actual: s.actual,
          _remaining: s.remaining,
          _rate: s.spendRatePercent,
          _billCount: s.billCount,
        };
      });
    }
    if (name === "bills") {
      const payments = await store.collection("payments").list();
      return rows.map((b) => {
        const s = billState(b, payments);
        return { ...b, _paid: s.paid, _pending: s.pending, _status: s.status };
      });
    }
    return rows;
  }

  // ---- বিশেষ endpoint (সাধারণ /:col-এর আগে) ----
  app.get("/api/health", (req, res) => res.json({ ok: true }));
  app.get(
    "/api/meta",
    wrap(async (req, res) =>
      res.json({ collections, settings: await getSettings() }),
    ),
  );

  app.get(
    "/api/settings",
    wrap(async (req, res) => res.json({ data: await getSettings() })),
  );
  app.put(
    "/api/settings",
    wrap(async (req, res) => {
      const b = req.body || {};
      if (
        b.budgetPolicy &&
        !["block", "warn", "allow"].includes(b.budgetPolicy)
      )
        throw new HttpError(400, "বাজেট নীতি সঠিক নয়");
      if (b.language && !["bn", "en"].includes(b.language))
        throw new HttpError(400, "ভাষা সঠিক নয়");
      const bad = prefs.checkPrefs(b);
      if (bad) throw new HttpError(400, bad);
      const allowed = SETTING_KEYS;
      const patch = Object.fromEntries(
        allowed.filter((k) => b[k] !== undefined).map((k) => [k, b[k]]),
      );
      const c = store.collection("settings");
      const rows = await c.list();
      if (rows[0]) await c.update(rows[0].id, patch);
      else await c.create({ id: randomUUID(), ...patch });
      res.json({ data: await getSettings() });
    }),
  );

  async function sendExport(res, spec, format, base, lakh) {
    const day = exportsLib.stamp();
    if (format === "pdf") {
      const buf = await renderPdf(exportsLib.toPdfSpec(spec, lakh));
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="smart-office-${base}-${day}.pdf"`,
      );
      return res.send(buf);
    }
    if (format === "xlsx") {
      const buf = await renderXlsx(spec, { lakh, dateFormat: spec.dateFormat });
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="smart-office-${base}-${day}.xlsx"`,
      );
      return res.send(buf);
    }
    throw new HttpError(400, "format হতে হবে pdf অথবা xlsx");
  }

  app.get(
    "/api/reports/export",
    wrap(async (req, res) => {
      const settings = await getSettings();
      const lang =
        req.query.lang === "en"
          ? "en"
          : req.query.lang === "bn"
            ? "bn"
            : settings.language;
      const all = await loadAll(store);
      const data = summary(all, req.query);
      let codes = await decorate("budgets", all.budgets);
      if (data.code) codes = codes.filter((b) => b.economicCode === data.code);
      codes.sort((a, b) =>
        String(a.economicCode).localeCompare(
          String(b.economicCode),
          undefined,
          { numeric: true },
        ),
      );
      const spec = exportsLib.buildReportSpec({ data, codes, settings, lang });
      const pp = data.period;
      const base =
        pp.type === "range"
          ? `report-range${pp.from ? `-${pp.from}` : ""}${pp.to ? `_${pp.to}` : ""}`
          : `report-${pp.type}${pp.type === "all" ? "" : `-${pp.year}${pp.type === "monthly" ? `-${pp.month}` : ""}`}`;
      await sendExport(
        res,
        spec,
        req.query.format,
        base,
        settings.lakh !== false,
      );
    }),
  );

  // ---- Software Information (শুধু পড়ার জন্য) ----
  app.get(
    "/api/system-info",
    wrap(async (req, res) => {
      const s = await getSettings();
      const kind =
        storeKind ||
        (store.constructor && /mongo/i.test(store.constructor.name)
          ? "mongodb"
          : "file");
      res.json({
        data: {
          name: "Smart Office ERP",
          serverVersion: SERVER_VERSION,
          clientVersion: CLIENT_VERSION,
          database: /^mongo/i.test(kind) ? "mongodb" : "file",
          fileStorage: files ? "cloudinary" : "off",
          currency: "BDT (৳)",
          node: process.version,
          lastBackup: s.lastBackup || null,
          lastRestore: s.lastRestore || null,
        },
      });
    }),
  );

  // ---- ডেটা Import: Excel/CSV থেকে একসাথে অনেক রেকর্ড (সব ঠিক থাকলেই সংরক্ষণ, নইলে কিছুই না) ----
  const importable = (req, res, next) => {
    if (!importer.IMPORTABLE.includes(req.params.col))
      return res.status(404).json({ error: "এই সংগ্রহে Import করা যায় না" });
    next();
  };
  app.get(
    "/api/import/:col/template",
    importable,
    wrap(async (req, res) => {
      const lang = req.query.lang === "en" ? "en" : "bn";
      const buf = await importer.buildTemplate(req.params.col, lang);
      res.setHeader(
        "Content-Type",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      );
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="smart-office-import-${req.params.col}.xlsx"`,
      );
      res.send(buf);
    }),
  );
  app.post(
    "/api/import/:col",
    importable,
    express.raw({ type: () => true, limit: importer.MAX_BYTES }),
    wrap(async (req, res) => {
      const name = req.params.col;
      const cfg = collections[name];
      if (!Buffer.isBuffer(req.body) || !req.body.length)
        throw new HttpError(400, "ফাইলটি ফাঁকা");
      let parsed;
      try {
        parsed = await importer.parseImport(name, req.body);
      } catch (e) {
        throw new HttpError(400, e.message);
      }
      // ১ম ধাপ: সব সারি যাচাই
      const errors = [];
      const ready = [];
      for (const { line, body } of parsed.rows) {
        const { value, errors: er } = validate(cfg, body);
        // ফাইলে তারিখ dd/mm/yyyy-তে লেখা হয়, তাই বার্তাতেও সেটাই
        if (er.length)
          errors.push(
            `সারি ${line}: ${er.join("; ").replace(/\(YYYY-MM-DD\)/g, "(dd/mm/yyyy)")}`,
          );
        else ready.push({ line, value });
      }
      if (errors.length)
        throw new HttpError(
          400,
          `${errors.length}টি সারিতে ভুল আছে, কিছুই সংরক্ষণ হয়নি`,
          { errors: errors.slice(0, 50) },
        );
      // ২য় ধাপ: একে একে ব্যবসায়িক নিয়ম মেনে সংরক্ষণ; কোনোটায় আটকালে আগেরগুলো ফেরত নেওয়া
      const c = store.collection(name);
      const created = [];
      const warnings = [];
      const settings = await getSettings();
      try {
        for (const { line, value } of ready) {
          const id = randomUUID();
          let hook = {};
          try {
            hook =
              hooks[name] && hooks[name].beforeSave
                ? await hooks[name].beforeSave({
                    store,
                    id,
                    value,
                    existing: null,
                    settings,
                  })
                : {};
          } catch (e) {
            e.message = `সারি ${line}: ${e.message}`;
            throw e;
          }
          if (hook.warning) warnings.push(`সারি ${line}: ${hook.warning}`);
          const now = new Date().toISOString();
          const doc = {
            id,
            ...value,
            ...(hook.patch || {}),
            createdAt: now,
            updatedAt: now,
          };
          if (name === "bills") doc.cancelled = false;
          await c.create(doc);
          created.push(id);
        }
      } catch (e) {
        for (const id of created) await c.remove(id).catch(() => {});
        if (e instanceof HttpError)
          throw new HttpError(
            e.status,
            `${e.message}। কিছুই সংরক্ষণ হয়নি`,
            e.extra,
          );
        throw e;
      }
      res.status(201).json({
        data: { created: created.length, unknown: parsed.unknown, warnings },
      });
    }),
  );

  app.get(
    "/api/dashboard",
    wrap(async (req, res) =>
      res.json({ data: dashboard(await loadAll(store)) }),
    ),
  );
  app.get(
    "/api/reports/summary",
    wrap(async (req, res) =>
      res.json({ data: summary(await loadAll(store), req.query) }),
    ),
  );
  app.get(
    "/api/budgets/totals",
    wrap(async (req, res) => {
      const d = await loadAll(store);
      const { rows, ...sums } = totals(d.budgets, d.bills, d.payments);
      res.json({ data: sums });
    }),
  );

  // ---- ব্যাকআপ: JSON (শুধু ডেটা) অথবা ?files=1 দিলে ZIP (ডেটা + সংযুক্ত ফাইল) ----
  app.get(
    "/api/backup",
    wrap(async (req, res) => {
      const withFiles = req.query.files === "1";
      const { out, buffer, summary } = await backupLib.buildBackup({
        store,
        files,
        settings: await getSettings(),
        withFiles,
      });
      const day = out.exportedAt.slice(0, 10);
      await patchSettings({
        lastBackup: {
          at: out.exportedAt,
          kind: withFiles ? "zip" : "json",
          ...summary,
        },
      });
      if (withFiles) {
        res.setHeader("Content-Type", "application/zip");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="smart-office-erp-backup-${day}.zip"`,
        );
        return res.send(buffer);
      }
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="smart-office-erp-backup-${day}.json"`,
      );
      res.json(out);
    }),
  );

  // ---- Restore: ব্যাকআপ (ZIP বা JSON) থেকে সব ডেটা ফেরানো। আগের ডেটা মুছে যায় ----
  app.post(
    "/api/restore",
    express.raw({ type: () => true, limit: backupLib.MAX_RESTORE_BYTES }),
    wrap(async (req, res) => {
      const r = await backupLib.restoreBackup({
        store,
        files,
        buffer: req.body,
      });
      await patchSettings({
        lastRestore: {
          at: new Date().toISOString(),
          records: Object.values(r.counts).reduce((a, b) => a + b, 0),
          files: r.files,
          skipped: r.skipped,
        },
      });
      res.json({ data: r, settings: await getSettings() });
    }),
  );

  // ---- ফাইল সংযুক্তি (Admin নথি, Estimate, Tender, Bill, Management) ----
  // মেটাডেটা রেকর্ডের "attachments" তালিকায়, ফাইল নিজে স্টোরেজে (Cloudinary private)।
  const signer = createLinkSigner(
    linkTtlMs === undefined ? {} : { ttlMs: linkTtlMs },
  );
  // একটি সংযুক্ত ফাইল ব্রাউজারে পাঠায় (PDF/ছবি/লেখা সরাসরি খোলে, বাকিগুলো ডাউনলোড)
  async function sendAttachment(res, att, forceDownload) {
    if (!files)
      throw new HttpError(
        503,
        "ফাইল সংরক্ষণ চালু নেই (Cloudinary সেটিং দেখুন)",
      );
    let buf;
    try {
      buf = await files.get(att.ref);
    } catch {
      throw new HttpError(502, "ফাইল স্টোরেজ থেকে আনা যায়নি");
    }
    const inlineOk = /^(application\/pdf|image\/|text\/)/.test(att.mime);
    const dispo = forceDownload || !inlineOk ? "attachment" : "inline";
    res.setHeader("Content-Type", att.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader(
      "Content-Disposition",
      `${dispo}; filename*=UTF-8''${encodeURIComponent(att.name)}`,
    );
    res.send(buf);
  }
  const attachable = (req, res, next) => {
    if (
      !collections[req.params.col] ||
      !collections[req.params.col].attachments
    )
      return res
        .status(404)
        .json({ error: "এই সংগ্রহে ফাইল সংযুক্ত করা যায় না" });
    if (!files)
      return res
        .status(503)
        .json({ error: "ফাইল সংরক্ষণ চালু নেই (Cloudinary সেটিং দেখুন)" });
    next();
  };
  const MAX_FILES = 10;
  const safeName = (n) =>
    String(n || "file")
      .replace(/[\\/\r\n"]/g, "_")
      .slice(0, 120) || "file";

  app.post(
    "/api/:col/:id/attachments",
    attachable,
    express.raw({ type: () => true, limit: filesLib.MAX_BYTES + 1024 }),
    wrap(async (req, res) => {
      const { col, id } = req.params;
      const c = store.collection(col);
      const row = await c.get(id);
      if (!row) throw new HttpError(404, "রেকর্ড পাওয়া যায়নি");
      const name = safeName(req.query.name);
      const mime = filesLib.mimeFor(name);
      if (!mime)
        throw new HttpError(
          400,
          "এই ধরনের ফাইল নেওয়া হয় না (PDF, ছবি, Word, Excel, txt, csv চলবে)",
        );
      const buf = req.body;
      if (!Buffer.isBuffer(buf) || buf.length === 0)
        throw new HttpError(400, "ফাইলটি ফাঁকা");
      if (buf.length > filesLib.MAX_BYTES)
        throw new HttpError(413, "ফাইল ৫ MB-এর বেশি হতে পারবে না");
      const list = row.attachments || [];
      if (list.length >= MAX_FILES)
        throw new HttpError(
          409,
          `একটি রেকর্ডে সর্বোচ্চ ${MAX_FILES}টি ফাইল রাখা যায়`,
        );
      const fid = randomUUID();
      const ext = path.extname(name).toLowerCase();
      const { ref } = await files.put(`${col}/${id}/${fid}${ext}`, buf);
      const att = {
        id: fid,
        name,
        size: buf.length,
        mime,
        ref,
        uploadedAt: new Date().toISOString(),
      };
      try {
        await c.update(id, {
          attachments: [...list, att],
          updatedAt: new Date().toISOString(),
        });
      } catch (e) {
        await files.remove(ref).catch(() => {});
        throw e;
      }
      const { ref: _r, ...pub } = att;
      res.status(201).json({ data: pub });
    }),
  );

  app.get(
    "/api/:col/:id/attachments/:fid",
    attachable,
    wrap(async (req, res) => {
      const row = await store.collection(req.params.col).get(req.params.id);
      const att =
        row && (row.attachments || []).find((a) => a.id === req.params.fid);
      if (!att) throw new HttpError(404, "ফাইল পাওয়া যায়নি");
      await sendAttachment(res, att, req.query.download === "1");
    }),
  );

  // ফাইল খোলার ছোট মেয়াদের লিংক চাওয়া (লগইন লাগে)। লিংকের শেষে ফাইলের নাম থাকে।
  app.post(
    "/api/:col/:id/attachments/:fid/link",
    attachable,
    wrap(async (req, res) => {
      const row = await store.collection(req.params.col).get(req.params.id);
      const att =
        row && (row.attachments || []).find((a) => a.id === req.params.fid);
      if (!att) throw new HttpError(404, "ফাইল পাওয়া যায়নি");
      const token = signer.sign({
        col: req.params.col,
        id: row.id,
        fid: att.id,
      });
      res.json({
        data: {
          url: `/api/files/${token}/${encodeURIComponent(att.name)}`,
          expiresIn: Math.round(signer.ttlMs / 1000),
        },
      });
    }),
  );

  // লিংক দিয়ে ফাইল খোলা। টোকেন ঠিক ও মেয়াদ থাকলে লগইন ছাড়াই চলে; নামের অংশটা শুধু ট্যাবের নামের জন্য।
  app.get(
    "/api/files/:token/:name",
    wrap(async (req, res) => {
      const p = signer.verify(req.params.token);
      if (!p)
        throw new HttpError(
          403,
          "লিংকের মেয়াদ শেষ বা লিংক ভুল। অ্যাপ থেকে আবার ফাইল খুলুন",
        );
      if (!collections[p.col] || !collections[p.col].attachments)
        throw new HttpError(404, "ফাইল পাওয়া যায়নি");
      const row = await store.collection(p.col).get(p.id);
      const att = row && (row.attachments || []).find((a) => a.id === p.fid);
      if (!att) throw new HttpError(404, "ফাইল পাওয়া যায়নি");
      await sendAttachment(res, att, false);
    }),
  );

  app.delete(
    "/api/:col/:id/attachments/:fid",
    attachable,
    wrap(async (req, res) => {
      const c = store.collection(req.params.col);
      const row = await c.get(req.params.id);
      const att =
        row && (row.attachments || []).find((a) => a.id === req.params.fid);
      if (!att) throw new HttpError(404, "ফাইল পাওয়া যায়নি");
      await files.remove(att.ref).catch(() => {});
      await c.update(row.id, {
        attachments: row.attachments.filter((a) => a.id !== att.id),
        updatedAt: new Date().toISOString(),
      });
      res.json({ ok: true });
    }),
  );

  // ---- সাধারণ CRUD ----
  const known = (req, res, next) => {
    if (!collections[req.params.col])
      return res.status(404).json({ error: "এই নামে কোনো সংগ্রহ নেই" });
    req.cfg = collections[req.params.col];
    next();
  };

  // তালিকা: খোঁজা, তারিখ ফিল্টার, কলাম ফিল্টার ও সাজানো (স্ক্রিনের তালিকা ও export একই যুক্তি ব্যবহার করে)
  async function listRows(name, query) {
    const cfg = collections[name];
    const { q, from, to, lang, format, ...rest } = query;
    let rows = await store.collection(name).list();
    if (q) {
      const needle = String(q).toLowerCase();
      rows = rows.filter((r) =>
        cfg.search.some((k) =>
          String(r[k] ?? "")
            .toLowerCase()
            .includes(needle),
        ),
      );
    }
    if (cfg.dateField && (from || to)) {
      rows = rows.filter(
        (r) =>
          r[cfg.dateField] &&
          (!from || r[cfg.dateField] >= from) &&
          (!to || r[cfg.dateField] <= to),
      );
    }
    for (const [k, v] of Object.entries(rest)) {
      if (cfg.fields.some((f) => f.name === k))
        rows = rows.filter((r) => String(r[k] ?? "") === String(v));
    }
    rows = await decorate(name, rows);
    const df = cfg.dateField;
    rows.sort((a, b) => {
      if (name === "budgets")
        return String(a.economicCode).localeCompare(
          String(b.economicCode),
          undefined,
          { numeric: true },
        );
      if (name === "management") return (b.srNo || 0) - (a.srNo || 0);
      const ka = (df && a[df]) || a.createdAt || "";
      const kb = (df && b[df]) || b.createdAt || "";
      return ka < kb
        ? 1
        : ka > kb
          ? -1
          : (a.createdAt || "") < (b.createdAt || "")
            ? 1
            : -1;
    });
    return rows;
  }

  app.get(
    "/api/:col",
    known,
    wrap(async (req, res) => {
      res.json({ data: await listRows(req.params.col, req.query) });
    }),
  );

  // ---- Excel / PDF export (তালিকা)। বর্তমান খোঁজা ও তারিখ ফিল্টার মানা হয় ----
  app.get(
    "/api/:col/export",
    known,
    wrap(async (req, res) => {
      const name = req.params.col;
      const settings = await getSettings();
      const lang =
        req.query.lang === "en"
          ? "en"
          : req.query.lang === "bn"
            ? "bn"
            : settings.language;
      const rows = await listRows(name, {
        q: req.query.q,
        from: req.query.from,
        to: req.query.to,
      });
      const spec = exportsLib.buildListSpec({
        name,
        cfg: req.cfg,
        rows,
        settings,
        lang,
        query: req.query,
      });
      await sendExport(
        res,
        spec,
        req.query.format,
        name,
        settings.lakh !== false,
      );
    }),
  );

  app.get(
    "/api/:col/:id",
    known,
    wrap(async (req, res) => {
      const row = await store.collection(req.params.col).get(req.params.id);
      if (!row) return res.status(404).json({ error: "রেকর্ড পাওয়া যায়নি" });
      res.json({ data: (await decorate(req.params.col, [row]))[0] });
    }),
  );

  app.post(
    "/api/:col",
    known,
    wrap(async (req, res) => {
      const name = req.params.col;
      const { value, errors } = validate(req.cfg, req.body || {});
      if (errors.length)
        throw new HttpError(400, errors.join("; "), { errors });
      const id = randomUUID();
      const hook =
        hooks[name] && hooks[name].beforeSave
          ? await hooks[name].beforeSave({
              store,
              id,
              value,
              existing: null,
              settings: await getSettings(),
            })
          : {};
      const now = new Date().toISOString();
      const doc = {
        id,
        ...value,
        ...(hook.patch || {}),
        createdAt: now,
        updatedAt: now,
      };
      if (name === "bills") doc.cancelled = false;
      await store.collection(name).create(doc);
      res.status(201).json({
        data: (await decorate(name, [doc]))[0],
        warning: hook.warning,
      });
    }),
  );

  app.put(
    "/api/:col/:id",
    known,
    wrap(async (req, res) => {
      const name = req.params.col;
      const c = store.collection(name);
      const existing = await c.get(req.params.id);
      if (!existing) throw new HttpError(404, "রেকর্ড পাওয়া যায়নি");
      const { value, errors } = validate(req.cfg, req.body || {}, {
        partial: true,
      });
      if (errors.length)
        throw new HttpError(400, errors.join("; "), { errors });
      const hook =
        hooks[name] && hooks[name].beforeSave
          ? await hooks[name].beforeSave({
              store,
              id: existing.id,
              value,
              existing,
              settings: await getSettings(),
            })
          : {};
      const updated = await c.update(existing.id, {
        ...value,
        ...(hook.patch || {}),
        updatedAt: new Date().toISOString(),
      });
      res.json({
        data: (await decorate(name, [updated]))[0],
        warning: hook.warning,
      });
    }),
  );

  app.delete(
    "/api/:col/:id",
    known,
    wrap(async (req, res) => {
      const name = req.params.col;
      const c = store.collection(name);
      const existing = await c.get(req.params.id);
      if (!existing) throw new HttpError(404, "রেকর্ড পাওয়া যায়নি");
      if (hooks[name] && hooks[name].beforeDelete)
        await hooks[name].beforeDelete({ store, existing });
      await c.remove(existing.id);
      if (files && existing.attachments)
        for (const a of existing.attachments)
          await files.remove(a.ref).catch(() => {});
      res.json({ ok: true });
    }),
  );

  // ---- বিল্ড করা ক্লায়েন্ট একই সার্ভার থেকে দেওয়া (এক কমান্ডে চালানোর জন্য) ----
  if (clientDist && fs.existsSync(path.join(clientDist, "index.html"))) {
    app.use(express.static(clientDist));
    app.get(/^(?!\/api).*/, (req, res) =>
      res.sendFile(path.join(clientDist, "index.html")),
    );
  }

  app.use("/api", (req, res) =>
    res.status(404).json({ error: "পথ পাওয়া যায়নি" }),
  );
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError)
      return res.status(err.status).json({ error: err.message, ...err.extra });
    if (err.type === "entity.parse.failed")
      return res.status(400).json({ error: "অনুরোধের JSON সঠিক নয়" });
    console.error(err);
    res.status(500).json({ error: "সার্ভারে সমস্যা হয়েছে" });
  });
  return app;
}
module.exports = { createApp };
