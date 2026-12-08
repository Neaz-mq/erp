'use strict';
// Budget-Bill হিসাবের মূল অংশ। কোনো ডেটাবেস বা framework ছাড়া, শুধু সাধারণ ফাংশন।
// প্রক্রিয়াধীন, প্রকৃত ও অবশিষ্ট ব্যয় কোথাও জমা থাকে না; প্রতিবার Bill ও Payment থেকে
// হিসাব হয়। তাই একই বিল দুবার গণনা হওয়ার সুযোগ নেই। পরে এই একই কোড সার্ভার ও
// অফলাইন অ্যাপ দুজনেই ব্যবহার করতে পারবে।

const { allocated, remaining, spendRatePercent } = require('./formulas');

const isCancelled = (bill) => bill.cancelled === true;

/** একটি বিলের অবস্থা: পরিশোধিত, বাকি (প্রক্রিয়াধীন) ও Payment Status। */
function billState(bill, payments) {
  if (isCancelled(bill)) {
    return { amount: bill.amount, paid: 0, pending: 0, status: 'Cancelled' };
  }
  const paid = payments
    .filter((p) => p.billId === bill.id)
    .reduce((sum, p) => sum + p.amount, 0);
  const pending = bill.amount - paid;
  let status = 'Unpaid';
  if (paid > 0 && pending > 0) status = 'Partial';
  if (paid > 0 && pending === 0) status = 'Paid';
  return { amount: bill.amount, paid, pending, status };
}

/** একটি Economic Code-এর বাজেট সারাংশ। শুধু ওই কোডের বিল ধরা হয়। */
function budgetSummary(budget, bills, payments) {
  const own = bills.filter((b) => b.economicCode === budget.economicCode);
  let actual = 0;
  let pending = 0;
  for (const bill of own) {
    const s = billState(bill, payments);
    actual += s.paid;
    pending += s.pending;
  }
  return {
    economicCode: budget.economicCode,
    allocated: allocated(budget),
    actual,
    pending,
    remaining: remaining(budget, actual, pending),
    spendRatePercent: spendRatePercent(budget, actual),
    billCount: own.filter((b) => !isCancelled(b)).length,
  };
}

/** সব কোডের মোট (Dashboard ও Reports-এর কার্ডের জন্য)। */
function totals(budgets, bills, payments) {
  const rows = budgets.map((b) => budgetSummary(b, bills, payments));
  const sum = (k) => rows.reduce((s, r) => s + r[k], 0);
  return {
    allocated: sum('allocated'),
    actual: sum('actual'),
    pending: sum('pending'),
    remaining: sum('remaining'),
    billCount: sum('billCount'),
    rows,
  };
}

/** নতুন Payment যাচাই: বিলের বাকির চেয়ে বেশি দেওয়া যাবে না। */
function validatePayment(bill, payments, newAmount) {
  if (isCancelled(bill)) return { ok: false, reason: 'বাতিল বিলে পেমেন্ট করা যাবে না' };
  if (!Number.isInteger(newAmount) || newAmount <= 0) {
    return { ok: false, reason: 'পেমেন্টের পরিমাণ ০-র চেয়ে বেশি হতে হবে' };
  }
  const { pending } = billState(bill, payments);
  if (newAmount > pending) {
    return { ok: false, reason: 'পরিশোধ বিলের বাকি টাকার চেয়ে বেশি হতে পারবে না', maxAllowed: pending };
  }
  return { ok: true };
}

/**
 * নতুন/বদলানো বিল অবশিষ্ট বাজেটের মধ্যে পড়ে কি না।
 * policy (শুভ ভাইয়ের উত্তর অনুযায়ী, প্রশ্ন ২২): 'block' | 'warn' | 'allow'
 * existingBill দিলে সেটি আগে বাদ দিয়ে হিসাব হয় (বিল বদলানোর ক্ষেত্রে)।
 */
function checkBillAgainstBudget({ budget, bills, payments, newBill, policy = 'warn' }) {
  const others = bills.filter((b) => b.id !== newBill.id);
  const summary = budgetSummary(budget, others, payments);
  const after = summary.remaining - newBill.amount;
  if (after >= 0) return { ok: true, warn: false, remainingAfter: after };
  if (policy === 'block') {
    return { ok: false, warn: false, remainingAfter: after, reason: 'অবশিষ্ট বাজেটের চেয়ে বিল বেশি' };
  }
  if (policy === 'warn') {
    return { ok: true, warn: true, remainingAfter: after, reason: 'সতর্কতা: বিলটি অবশিষ্ট বাজেট ছাড়িয়ে যাচ্ছে' };
  }
  return { ok: true, warn: false, remainingAfter: after };
}

module.exports = { billState, budgetSummary, totals, validatePayment, checkBillAgainstBudget };
