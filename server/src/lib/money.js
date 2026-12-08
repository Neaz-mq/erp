'use strict';
// টাকা সবসময় পয়সায় (পূর্ণসংখ্যা) রাখা হয়: ১০০.৫০ টাকা = ১০০৫০ পয়সা।
// দশমিক (float) ব্যবহার করলে 0.1 + 0.2 !== 0.3 ধরনের ছোট ভুল জমে যায়।

/** টাকা (সংখ্যা বা স্ট্রিং, যেমন "1,250.75") থেকে পয়সায় রূপান্তর। */
function toPaisa(taka) {
  if (typeof taka === 'number') {
    if (!Number.isFinite(taka)) throw new Error('অবৈধ টাকার পরিমাণ');
    taka = taka.toFixed(2);
  }
  const clean = String(taka).replace(/[,\s৳]/g, '');
  if (!/^-?\d+(\.\d{1,2})?$/.test(clean)) {
    throw new Error(`অবৈধ টাকার পরিমাণ: "${taka}" (সর্বোচ্চ ২ দশমিক ঘর)`);
  }
  const negative = clean.startsWith('-');
  const [whole, frac = ''] = clean.replace('-', '').split('.');
  const paisa = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(paisa)) throw new Error('টাকার পরিমাণ অতি বড়');
  return negative ? -paisa : paisa;
}

/** পয়সা থেকে টাকার স্ট্রিং, লাখ-কোটি কমাসহ (যেমন 125075 -> "1,250.75")। */
function formatTaka(paisa, { lakh = false } = {}) {
  if (!Number.isInteger(paisa)) throw new Error('পয়সা অবশ্যই পূর্ণসংখ্যা হতে হবে');
  const neg = paisa < 0;
  const abs = Math.abs(paisa);
  const whole = String(Math.floor(abs / 100));
  const frac = String(abs % 100).padStart(2, '0');
  let grouped;
  if (lakh && whole.length > 3) {
    const last3 = whole.slice(-3);
    const rest = whole.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
    grouped = `${rest},${last3}`;
  } else {
    grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }
  return `${neg ? '-' : ''}${grouped}.${frac}`;
}

module.exports = { toPaisa, formatTaka };
