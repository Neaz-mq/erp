'use strict';
const { toPaisa, formatTaka } = require('../src/lib/money');
const { billState, budgetSummary, totals, validatePayment, checkBillAgainstBudget } = require('../src/lib/calc');

// ---- নমুনা তথ্য ----
const budget = (over = {}) => ({
  id: 'bud-1', economicCode: '3111101', distribution: toPaisa(100000), withdrawal: 0, ...over,
});
const bill = (id, amount, over = {}) => ({
  id, billNo: id, economicCode: '3111101', amount: toPaisa(amount), cancelled: false, ...over,
});
const pay = (id, billId, amount) => ({ id, billId, amount: toPaisa(amount) });

describe('টাকা (পয়সায় পূর্ণসংখ্যা)', () => {
  test('0.1 + 0.2 ভুল হয় না', () => {
    expect(toPaisa('0.1') + toPaisa('0.2')).toBe(toPaisa('0.3'));
  });
  test('কমা ও ৳ চিহ্নসহ ইনপুট', () => {
    expect(toPaisa('৳ 1,250.75')).toBe(125075);
  });
  test('৩ দশমিক ঘর বা অক্ষর বাতিল', () => {
    expect(() => toPaisa('10.123')).toThrow();
    expect(() => toPaisa('abc')).toThrow();
  });
  test('লাখ-কোটি ফরম্যাট', () => {
    expect(formatTaka(toPaisa(1250000), { lakh: true })).toBe('12,50,000.00');
    expect(formatTaka(toPaisa(1250000))).toBe('1,250,000.00');
  });
});

describe('১-৩. একটি বিলের জীবনচক্র (১০,০০০ টাকার উদাহরণ)', () => {
  const b = bill('B1', 10000);

  test('১. নতুন বিল: প্রক্রিয়াধীন ১০,০০০, প্রকৃত ০', () => {
    const s = budgetSummary(budget(), [b], []);
    expect(s.pending).toBe(toPaisa(10000));
    expect(s.actual).toBe(0);
    expect(billState(b, []).status).toBe('Unpaid');
  });

  test('২. ৪,০০০ দিলে: প্রকৃত ৪,০০০, প্রক্রিয়াধীন ৬,০০০, Partial', () => {
    const p = [pay('P1', 'B1', 4000)];
    const s = budgetSummary(budget(), [b], p);
    expect(s.actual).toBe(toPaisa(4000));
    expect(s.pending).toBe(toPaisa(6000));
    expect(billState(b, p).status).toBe('Partial');
  });

  test('৩. বাকিটা দিলে: প্রক্রিয়াধীন ০, প্রকৃত ১০,০০০, Paid', () => {
    const p = [pay('P1', 'B1', 4000), pay('P2', 'B1', 6000)];
    const s = budgetSummary(budget(), [b], p);
    expect(s.pending).toBe(0);
    expect(s.actual).toBe(toPaisa(10000));
    expect(billState(b, p).status).toBe('Paid');
  });

  test('দ্বিগুণ গণনা নেই: প্রকৃত + প্রক্রিয়াধীন সবসময় বিলের সমান', () => {
    for (const paid of [0, 1, 2500.5, 9999.99, 10000]) {
      const p = paid ? [pay('P', 'B1', paid)] : [];
      const s = budgetSummary(budget(), [b], p);
      expect(s.actual + s.pending).toBe(b.amount);
    }
  });

  test('একই হিসাব বারবার চালালে ফল একই (কোনো জমা অবস্থা নেই)', () => {
    const p = [pay('P1', 'B1', 4000)];
    const first = budgetSummary(budget(), [b], p);
    for (let i = 0; i < 5; i++) budgetSummary(budget(), [b], p);
    expect(budgetSummary(budget(), [b], p)).toEqual(first);
  });
});

describe('৪. বিল বদলানো, বাতিল ও পেমেন্ট মোছা', () => {
  test('বিলের পরিমাণ বদলালে Budget নিজে ঠিক হয়', () => {
    const p = [pay('P1', 'B1', 4000)];
    const before = budgetSummary(budget(), [bill('B1', 10000)], p);
    const after = budgetSummary(budget(), [bill('B1', 8000)], p);
    expect(before.pending).toBe(toPaisa(6000));
    expect(after.pending).toBe(toPaisa(4000));
    expect(after.actual).toBe(toPaisa(4000));
  });

  test('বিল বাতিল করলে প্রক্রিয়াধীন ও প্রকৃত দুটোই বাদ যায়', () => {
    const s = budgetSummary(budget(), [bill('B1', 10000, { cancelled: true })], [pay('P1', 'B1', 4000)]);
    expect(s.pending).toBe(0);
    expect(s.actual).toBe(0);
    expect(s.billCount).toBe(0);
  });

  test('একটি পেমেন্ট মুছলে বিল আবার আংশিক/অপরিশোধিত হয়', () => {
    const b = bill('B1', 10000);
    const both = [pay('P1', 'B1', 4000), pay('P2', 'B1', 6000)];
    expect(billState(b, both).status).toBe('Paid');
    expect(billState(b, [both[0]]).status).toBe('Partial');
    expect(billState(b, []).status).toBe('Unpaid');
  });
});

