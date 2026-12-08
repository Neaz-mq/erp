import React, { useEffect, useState } from "react";

// ব্রাউজারের নিজস্ব তারিখ-ঘর ভাষা/অঞ্চল অনুযায়ী mm/dd/yyyy দেখায়।
// এখানে সবসময় dd/mm/yyyy; ভেতরে মান থাকে "yyyy-mm-dd" (সার্ভারের সাথে একই)।
const toText = (iso) =>
  /^\d{4}-\d{2}-\d{2}$/.test(iso || "")
    ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`
    : "";

function toIso(txt) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(txt);
  if (!m) return "";
  const [, d, mo, y] = m;
  const dt = new Date(`${y}-${mo}-${d}T00:00:00Z`);
  if (
    Number.isNaN(dt.getTime()) ||
    dt.getUTCDate() !== Number(d) ||
    dt.getUTCMonth() + 1 !== Number(mo)
  )
    return "";
  return `${y}-${mo}-${d}`;
}

// শুধু সংখ্যা লিখলেই স্লাশ নিজে বসে: 28112026 → 28/11/2026
function mask(raw) {
  const digits = raw.replace(/\D/g, "").slice(0, 8);
  let out = digits.slice(0, 2);
  if (digits.length > 2) out += `/${digits.slice(2, 4)}`;
  if (digits.length > 4) out += `/${digits.slice(4)}`;
  return out;
}

export default function DateInput({ value, onChange, required, ...rest }) {
  const [text, setText] = useState(toText(value));
  useEffect(() => {
    if (toIso(text) !== (value || "")) setText(toText(value));
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const bad = text.length === 10 && !toIso(text);
  return (
    <input
      type="text"
      inputMode="numeric"
      placeholder="dd/mm/yyyy"
      maxLength={10}
      autoComplete="off"
      value={text}
      required={required}
      aria-invalid={bad || undefined}
      style={bad ? { borderColor: "var(--bad)" } : undefined}
      onChange={(e) => {
        const t = mask(e.target.value);
        setText(t);
        onChange(toIso(t));
      }}
      {...rest}
    />
  );
}
