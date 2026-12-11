"use strict";
// ব্যাকআপ JSON থেকে ডেটা ঢোকানো (Restore-এর প্রথম ধাপ)।
// ব্যবহার:  npm run import-backup -- ../backup.json            (শুধু ফাঁকা ডেটাবেসে বসায়)
//           npm run import-backup -- ../backup.json --replace   (আগের ডেটা মুছে নতুন করে বসায়)
// নিরাপত্তা: PIN (pinHash/authSecret) কখনো ঢোকানো হয় না; আগে থেকে ডেটা থাকলে --replace ছাড়া থামে।
const { randomUUID } = require("crypto");
const { collections } = require("./config/collections");

const SETTING_KEYS = [
  "officeName",
  "address",
  "phone",
  "email",
  "budgetPolicy",
  "lakh",
  "language",
  "dateFormat",
  "logo",
  "printOrientation",
  "printHeader",
  "printSignature",
];

async function importBackup(store, backup, { replace = false } = {}) {
  if (
    !backup ||
    backup.app !== "smart-office-erp" ||
    typeof backup.data !== "object" ||
    backup.data === null
  ) {
    throw new Error("এটা Smart Office ERP-এর ব্যাকআপ ফাইল নয়");
  }
  const names = Object.keys(collections);
  const present = {};
  for (const n of names) present[n] = (await store.collection(n).list()).length;
  const busy = names.filter((n) => present[n] > 0);
  if (busy.length && !replace) {
    throw new Error(
      `ডেটাবেসে আগে থেকে ডেটা আছে (${busy.join(", ")})। আগের ডেটা মুছে বসাতে --replace দিন`,
    );
  }
  if (replace) {
    for (const n of names) {
      const c = store.collection(n);
      for (const row of await c.list()) await c.remove(row.id);
    }
  }
  const counts = {};
  for (const n of names) {
    const c = store.collection(n);
    let k = 0;
    for (const doc of backup.data[n] || []) {
      await c.create({ ...doc, id: doc.id || randomUUID() });
      k += 1;
    }
    counts[n] = k;
  }
  const patch = Object.fromEntries(
    SETTING_KEYS.filter(
      (k) => backup.settings && backup.settings[k] !== undefined,
    ).map((k) => [k, backup.settings[k]]),
  );
  if (Object.keys(patch).length) {
    const sc = store.collection("settings");
    const row = (await sc.list())[0];
    if (row) await sc.update(row.id, patch);
    else await sc.create({ id: randomUUID(), ...patch });
  }
  return counts;
}
module.exports = { importBackup };

if (require.main === module) {
  require("dotenv").config();
  const fs = require("fs");
  const { createStore } = require("./store");
  const file = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const replace = process.argv.includes("--replace");
  (async () => {
    if (!file) {
      console.log(
        "ব্যবহার: npm run import-backup -- <ব্যাকআপ-ফাইল.json> [--replace]",
      );
      process.exit(1);
    }
    const backup = JSON.parse(fs.readFileSync(file, "utf8"));
    const { store, kind } = await createStore({
      mongoUri: process.env.MONGODB_URI,
    });
    const counts = await importBackup(store, backup, { replace });
    console.log(`✔ ${kind}-এ ডেটা বসানো হয়েছে:`);
    for (const [n, k] of Object.entries(counts)) console.log(`  ${n}: ${k}টি`);
    if (store.close) await store.close();
  })().catch((e) => {
    console.error(
      "ব্যর্থ:",
      String(e.message).replace(
        /mongodb(\+srv)?:\/\/[^@]+@/g,
        "mongodb://***@",
      ),
    );
    process.exit(1);
  });
}
