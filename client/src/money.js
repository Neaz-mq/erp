// টাকা পয়সায় (পূর্ণসংখ্যা) আসে; দেখানোর সময় টাকায় বদলানো হয়।
export function fmt(paisa, lakh = true) {
  if (paisa === undefined || paisa === null || paisa === '') return '';
  const neg = paisa < 0;
  const abs = Math.abs(Math.round(paisa));
  const whole = String(Math.floor(abs / 100));
  const frac = String(abs % 100).padStart(2, '0');
  let g;
  if (lakh && whole.length > 3) {
    g = `${whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${whole.slice(-3)}`;
  } else {
    g = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  return `${neg ? '-' : ''}${g}.${frac}`;
}
// ফর্মে দেখানোর জন্য পয়সা → "1250.75" (০ হলে ফাঁকা)
export const toInput = (p) => (p ? (p / 100).toFixed(2).replace(/\.00$/, '') : '');
// "2026-11-22" → "22/11/2026" (Date Format সেটিং পরে যোগ হবে)
export const fmtDate = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s || '') ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : s || '');
