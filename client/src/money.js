// টাকা পয়সায় (পূর্ণসংখ্যা) আসে; দেখানোর সময় টাকায় বদলানো হয়।
export function fmt(paisa, lakh = true) {
  if (paisa === undefined || paisa === null || paisa === "") return "";
  const neg = paisa < 0;
  const abs = Math.abs(Math.round(paisa));
  const whole = String(Math.floor(abs / 100));
  const frac = String(abs % 100).padStart(2, "0");
  let g;
  if (lakh && whole.length > 3) {
    g = `${whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",")},${whole.slice(-3)}`;
  } else {
    g = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  }
  return `${neg ? "-" : ""}${g}.${frac}`;
}
// ফর্মে দেখানোর জন্য পয়সা → "1250.75" (০ হলে ফাঁকা)
export const toInput = (p) =>
  p ? (p / 100).toFixed(2).replace(/\.00$/, "") : "";
// তারিখ দেখানো Settings-এর "তারিখ ফরম্যাট" অনুযায়ী (তারিখ লেখার ঘর সবসময় dd/mm/yyyy)।
// AppContext সেটিং লোড হলে setDateFormat ডাকে, তাই সব পাতা একই ফরম্যাট পায়।
export const DATE_FORMATS = ["dd/mm/yyyy", "dd-mm-yyyy", "yyyy-mm-dd"];
let dateFormat = "dd/mm/yyyy";
export const setDateFormat = (f) => {
  dateFormat = DATE_FORMATS.includes(f) ? f : "dd/mm/yyyy";
};
// "2026-11-22" → "22/11/2026" (বা বাছাই করা ফরম্যাটে)
export function fmtDate(s, format = dateFormat) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || "");
  if (!m) return s || "";
  const [, y, mo, d] = m;
  if (format === "yyyy-mm-dd") return `${y}-${mo}-${d}`;
  if (format === "dd-mm-yyyy") return `${d}-${mo}-${y}`;
  return `${d}/${mo}/${y}`;
}
// ISO সময় → তারিখ (ফরম্যাট অনুযায়ী) + hh:mm, ব্রাউজারের স্থানীয় সময়ে
export function fmtDateTime(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso || "");
  const p = (n) => String(n).padStart(2, "0");
  return `${fmtDate(`${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`)} ${p(d.getHours())}:${p(d.getMinutes())}`;
}
