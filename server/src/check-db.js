'use strict';
// ব্যবহার: npm run check-db  (.env-এ MONGODB_URI দেওয়ার পর)
// আসল MongoDB-তে লেখা, পড়া ও মোছা পরীক্ষা করে। পাসওয়ার্ড কখনো ছাপে না।
require('dotenv').config();
const { createStore } = require('./store');
(async () => {
  if (!process.env.MONGODB_URI) { console.log('MONGODB_URI দেওয়া নেই (.env দেখুন)।'); process.exit(1); }
  try {
    const { store } = await createStore({ mongoUri: process.env.MONGODB_URI });
    const c = store.collection('_healthcheck');
    const doc = await c.create({ id: `hc-${Date.now()}`, note: 'ok' });
    const back = await c.get(doc.id);
    await c.remove(doc.id);
    console.log(back && back.note === 'ok' ? '✔ MongoDB-তে লেখা, পড়া ও মোছা ঠিকমতো কাজ করছে।' : '✘ পড়া মেলেনি');
    await store.close();
  } catch (e) {
    console.log('✘ সংযোগ ব্যর্থ:', String(e.message).replace(/mongodb(\+srv)?:\/\/[^@]+@/g, 'mongodb://***@'));
    process.exit(1);
  }
})();
