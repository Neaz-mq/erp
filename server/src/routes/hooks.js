'use strict';
// প্রতিটি সংগ্রহের ব্যবসায়িক নিয়ম। ভুল হলে HttpError ছোড়ে; সতর্কতা থাকলে warning ফেরত দেয়।
const { billState, validatePayment, checkBillAgainstBudget } = require('../lib/calc');
const { formatTaka } = require('../lib/money');

class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

const hooks = {
  budgets: {
    async beforeSave({ store, id, value }) {
      if (value.economicCode !== undefined) {
        const all = await store.collection('budgets').list();
        if (all.some((b) => b.id !== id && b.economicCode === value.economicCode)) {
          throw new HttpError(409, `অর্থনৈতিক কোড "${value.economicCode}" আগেই আছে`);
        }
      }
      return {};
    },
    async beforeDelete({ store, existing }) {
      const bills = await store.collection('bills').list();
      if (bills.some((b) => b.economicCode === existing.economicCode)) {
        throw new HttpError(409, 'এই কোডে বিল আছে, তাই Budget মোছা যাবে না');
      }
    },
  },

  bills: {
    async beforeSave({ store, id, value, existing, settings }) {
      const merged = { ...(existing || {}), ...value, id };
      const budgets = await store.collection('budgets').list();
      const budget = budgets.find((b) => b.economicCode === merged.economicCode);
      if (!budget) throw new HttpError(400, `অর্থনৈতিক কোড "${merged.economicCode}"-এর কোনো Budget নেই। আগে Budget-এ কোডটি যোগ করুন`);

      const payments = await store.collection('payments').list();
      const paid = payments.filter((p) => p.billId === id).reduce((s, p) => s + p.amount, 0);
      if (!merged.cancelled && merged.amount < paid) {
        throw new HttpError(409, `বিলের পরিমাণ (${formatTaka(merged.amount)}) আগের পরিশোধ (${formatTaka(paid)})-এর চেয়ে কম হতে পারে না`);
      }
      if (existing && existing.economicCode !== merged.economicCode && paid > 0) {
        throw new HttpError(409, 'পেমেন্ট হয়ে গেছে এমন বিলের অর্থনৈতিক কোড বদলানো যাবে না');
      }
      if (merged.cancelled) return {};

      const bills = await store.collection('bills').list();
      const r = checkBillAgainstBudget({
        budget, bills, payments, policy: settings.budgetPolicy,
        newBill: { id, economicCode: merged.economicCode, amount: merged.amount, cancelled: false },
      });
      if (!r.ok) throw new HttpError(409, `${r.reason}। বিল সংরক্ষণ হয়নি (ঘাটতি ${formatTaka(-r.remainingAfter)})`);
      return r.warn ? { warning: `${r.reason} (ঘাটতি ${formatTaka(-r.remainingAfter)})` } : {};
    },
    async beforeDelete({ store, existing }) {
      const payments = await store.collection('payments').list();
      if (payments.some((p) => p.billId === existing.id)) {
        throw new HttpError(409, 'এই বিলে পেমেন্ট আছে। বিলটি মুছতে চাইলে আগে পেমেন্টগুলো মুছুন, অথবা বিলটি "বাতিল" করুন');
      }
    },
  },

  payments: {
    async beforeSave({ store, id, value, existing }) {
      const billId = existing ? existing.billId : value.billId;
      const bill = await store.collection('bills').get(billId);
      if (!bill) throw new HttpError(400, 'এই পেমেন্টের বিলটি পাওয়া যায়নি');
      const others = (await store.collection('payments').list()).filter((p) => p.id !== id);
      const amount = value.amount !== undefined ? value.amount : existing.amount;
      const r = validatePayment(bill, others, amount);
      if (!r.ok) throw new HttpError(409, r.reason, r.maxAllowed !== undefined ? { maxAllowed: r.maxAllowed } : {});
      return { patch: existing ? { billId: existing.billId } : {} };
    },
  },

  management: {
    async beforeSave({ store, existing, value }) {
      const m = { ...(existing || {}), ...value };
      const patch = {};
      if (m.type === 'Amount') {
        if (!m.flow) throw new HttpError(400, 'আয় নাকি ব্যয়, তা বাছাই করুন');
        if (!m.amount || m.amount <= 0) throw new HttpError(400, 'টাকার পরিমাণ দিন');
      } else {
        patch.flow = ''; patch.amount = 0; // Amount না হলে আয়/ব্যয় ও টাকা থাকে না
      }
      if (!existing) {
        const all = await store.collection('management').list();
        patch.srNo = all.reduce((mx, r) => Math.max(mx, r.srNo || 0), 0) + 1;
      }
      return { patch };
    },
  },
};

module.exports = { hooks, HttpError };
