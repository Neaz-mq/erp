"use strict";
// PIN ভুলে গেলে: সার্ভার বন্ধ করে `npm run reset-pin` চালান, তারপর সার্ভার আবার চালু করুন।
// শুধু PIN বন্ধ হয়; কোনো ডেটা মোছে না। (সার্ভার চালু থাকলে সে পুরোনো অবস্থা ফাইলে আবার লিখে ফেলতে পারে।)
async function resetPin(store) {
  const c = store.collection("settings");
  const row = (await c.list())[0];
  if (!row || !row.pinHash) return false;
  await c.update(row.id, { pinHash: "", authSecret: "" });
  return true;
}
module.exports = { resetPin };

if (require.main === module) {
  require("dotenv").config();
  const { createStore } = require("./store");
  (async () => {
    const { store, kind } = await createStore({
      mongoUri: process.env.MONGODB_URI,
    });
    const done = await resetPin(store);
    console.log(
      done
        ? `✔ PIN বন্ধ করা হয়েছে (${kind})। এখন সার্ভার চালু করে সরাসরি ঢুকুন, চাইলে Settings থেকে নতুন PIN দিন।`
        : "কোনো PIN সেট করা নেই।",
    );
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
