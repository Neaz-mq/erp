import React, { useEffect, useState } from "react";
import { api, setToken } from "../api.js";
import { useApp } from "../AppContext.jsx";
import { Toast } from "../components/ui.jsx";
import { DATE_FORMATS, fmtDate, fmtDateTime } from "../money.js";

const LOGO_MAX = 200 * 1024;
const IMPORTABLE = [
  "documents",
  "estimates",
  "tenders",
  "budgets",
  "bills",
  "management",
];

export default function Settings() {
  const { t, lang, setLang, settings, reloadMeta, collections } = useApp();
  const [form, setForm] = useState({
    officeName: settings.officeName || "",
    address: settings.address || "",
    phone: settings.phone || "",
    email: settings.email || "",
    budgetPolicy: settings.budgetPolicy || "warn",
    lakh: settings.lakh !== false,
    dateFormat: settings.dateFormat || "dd/mm/yyyy",
    logo: settings.logo || "",
    printOrientation: settings.printOrientation || "auto",
    printHeader: settings.printHeader !== false,
    printSignature: settings.printSignature === true,
  });
  const [toast, setToast] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  // ---- নিরাপত্তা: PIN চালু / বদল / বন্ধ ----
  const [pin, setPin] = useState({ current: "", next: "", again: "" });
  const [pinBusy, setPinBusy] = useState(false);
  const setP = (k, v) => setPin((p) => ({ ...p, [k]: v }));
  const pinOn = settings.pinEnabled === true;
  const fail = (text) => setToast({ kind: "error", text });
  const savePin = async (e) => {
    e.preventDefault();
    if (pin.next.length < 4) return fail(t.auth.short);
    if (pin.next !== pin.again) return fail(t.auth.mismatch);
    setPinBusy(true);
    try {
      const r = await api.put(
        "/api/auth/pin",
        pinOn
          ? { currentPin: pin.current, newPin: pin.next }
          : { newPin: pin.next },
      );
      setToken(r.token);
      setPin({ current: "", next: "", again: "" });
      await reloadMeta();
      setToast({ kind: "ok", text: t.auth.saved });
    } catch (err) {
      fail(err.message);
    }
    setPinBusy(false);
  };
  const removePin = async () => {
    if (!window.confirm(t.auth.confirmRemove)) return;
    setPinBusy(true);
    try {
      await api.post("/api/auth/pin/remove", { currentPin: pin.current });
      setToken("");
      setPin({ current: "", next: "", again: "" });
      await reloadMeta();
      setToast({ kind: "ok", text: t.auth.removed });
    } catch (err) {
      fail(err.message);
    }
    setPinBusy(false);
  };
  const [bkBusy, setBkBusy] = useState(false);
  const downloadBackup = async (withFiles) => {
    setBkBusy(true);
    try {
      const day = new Date().toISOString().slice(0, 10);
      await api.download(
        withFiles ? "/api/backup?files=1" : "/api/backup",
        `smart-office-erp-backup-${day}.${withFiles ? "zip" : "json"}`,
      );
      await reloadMeta();
    } catch (err) {
      fail(err.message);
    }
    setBkBusy(false);
  };
  const restoreFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!window.confirm(t.set.restoreConfirm(file.name))) return;
    setBkBusy(true);
    setToast({ kind: "ok", text: t.set.restoring });
    try {
      const r = await api.upload("/api/restore", file);
      const d = r.data;
      const n = Object.values(d.counts).reduce((a, b) => a + b, 0);
      setToast({ kind: "ok", text: t.set.restoreDone(n, d.files, d.skipped) });
      // সব পাতার ডেটা নতুন করে আনতে পাতা আবার লোড
      setTimeout(() => window.location.reload(), 2500);
    } catch (err) {
      fail(err.message);
      setBkBusy(false);
    }
  };
  // অ্যাপের বাকি জায়গার মতো (Settings-এর তারিখ ফরম্যাট) + hh:mm
  const when = (iso) => fmtDateTime(iso);

  // ---- লোগো: ছবি data URL হয়ে সেটিংসে যায় ("সংরক্ষণ" চাপলে) ----
  // বাছাই করা ছবি canvas-এ এঁকে সাধারণ PNG বানানো হয় (সর্বোচ্চ ২৫৬px)। কিছু PNG
  // (interlaced, বিশেষ ধরনের) PDF-এ আঁকা যায় না; এভাবে সব ছবিই PDF-এ ঠিক আসে, আকারও ছোট হয়।
  const pickLogo = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    if (!/^image\/(png|jpeg)$/.test(file.type)) return fail(t.set.logoBad);
    if (file.size > 5 * 1024 * 1024) return fail(t.set.logoBig);
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const MAX = 256;
      const k = Math.min(
        1,
        MAX / Math.max(img.naturalWidth, img.naturalHeight),
      );
      const w = Math.max(1, Math.round(img.naturalWidth * k));
      const h = Math.max(1, Math.round(img.naturalHeight * k));
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      cv.getContext("2d").drawImage(img, 0, 0, w, h);
      let data = cv.toDataURL("image/png");
      // খুব বিরল: PNG বড় হলে সাদা পটভূমিতে JPG
      if (data.length * 0.75 > LOGO_MAX) {
        const c2 = cv.getContext("2d");
        c2.globalCompositeOperation = "destination-over";
        c2.fillStyle = "#fff";
        c2.fillRect(0, 0, w, h);
        data = cv.toDataURL("image/jpeg", 0.9);
      }
      if (data.length * 0.75 > LOGO_MAX) return fail(t.set.logoBig);
      set("logo", data);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      fail(t.set.logoBad);
    };
    img.src = url;
  };

  // ---- ডেটা Import (Excel/CSV) ----
  const [impCol, setImpCol] = useState("budgets");
  const [impBusy, setImpBusy] = useState(false);
  const [impErrors, setImpErrors] = useState([]);
  const downloadTemplate = async () => {
    try {
      await api.download(
        `/api/import/${impCol}/template?lang=${lang}`,
        `smart-office-import-${impCol}.xlsx`,
      );
    } catch (err) {
      fail(err.message);
    }
  };
  const importFile = async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setImpBusy(true);
    setImpErrors([]);
    setToast({ kind: "ok", text: t.set.importing });
    try {
      const r = await api.upload(`/api/import/${impCol}`, file);
      const d = r.data;
      const extra = [
        ...(d.unknown && d.unknown.length
          ? [t.set.importUnknown(d.unknown.join(", "))]
          : []),
        ...(d.warnings || []),
      ];
      setImpErrors(extra);
      setToast({
        kind: extra.length ? "warn" : "ok",
        text: t.set.importDone(d.created),
      });
    } catch (err) {
      fail(err.message);
      setImpErrors((err.data && err.data.errors) || []);
    }
    setImpBusy(false);
  };

  // ---- Software Information ----
  const [info, setInfo] = useState(null);
  useEffect(() => {
    api
      .get("/api/system-info")
      .then((r) => setInfo(r.data))
      .catch(() => {});
  }, [settings.lastBackup]);
  const lb = settings.lastBackup;
  const lr = settings.lastRestore;

  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.put("/api/settings", form);
      await reloadMeta();
      setToast({ kind: "ok", text: t.set.saved });
    } catch (err) {
      setToast({ kind: "error", text: err.message });
    }
    setBusy(false);
  };

  return (
    <div className="page settings">
      <form onSubmit={save}>
        <section className="panel">
          <h2>{t.set.language}</h2>
          <div className="seg wide" role="group" aria-label={t.set.language}>
            <button
              type="button"
              className={lang === "bn" ? "on" : ""}
              onClick={() => setLang("bn")}
            >
              বাংলা
            </button>
            <button
              type="button"
              className={lang === "en" ? "on" : ""}
              onClick={() => setLang("en")}
            >
              English
            </button>
          </div>
        </section>

        <section className="panel">
          <h2>{t.set.office}</h2>
          <div className="form-grid">
            <label className="field">
              <span>{t.set.officeName}</span>
              <input
                value={form.officeName}
                onChange={(e) => set("officeName", e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t.set.phone}</span>
              <input
                value={form.phone}
                onChange={(e) => set("phone", e.target.value)}
              />
            </label>
            <label className="field full">
              <span>{t.set.address}</span>
              <input
                value={form.address}
                onChange={(e) => set("address", e.target.value)}
              />
            </label>
            <label className="field full">
              <span>{t.set.email}</span>
              <input
                type="email"
                value={form.email}
                onChange={(e) => set("email", e.target.value)}
              />
            </label>
          </div>
          <div className="logo-edit">
            <span className="field-title">{t.set.logo}</span>
            <div className="logo-row">
              <div className="logo-preview">
                {form.logo ? (
                  <img src={form.logo} alt={t.set.logo} />
                ) : (
                  <span aria-hidden="true">S</span>
                )}
              </div>
              <label className="btn ghost">
                ⬆ {t.set.logoPick}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={pickLogo}
                  style={{ display: "none" }}
                />
              </label>
              {form.logo && (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => set("logo", "")}
                >
                  ✕ {t.set.logoRemove}
                </button>
              )}
            </div>
            <p className="hint">{t.set.logoHint}</p>
          </div>
        </section>

        <section className="panel">
          <h2>{t.set.general}</h2>
          <div className="form-grid">
            <label className="field">
              <span>{t.set.dateFormat}</span>
              <select
                value={form.dateFormat}
                onChange={(e) => set("dateFormat", e.target.value)}
              >
                {DATE_FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f} ({fmtDate("2026-11-25", f)})
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>{t.set.currency}</span>
              <input value={t.set.currencyValue} readOnly disabled />
            </label>
          </div>
          <p className="hint">{t.set.dateFormatHint}</p>
        </section>

        <section className="panel">
          <h2>{t.set.print}</h2>
          <span className="field-title">{t.set.orientation}</span>
          <div className="radios">
            {["auto", "portrait", "landscape"].map((o) => (
              <label key={o} className="radio">
                <input
                  type="radio"
                  name="orientation"
                  checked={form.printOrientation === o}
                  onChange={() => set("printOrientation", o)}
                />{" "}
                {t.set[o]}
              </label>
            ))}
          </div>
          <label className="radio spaced">
            <input
              type="checkbox"
              checked={form.printHeader}
              onChange={(e) => set("printHeader", e.target.checked)}
            />{" "}
            {t.set.printHeader}
          </label>
          <label className="radio spaced">
            <input
              type="checkbox"
              checked={form.printSignature}
              onChange={(e) => set("printSignature", e.target.checked)}
            />{" "}
            {t.set.printSignature}
          </label>
          <p className="hint">{t.set.printHint}</p>
        </section>

        <section className="panel">
          <h2>{t.set.policy}</h2>
          <div className="radios">
            {["block", "warn", "allow"].map((p) => (
              <label key={p} className="radio">
                <input
                  type="radio"
                  name="policy"
                  checked={form.budgetPolicy === p}
                  onChange={() => set("budgetPolicy", p)}
                />{" "}
                {t.set[p]}
              </label>
            ))}
          </div>
          <label className="radio spaced">
            <input
              type="checkbox"
              checked={form.lakh}
              onChange={(e) => set("lakh", e.target.checked)}
            />{" "}
            {t.set.lakh}
          </label>
        </section>

        <div className="form-actions">
          <button className="btn primary" disabled={busy}>
            {t.save}
          </button>
        </div>
      </form>

      <section className="panel">
        <h2>{t.set.backup}</h2>
        <div className="form-actions" style={{ justifyContent: "flex-start" }}>
          <button
            type="button"
            className="btn primary"
            disabled={bkBusy}
            onClick={() => downloadBackup(true)}
          >
            ⬇ {t.set.backupZip}
          </button>
          <button
            type="button"
            className="btn ghost"
            disabled={bkBusy}
            onClick={() => downloadBackup(false)}
          >
            ⬇ {t.set.exportAll}
          </button>
        </div>
        <p className="hint">{t.set.backupNote}</p>
        <p className="hint">
          {t.set.lastBackup}:{" "}
          {lb
            ? `${when(lb.at)} (${lb.kind === "zip" ? "ZIP" : "JSON"}), ${t.set.backupSummary(lb.records, lb.files, lb.missing)}`
            : t.set.never}
        </p>
        <h3 style={{ margin: "22px 0 4px" }}>{t.set.restoreTitle}</h3>
        <p className="hint" style={{ marginTop: 0 }}>
          {t.set.restoreWarn}
        </p>
        <label className="btn ghost" style={{ display: "inline-block" }}>
          ⬆ {t.set.restorePick}
          <input
            type="file"
            accept=".zip,.json,application/zip,application/json"
            disabled={bkBusy}
            onChange={restoreFile}
            style={{ display: "none" }}
          />
        </label>
        <p className="hint">
          {t.set.lastRestore}:{" "}
          {lr
            ? `${when(lr.at)}, ${t.set.restoreDone(lr.records, lr.files, lr.skipped)}`
            : t.set.never}
        </p>
      </section>
      <section className="panel">
        <h2>{t.set.data}</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          {t.set.importHint}
        </p>
        <div className="import-row">
          <label className="field">
            <span>{t.set.importCol}</span>
            <select value={impCol} onChange={(e) => setImpCol(e.target.value)}>
              {IMPORTABLE.filter((n) => collections[n]).map((n) => (
                <option key={n} value={n}>
                  {collections[n].label[lang]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="btn ghost"
            onClick={downloadTemplate}
          >
            ⬇ {t.set.template}
          </button>
          <label className="btn primary">
            ⬆ {t.set.importPick}
            <input
              type="file"
              accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              disabled={impBusy}
              onChange={importFile}
              style={{ display: "none" }}
            />
          </label>
        </div>
        {impErrors.length > 0 && (
          <ul className="import-errors" role="alert">
            {impErrors.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        )}
        <p className="hint">{t.set.exportHint}</p>
      </section>

      <section className="panel">
        <h2>{t.auth.security}</h2>
        <p className="hint" style={{ marginTop: 0 }}>
          {pinOn ? t.auth.on : t.auth.off}
        </p>
        <form onSubmit={savePin}>
          <div className="form-grid">
            {pinOn && (
              <label className="field full">
                <span>{t.auth.current}</span>
                <input
                  type="password"
                  autoComplete="current-password"
                  value={pin.current}
                  onChange={(e) => setP("current", e.target.value)}
                />
              </label>
            )}
            <label className="field">
              <span>{t.auth.next}</span>
              <input
                type="password"
                autoComplete="new-password"
                value={pin.next}
                onChange={(e) => setP("next", e.target.value)}
              />
            </label>
            <label className="field">
              <span>{t.auth.again}</span>
              <input
                type="password"
                autoComplete="new-password"
                value={pin.again}
                onChange={(e) => setP("again", e.target.value)}
              />
            </label>
          </div>
          <div className="form-actions">
            {pinOn && (
              <button
                type="button"
                className="btn ghost"
                disabled={pinBusy || !pin.current}
                onClick={removePin}
              >
                {t.auth.remove}
              </button>
            )}
            <button className="btn primary" disabled={pinBusy || !pin.next}>
              {pinOn ? t.auth.change : t.auth.enable}
            </button>
          </div>
        </form>
        <p className="hint">{t.auth.forgot}</p>
      </section>

      <section className="panel">
        <h2>{t.set.info}</h2>
        <dl className="info-list">
          <dt>{t.appName}</dt>
          <dd>
            {t.set.appVersion}: {t.set.serverV}{" "}
            {(info && info.serverVersion) || "—"}, {t.set.clientV}{" "}
            {(info && info.clientVersion) || "—"}
          </dd>
          <dt>{t.set.database}</dt>
          <dd>
            {info
              ? info.database === "mongodb"
                ? t.set.mongodb
                : t.set.fileDb
              : "—"}
          </dd>
          <dt>{t.set.fileStorage}</dt>
          <dd>
            {info
              ? info.fileStorage === "cloudinary"
                ? t.set.cloudinary
                : t.set.off
              : "—"}
          </dd>
          <dt>{t.set.currency}</dt>
          <dd>BDT (৳)</dd>
          <dt>{t.set.lastBackup}</dt>
          <dd>{lb ? when(lb.at) : t.set.never}</dd>
        </dl>
      </section>
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
