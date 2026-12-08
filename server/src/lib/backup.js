"use strict";
// ফাইলসহ ব্যাকআপ (ZIP) ও Restore।
// ZIP-এর ভেতরে: backup.json (সব ডেটা) এবং files/<সংগ্রহ>/<রেকর্ডid>/<ফাইলid>.<ext> (সংযুক্ত ফাইল)।
// শুধু JSON ব্যাকআপও (আগের মতো) Restore করা যায়।
const path = require("path");
const { randomUUID } = require("crypto");
const JSZip = require("jszip");
const { collections } = require("../config/collections");
const { HttpError } = require("../routes/hooks");
const { importBackup } = require("../import-backup");
const filesLib = require("./files");

const FORMAT_VERSION = 2;
const MAX_RESTORE_BYTES = 150 * 1024 * 1024;
const attachCols = Object.keys(collections).filter(
  (n) => collections[n].attachments,
);
const isZip = (b) => b.length > 3 && b[0] === 0x50 && b[1] === 0x4b;

/** ব্যাকআপ বানায়। withFiles হলে ZIP (Buffer), নইলে JSON অবজেক্ট। */
async function buildBackup({ store, files, settings, withFiles }) {
  const out = {
    app: "smart-office-erp",
    formatVersion: withFiles ? FORMAT_VERSION : 1,
    exportedAt: new Date().toISOString(),
    settings,
    data: {},
  };
  let records = 0;
  for (const name of Object.keys(collections)) {
    out.data[name] = await store.collection(name).list();
    records += out.data[name].length;
  }
  if (!withFiles) return { out, summary: { records, files: 0, missing: 0 } };
  if (!files)
    throw new HttpError(503, "ফাইল সংরক্ষণ চালু নেই (Cloudinary সেটিং দেখুন)");

  const zip = new JSZip();
  let count = 0;
  const missing = [];
  for (const col of attachCols) {
    out.data[col] = out.data[col].map((row) => ({ ...row }));
    for (const row of out.data[col]) {
      if (!row.attachments) continue;
      const next = [];
      for (const att of row.attachments) {
        const key = `files/${col}/${row.id}/${att.id}${path.extname(att.name || "").toLowerCase()}`;
        try {
          zip.file(key, await files.get(att.ref));
          next.push({ ...att, file: key });
          count += 1;
        } catch {
          next.push({ ...att });
          missing.push({ collection: col, record: row.id, name: att.name });
        }
      }
      row.attachments = next;
    }
  }
  out.missingFiles = missing;
  zip.file("backup.json", JSON.stringify(out));
  const buffer = await zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  return {
    buffer,
    out,
    summary: { records, files: count, missing: missing.length },
  };
}

/** Restore: আগের সব ডেটা মুছে ব্যাকআপের ডেটা বসায়। ফাইল আগে ওঠে; কিছু ভুল হলে ডেটাবেসে হাত পড়ে না। */
async function restoreBackup({ store, files, buffer }) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0)
    throw new HttpError(400, "ব্যাকআপ ফাইলটি ফাঁকা");
  let zip = null;
  let backup;
  try {
    if (isZip(buffer)) {
      zip = await JSZip.loadAsync(buffer);
      const j = zip.file("backup.json");
      if (!j) throw new Error("no json");
      backup = JSON.parse(await j.async("string"));
    } else backup = JSON.parse(buffer.toString("utf8"));
  } catch {
    throw new HttpError(
      400,
      "এটা পড়া যাচ্ছে না। সঠিক Smart Office ERP ব্যাকআপ (ZIP বা JSON) দিন",
    );
  }
  if (
    !backup ||
    backup.app !== "smart-office-erp" ||
    typeof backup.data !== "object" ||
    backup.data === null
  )
    throw new HttpError(400, "এটা Smart Office ERP-এর ব্যাকআপ ফাইল নয়");
  if ((backup.formatVersion || 1) > FORMAT_VERSION)
    throw new HttpError(
      400,
      "এই ব্যাকআপ নতুন সংস্করণের, এই অ্যাপ পড়তে পারবে না",
    );

  // বর্তমানে কোন কোন ফাইল ব্যবহার হচ্ছে (পরে অনাথ ফাইল মুছতে)
  const oldRefs = new Set();
  for (const col of attachCols)
    for (const row of await store.collection(col).list())
      for (const a of row.attachments || []) if (a.ref) oldRefs.add(a.ref);

  const plan = { ...backup, data: { ...backup.data } };
  const uploaded = []; // শুধু নতুন ওঠা ফাইল (rollback-এর জন্য)
  let uploadedCount = 0;
  let skipped = 0;
  const v2 = (backup.formatVersion || 1) >= 2;
  try {
    for (const col of attachCols) {
      const rows = (backup.data[col] || []).map((r) => ({
        ...r,
        id: r.id || randomUUID(),
      }));
      for (const row of rows) {
        if (!Array.isArray(row.attachments)) continue;
        const kept = [];
        for (const att of row.attachments) {
          const { file, ...meta } = att;
          const ext = path.extname(String(meta.name || "")).toLowerCase();
          if (zip && file) {
            const entry =
              typeof file === "string" && file.startsWith("files/")
                ? zip.file(file)
                : null;
            if (!entry || !filesLib.mimeFor(meta.name)) {
              skipped += 1;
              continue;
            }
            if (!files)
              throw new HttpError(
                503,
                "ফাইল সংরক্ষণ চালু নেই (Cloudinary সেটিং দেখুন), তাই ফাইলসহ Restore হবে না",
              );
            const buf = await entry.async("nodebuffer");
            if (buf.length > filesLib.MAX_BYTES) {
              skipped += 1;
              continue;
            }
            const { ref } = await files.put(
              `${col}/${row.id}/${meta.id || randomUUID()}${ext}`,
              buf,
            );
            if (!oldRefs.has(ref)) uploaded.push(ref);
            uploadedCount += 1;
            kept.push({ ...meta, ref });
          } else if (v2 && !file) {
            skipped += 1; // ব্যাকআপ নেওয়ার সময়ই ফাইলটা আনা যায়নি
          } else if (meta.ref) {
            kept.push(meta); // শুধু JSON ব্যাকআপ: আগের ref-ই থাকে
          } else skipped += 1;
        }
        row.attachments = kept;
      }
      plan.data[col] = rows;
    }
    const counts = await importBackup(store, plan, { replace: true });
    const newRefs = new Set();
    for (const col of attachCols)
      for (const row of await store.collection(col).list())
        for (const a of row.attachments || []) if (a.ref) newRefs.add(a.ref);
    if (files)
      for (const ref of oldRefs)
        if (!newRefs.has(ref)) await files.remove(ref).catch(() => {});
    return { counts, files: uploadedCount, skipped };
  } catch (e) {
    if (files)
      for (const ref of uploaded) await files.remove(ref).catch(() => {});
    if (e instanceof HttpError) throw e;
    throw new HttpError(500, `Restore হয়নি: ${e.message}`);
  }
}

module.exports = { buildBackup, restoreBackup, MAX_RESTORE_BYTES };
