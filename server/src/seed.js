'use strict';
// ডেমোর জন্য নকল নমুনা তথ্য। সব নাম, কোড ও সংখ্যা বানানো; কোনো আসল অফিসের তথ্য নয়।
// ব্যবহার:  npm run seed           (ডেটা ফাঁকা থাকলে তবেই বসায়)
//           npm run seed -- --reset (শুধু ফাইল-স্টোরে: পুরনো ডেটা মুছে নতুন করে বসায়)
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const request = require('supertest');
const { createStore } = require('./store');
const { createApp } = require('./app');

const taka = (n) => String(n);

async function seed(api) {
  const post = async (col, body) => {
    const r = await api.post(`/api/${col}`).send(body);
    if (r.status !== 201) throw new Error(`${col}: ${r.body.error}`);
    return r.body.data;
  };

  // Budget (শিটের ধাঁচে, নকল কোড)
  const codes = [
    { institutionalCode: '1001', operatingUnit: '01', fieldOfficeCode: '0001', economicCode: '3111101', description: 'মূল বেতন (কর্মকর্তা)', budget: 4800000, revised: 5000000, distribution: 2500000, withdrawal: 100000 },
    { institutionalCode: '1001', operatingUnit: '01', fieldOfficeCode: '0001', economicCode: '3211106', description: 'আপ্যায়ন ব্যয়', budget: 600000, revised: 600000, distribution: 300000, withdrawal: 0 },
    { institutionalCode: '1001', operatingUnit: '01', fieldOfficeCode: '0001', economicCode: '3255101', description: 'মুদ্রণ ও প্রকাশনা', budget: 400000, revised: 450000, distribution: 200000, withdrawal: 20000, unapprovedDistribution: 30000 },
    { institutionalCode: '1001', operatingUnit: '02', fieldOfficeCode: '0002', economicCode: '3821101', description: 'যানবাহন মেরামত', budget: 900000, revised: 900000, distribution: 400000, withdrawal: 0 },
  ];
  for (const c of codes) {
    await post('budgets', Object.fromEntries(Object.entries(c).map(([k, v]) => [k, typeof v === 'number' ? taka(v) : v])));
  }

  // Bill ও Payment
  const bills = [
    { billNo: 'B-001', billDate: '2026-09-05', vendor: 'আলফা সাপ্লাই', economicCode: '3255101', amount: '85000', description: 'অফিস ফরম মুদ্রণ', pay: [['2026-09-20', '85000', 'Bank']] },
    { billNo: 'B-002', billDate: '2026-10-12', vendor: 'বেটা ক্যাটারিং', economicCode: '3211106', amount: '42000', description: 'সভার আপ্যায়ন', pay: [['2026-10-25', '20000', 'Cash']] },
    { billNo: 'B-003', billDate: '2026-10-28', vendor: 'গামা মোটরস', economicCode: '3821101', amount: '150000', description: 'গাড়ি মেরামত', pay: [] },
    { billNo: 'B-004', billDate: '2026-11-03', vendor: 'ডেল্টা স্টেশনারি', economicCode: '3255101', amount: '60000', description: 'স্টেশনারি সামগ্রী', pay: [['2026-11-10', '25000', 'Cheque'], ['2026-11-18', '10000', 'Cash']] },
  ];
  for (const { pay, ...b } of bills) {
    const created = await post('bills', b);
    for (const [paymentDate, amount, method] of pay) await post('payments', { billId: created.id, paymentDate, amount, method });
  }

  // Admin, Estimate, Tender, Management
  await post('documents', { docType: 'Office Order', refNo: 'অ.আ/২০২৬/০১২', docDate: '2026-09-02', subject: 'বার্ষিক কর্মপরিকল্পনা অনুমোদন', department: 'প্রশাসন', reference: 'স্মারক-১২৩' });
  await post('documents', { docType: 'Notice', refNo: 'নোটিশ/২০২৬/০৪৫', docDate: '2026-10-08', subject: 'মাসিক সভার নোটিশ', department: 'প্রশাসন' });
  await post('documents', { docType: 'Memo', refNo: 'মেমো/২০২৬/০৮৮', docDate: '2026-11-04', subject: 'বিল পরিশোধের অনুরোধ', department: 'হিসাব' });
  await post('documents', { docType: 'Letter', refNo: 'পত্র/২০২৬/০২১', docDate: '2026-11-15', subject: 'সরবরাহকারীর কাছে চিঠি', department: 'ক্রয়' });

  await post('estimates', { estimateNo: 'E-2026-01', date: '2026-08-14', projectName: 'ভবন সংস্কার', department: 'প্রকৌশল', amount: '2500000', remarks: 'প্রাথমিক হিসাব' });
  await post('estimates', { estimateNo: 'E-2026-02', date: '2026-10-20', projectName: 'নতুন সার্ভার কক্ষ', department: 'আইটি', amount: '1200000' });

  await post('tenders', { tenderId: 'T-1001', date: '2026-09-15', tenderName: 'অফিস আসবাবপত্র সরবরাহ', organization: 'নমুনা প্রতিষ্ঠান', amount: '800000', status: 'Submitted', referenceNo: 'REF-77', location: 'ঢাকা' });
  await post('tenders', { tenderId: 'T-1002', date: '2026-11-01', tenderName: 'কম্পিউটার ক্রয়', organization: 'নমুনা প্রতিষ্ঠান', amount: '1500000', status: 'Published', location: 'চট্টগ্রাম' });

  await post('management', { description: 'মাসিক অনুদান গ্রহণ', type: 'Amount', flow: 'Income', amount: '50000', disbursedBy: 'সদর দপ্তর', disbursedDate: '2026-10-01', receivedBy: 'হিসাবরক্ষক', receivedDate: '2026-10-02' });
  await post('management', { description: 'অফিস ভাড়া', type: 'Amount', flow: 'Expense', amount: '18000', disbursedBy: 'হিসাবরক্ষক', disbursedDate: '2026-11-05', receivedBy: 'বাড়িওয়ালা', receivedDate: '2026-11-05' });
  await post('management', { description: 'ফাইল আর্কাইভ গোছানো', type: 'Others', task: 'Done', disbursedDate: '2026-10-10' });
  await post('management', { description: 'বার্ষিক অডিটের প্রস্তুতি', type: 'Others', task: 'Remaining', disbursedDate: '2026-11-12' });

  await api.put('/api/settings').send({ officeName: 'নমুনা অফিস (ডেমো)', address: 'ঢাকা, বাংলাদেশ' });
}

async function main() {
  const reset = process.argv.includes('--reset');
  const { store, kind } = await createStore({ mongoUri: process.env.MONGODB_URI });
  if (reset) {
    if (kind === 'mongodb') throw new Error('--reset শুধু ফাইল-স্টোরে চলে। MongoDB-র আসল ডেটা এভাবে মোছা হয় না।');
    const file = kind.replace(/^file \(|\)$/g, '');
    if (fs.existsSync(file)) fs.rmSync(file);
    store.data = {};
  }
  const budgets = await store.collection('budgets').list();
  if (budgets.length) {
    console.log('ডেটা আগে থেকেই আছে, তাই নমুনা তথ্য বসানো হয়নি। (ফাইল-স্টোরে নতুন করে বসাতে: npm run seed -- --reset)');
    return;
  }
  await seed(request(createApp({ store })));
  await store.close();
  console.log(`✔ নমুনা (নকল) তথ্য বসানো হয়েছে। ডেটা রাখা হয়েছে: ${kind}`);
}

if (require.main === module) main().catch((e) => { console.error('✘', e.message); process.exit(1); });
module.exports = { seed };
