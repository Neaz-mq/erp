'use strict';
const { toPaisa } = require('../lib/money');

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isEmpty = (v) => v === undefined || v === null || v === '';

/**
 * body যাচাই করে পরিষ্কার মান বের করে। money ফিল্ড টাকা থেকে পয়সায় যায়।
 * partial=true হলে (সম্পাদনা) শুধু পাঠানো ফিল্ড যাচাই হয়।
 */
function validate(config, body, { partial = false } = {}) {
  const value = {};
  const errors = [];
  for (const f of config.fields) {
    if (f.readOnly) continue;
    const raw = body[f.name];
    if (raw === undefined && partial) continue;
    const label = f.label.bn;
    if (isEmpty(raw)) {
      if (f.required) errors.push(`${label} দিতে হবে`);
      else if (f.type === 'money') value[f.name] = 0;
      else if (f.type === 'boolean') value[f.name] = false;
      else value[f.name] = '';
      continue;
    }
    switch (f.type) {
      case 'money':
        try {
          const p = toPaisa(raw);
          if (p < 0) errors.push(`${label} ঋণাত্মক হতে পারবে না`);
          else if (f.positive && p === 0) errors.push(`${label} ০-র চেয়ে বেশি হতে হবে`);
          else value[f.name] = p;
        } catch (e) { errors.push(`${label}: ${e.message}`); }
        break;
      case 'date':
        if (!DATE_RE.test(String(raw)) || Number.isNaN(Date.parse(raw))) errors.push(`${label} সঠিক তারিখ নয় (YYYY-MM-DD)`);
        else value[f.name] = String(raw);
        break;
      case 'enum':
        if (!f.options.includes(raw)) errors.push(`${label}-এর মান সঠিক নয়`);
        else value[f.name] = raw;
        break;
      case 'boolean': value[f.name] = raw === true || raw === 'true'; break;
      case 'number': {
        const n = Number(raw);
        if (!Number.isFinite(n)) errors.push(`${label} সংখ্যা হতে হবে`); else value[f.name] = n;
        break;
      }
      default: value[f.name] = String(raw).trim();
    }
  }
  return { value, errors };
}
module.exports = { validate };