describe('৫. একই Economic Code-এর অনেক বিল একসাথে', () => {
  const bills = [bill('B1', 10000), bill('B2', 5000), bill('B3', 2500.5)];
  const pays = [pay('P1', 'B1', 10000), pay('P2', 'B2', 1000)];

  test('সব বিল একসাথে Budget-এ যোগ হয়', () => {
    const s = budgetSummary(budget(), bills, pays);
    expect(s.actual).toBe(toPaisa(11000));
    expect(s.pending).toBe(toPaisa(4000) + toPaisa(2500.5));
    expect(s.billCount).toBe(3);
  });

  test('অন্য কোডের বিল মিশে যায় না', () => {
    const other = bill('X1', 99999, { economicCode: '3111999' });
    const s = budgetSummary(budget(), [...bills, other], pays);
    expect(s.pending).toBe(toPaisa(6500.5));
  });

  test('সব কোডের মোট (Dashboard কার্ড)', () => {
    const b2 = budget({ id: 'bud-2', economicCode: '3111999', distribution: toPaisa(50000) });
    const other = bill('X1', 20000, { economicCode: '3111999' });
    const t = totals([budget(), b2], [...bills, other], pays);
    expect(t.allocated).toBe(toPaisa(150000));
    expect(t.actual).toBe(toPaisa(11000));
    expect(t.pending).toBe(toPaisa(4000) + toPaisa(2500.5) + toPaisa(20000));
    expect(t.billCount).toBe(4);
  });
});

describe('৬. অতিরিক্ত পরিশোধ ঠেকানো', () => {
  const b = bill('B1', 10000);
  test('বিলের চেয়ে বেশি পেমেন্ট বাতিল', () => {
    expect(validatePayment(b, [], toPaisa(10000.01)).ok).toBe(false);
  });
  test('আগের পেমেন্ট ধরে বাকির চেয়ে বেশি বাতিল, maxAllowed জানায়', () => {
    const r = validatePayment(b, [pay('P1', 'B1', 7000)], toPaisa(3000.01));
    expect(r.ok).toBe(false);
    expect(r.maxAllowed).toBe(toPaisa(3000));
  });
  test('ঠিক বাকি টাকা দেওয়া যায়', () => {
    expect(validatePayment(b, [pay('P1', 'B1', 7000)], toPaisa(3000)).ok).toBe(true);
  });
  test('০, ঋণাত্মক, দশমিক পয়সা বা বাতিল বিলে পেমেন্ট হয় না', () => {
    expect(validatePayment(b, [], 0).ok).toBe(false);
    expect(validatePayment(b, [], -5).ok).toBe(false);
    expect(validatePayment(b, [], 10.5).ok).toBe(false);
    expect(validatePayment(bill('B9', 100, { cancelled: true }), [], 100).ok).toBe(false);
  });
});

describe('৭. বাজেটের চেয়ে বিল বেশি হলে (নীতি শুভ ভাই ঠিক করবেন)', () => {
  const bills = [bill('B1', 90000)]; // অবশিষ্ট ১০,০০০
  const newBill = bill('B2', 15000);
  const args = { budget: budget(), bills, payments: [], newBill };

  test("'block': সংরক্ষণ হয় না", () => {
    const r = checkBillAgainstBudget({ ...args, policy: 'block' });
    expect(r.ok).toBe(false);
    expect(r.remainingAfter).toBe(toPaisa(-5000));
  });
  test("'warn': সংরক্ষণ হয়, সতর্কবার্তা আসে", () => {
    const r = checkBillAgainstBudget({ ...args, policy: 'warn' });
    expect(r.ok).toBe(true);
    expect(r.warn).toBe(true);
  });
  test("'allow': কিছু বলে না", () => {
    const r = checkBillAgainstBudget({ ...args, policy: 'allow' });
    expect(r.ok).toBe(true);
    expect(r.warn).toBe(false);
  });
  test('বাজেটের মধ্যে থাকলে সবসময় ঠিক', () => {
    const r = checkBillAgainstBudget({ ...args, newBill: bill('B2', 10000), policy: 'block' });
    expect(r.ok).toBe(true);
    expect(r.remainingAfter).toBe(0);
  });
  test('বিল বদলানোর সময় নিজের পুরনো পরিমাণ দুবার ধরা হয় না', () => {
    const r = checkBillAgainstBudget({ ...args, newBill: bill('B1', 95000), policy: 'block' });
    expect(r.ok).toBe(true); // ৯০,০০০ → ৯৫,০০০ এখনো ১,০০,০০০-এর মধ্যে
  });
});

describe('অনুমান করা সূত্র (formulas.js, শুভ ভাইয়ের উত্তরে বদলাবে)', () => {
  test('অবশিষ্ট = (বিতরণ − প্রত্যাহার) − প্রকৃত − প্রক্রিয়াধীন; হার = প্রকৃত ÷ বরাদ্দ', () => {
    const bud = budget({ distribution: toPaisa(100000), withdrawal: toPaisa(20000) });
    const s = budgetSummary(bud, [bill('B1', 40000)], [pay('P1', 'B1', 10000)]);
    expect(s.allocated).toBe(toPaisa(80000));
    expect(s.remaining).toBe(toPaisa(40000));
    expect(s.spendRatePercent).toBe(12.5);
  });
  test('বরাদ্দ ০ হলে হার ০ (শূন্য দিয়ে ভাগ নয়)', () => {
    expect(budgetSummary(budget({ distribution: 0 }), [], []).spendRatePercent).toBe(0);
  });
});
