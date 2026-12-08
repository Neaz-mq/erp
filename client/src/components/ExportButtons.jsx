import React, { useState } from "react";
import { api } from "../api.js";
import { useApp } from "../AppContext.jsx";

/**
 * Excel ও PDF ডাউনলোড বোতাম। বর্তমান খোঁজা/তারিখ ফিল্টার params-এ দিলে সেটা মেনে ফাইল হয়।
 * path: যেমন "/api/bills/export" বা "/api/reports/export"; base: ফাইলের নামের মাঝের অংশ।
 */
export default function ExportButtons({ path, params = {}, base, onError }) {
  const { t, lang } = useApp();
  const [busy, setBusy] = useState("");
  const go = async (format) => {
    setBusy(format);
    try {
      const qs = new URLSearchParams({ format, lang });
      Object.entries(params).forEach(([k, v]) => {
        if (v) qs.set(k, v);
      });
      const day = new Date().toISOString().slice(0, 10);
      await api.download(
        `${path}?${qs}`,
        `smart-office-${base}-${day}.${format}`,
      );
    } catch (e) {
      if (onError) onError(e.message);
    } finally {
      setBusy("");
    }
  };
  return (
    <>
      <button
        className="btn ghost"
        disabled={!!busy}
        onClick={() => go("xlsx")}
        title="Excel (.xlsx)"
      >
        {busy === "xlsx" ? "…" : "📊"} {t.exp.excel}
      </button>
      <button
        className="btn ghost"
        disabled={!!busy}
        onClick={() => go("pdf")}
        title="PDF (A4)"
      >
        {busy === "pdf" ? "…" : "📄"} {t.exp.pdf}
      </button>
    </>
  );
}
