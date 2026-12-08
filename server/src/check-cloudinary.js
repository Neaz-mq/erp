"use strict";
// ব্যবহার: npm run check-cloudinary  (.env-এ Cloudinary সেটিং দেওয়ার পর)
// একটা ছোট ফাইল private-এ আপলোড, সার্ভারের মতো signed লিংকে পড়া, তারপর মুছে দেখে। Secret কখনো ছাপে না।
require("dotenv").config();
const { createCloudinaryStorage } = require("./lib/files");
(async () => {
  const st = createCloudinaryStorage();
  if (!st) {
    console.log("✘ Cloudinary সেটিং পাওয়া যায়নি (.env দেখুন)");
    process.exit(1);
  }
  const key = `healthcheck/hc-${Date.now()}.txt`;
  const text = "smart-office-erp ok";
  try {
    const { ref } = await st.put(key, Buffer.from(text));
    const back = (await st.get(ref)).toString();
    await st.remove(ref);
    console.log(
      back === text
        ? "✔ Cloudinary-তে আপলোড, পড়া ও মোছা ঠিকমতো কাজ করছে।"
        : "✘ পড়া মেলেনি",
    );
  } catch (e) {
    const m = String((e && (e.message || (e.error && e.error.message))) || e);
    console.log("✘ ব্যর্থ:", m.replace(/\d{10,}/g, "***"));
    process.exit(1);
  }
})();
