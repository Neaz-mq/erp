"use strict";
require("dotenv").config();
const path = require("path");
const { createStore } = require("./store");
const { createApp } = require("./app");
const { createCloudinaryStorage } = require("./lib/files");

(async () => {
  const { store, kind } = await createStore({
    mongoUri: process.env.MONGODB_URI,
  });
  const files = createCloudinaryStorage();
  const app = createApp({
    store,
    files,
    storeKind: kind,
    clientDist: path.join(__dirname, "..", "..", "client", "dist"),
  });
  const port = process.env.PORT || 5000;
  app.listen(port, () => {
    console.log(`Smart Office ERP সার্ভার চালু: http://localhost:${port}`);
    console.log(`ডেটা রাখা হচ্ছে: ${kind}`);
    console.log(
      files
        ? "ফাইল সংরক্ষণ: Cloudinary (private)"
        : "ফাইল সংরক্ষণ: বন্ধ (.env-এ Cloudinary সেটিং নেই)",
    );
  });
})().catch((e) => {
  console.error(
    "সার্ভার চালু করা যায়নি:",
    String(e.message).replace(/mongodb(\+srv)?:\/\/[^@]+@/g, "mongodb://***@"),
  );
  process.exit(1);
});