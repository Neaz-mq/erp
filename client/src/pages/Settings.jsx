import React, { useState } from "react";
import { api, setToken } from "../api.js";
import { useApp } from "../AppContext.jsx";
import { Toast } from "../components/ui.jsx";

export default function Settings() {
  const { t, lang, setLang, settings, reloadMeta } = useApp();
  const [form, setForm] = useState({
    officeName: settings.officeName || "",
    address: settings.address || "",
    phone: settings.phone || "",
    email: settings.email || "",
    budgetPolicy: settings.budgetPolicy || "warn",
    lakh: settings.lakh !== false,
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
  // অ্যাপের বাকি জায়গার মতো dd/mm/yyyy hh:mm
  const when = (iso) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return String(iso);
    const p = (n) => String(n).padStart(2, "0");
    return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
  };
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
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
