import React, { useRef, useState } from "react";
import { api } from "../api.js";
import { useApp } from "../AppContext.jsx";

export const MAX_BYTES = 5 * 1024 * 1024;
const OK_EXT = /\.(pdf|jpe?g|png|webp|gif|docx?|xlsx?|txt|csv)$/i;
const kb = (n) =>
  n >= 1024 * 1024
    ? `${(n / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(n / 1024))} KB`;

// নির্বাচিত ফাইল আগেই যাচাই (সাইজ ও ধরন); ভুল হলে বার্তা ফেরত দেয়
export function checkFile(file, t) {
  if (!OK_EXT.test(file.name)) return `${file.name}: ${t.attach.badType}`;
  if (file.size > MAX_BYTES) return `${file.name}: ${t.attach.tooBig}`;
  if (file.size === 0) return `${file.name}: ফাঁকা`;
  return "";
}

/**
 * ফাইল সংযুক্তির অংশ।
 * - col/recordId থাকলে (বিদ্যমান রেকর্ড): সাথে সাথে আপলোড/মোছা হয়।
 * - recordId না থাকলে (নতুন রেকর্ড): ফাইলগুলো pending-এ জমে, রেকর্ড সংরক্ষণের পর DataPage আপলোড করে।
 * readOnly=true হলে শুধু খোলা ও ডাউনলোড।
 */
export default function Attachments({
  col,
  recordId,
  items = [],
  onItemsChange,
  pending = [],
  setPending,
  readOnly = false,
}) {
  const { t } = useApp();
  const input = useRef(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const base = recordId ? `/api/${col}/${recordId}/attachments` : "";

  const pick = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    setErr("");
    const bad = files.map((f) => checkFile(f, t)).filter(Boolean);
    if (bad.length) return setErr(bad.join("; "));
    if (!recordId) return setPending([...pending, ...files]);
    setBusy(true);
    let next = items;
    for (const f of files) {
      try {
        const r = await api.upload(base, f);
        next = [...next, r.data];
        onItemsChange(next);
      } catch (ex) {
        setErr(`${f.name}: ${ex.message}`);
        break;
      }
    }
    setBusy(false);
  };

  const guard = async (fn) => {
    setErr("");
    try {
      await fn();
    } catch (ex) {
      setErr(ex.message);
    }
  };
  const remove = (a) =>
    guard(async () => {
      if (!window.confirm(t.attach.confirmRemove)) return;
      await api.del(`${base}/${a.id}`);
      onItemsChange(items.filter((x) => x.id !== a.id));
    });

  const empty = items.length === 0 && pending.length === 0;
  return (
    <div className="attach full">
      <div className="attach-head">
        <b>{t.attach.title}</b>
        {!readOnly && (
          <>
            <button
              type="button"
              className="btn ghost small"
              disabled={busy}
              onClick={() => input.current && input.current.click()}
            >
              ＋ {t.attach.add}
            </button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              accept=".pdf,.jpg,.jpeg,.png,.webp,.gif,.doc,.docx,.xls,.xlsx,.txt,.csv"
              onChange={pick}
            />
          </>
        )}
      </div>
      {empty && <div className="attach-empty">{t.attach.none}</div>}
      <ul className="attach-list">
        {items.map((a) => (
          <li key={a.id}>
            <span className="attach-name" title={a.name}>
              📎 {a.name}
            </span>
            <span className="attach-size">{kb(a.size)}</span>
            <button
              type="button"
              className="link"
              onClick={() => guard(() => api.openFile(`${base}/${a.id}`))}
            >
              {t.attach.open}
            </button>
            <button
              type="button"
              className="link"
              onClick={() =>
                guard(() => api.download(`${base}/${a.id}?download=1`, a.name))
              }
            >
              {t.attach.download}
            </button>
            {!readOnly && (
              <button
                type="button"
                className="link danger"
                onClick={() => remove(a)}
              >
                {t.attach.remove}
              </button>
            )}
          </li>
        ))}
        {pending.map((f, i) => (
          <li key={`p${i}`} className="pending">
            <span className="attach-name" title={f.name}>
              📎 {f.name}
            </span>
            <span className="attach-size">{kb(f.size)}</span>
            <button
              type="button"
              className="link danger"
              onClick={() => setPending(pending.filter((_, j) => j !== i))}
            >
              {t.attach.remove}
            </button>
          </li>
        ))}
      </ul>
      {!readOnly && !recordId && pending.length > 0 && (
        <div className="attach-hint">{t.attach.later}</div>
      )}
      {!readOnly && <div className="attach-hint">{t.attach.hint}</div>}
      {err && (
        <div className="form-error" role="alert">
          {err}
        </div>
      )}
    </div>
  );
}
