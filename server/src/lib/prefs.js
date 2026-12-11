"use strict";
// Settings-এর নতুন অংশ: তারিখ ফরম্যাট, লোগো, প্রিন্ট সেটিং।
// এখানে যাচাই ও তারিখ দেখানোর একই নিয়ম রাখা হয়, যাতে app.js, exports.js ও xlsx.js একই কথা বলে।

const DATE_FORMATS = ["dd/mm/yyyy", "dd-mm-yyyy", "yyyy-mm-dd"];
const DEFAULT_DATE_FORMAT = "dd/mm/yyyy";
const ORIENTATIONS = ["auto", "portrait", "landscape"];
// লোগো data URL হিসেবে সেটিংসে থাকে (PNG/JPEG, সর্বোচ্চ ২০০ KB), তাই আলাদা ফাইল-স্টোরেজ লাগে না
// এবং ব্যাকআপ/Restore-এ সাথে যায়।
const LOGO_MAX_BYTES = 200 * 1024;
const LOGO_RE = /^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/;

const safeFormat = (f) => (DATE_FORMATS.includes(f) ? f : DEFAULT_DATE_FORMAT);

/** "2026-11-22" → নির্বাচিত ফরম্যাটে। তারিখ না হলে যেমন আছে তেমন। */
function formatDate(s, format) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || ""));
  if (!m) return s || "";
  const [, y, mo, d] = m;
  const f = safeFormat(format);
  if (f === "yyyy-mm-dd") return `${y}-${mo}-${d}`;
  if (f === "dd-mm-yyyy") return `${d}-${mo}-${y}`;
  return `${d}/${mo}/${y}`;
}

/** Excel-এর numFmt (ঘরের মান আসল তারিখই থাকে, শুধু দেখানো বদলায়) */
const excelDateFmt = (format) => safeFormat(format);

/** লোগোর data URL থেকে Buffer (PDF-এ আঁকার জন্য)। ভুল হলে null। */
function logoBuffer(dataUrl) {
  const m = LOGO_RE.exec(String(dataUrl || ""));
  if (!m) return null;
  try {
    return Buffer.from(m[2], "base64");
  } catch {
    return null;
  }
}

/**
 * PUT /api/settings-এর নতুন কী যাচাই। ভুল হলে বাংলা বার্তা (string), ঠিক হলে null।
 */
function checkPrefs(b) {
  if (b.dateFormat !== undefined && !DATE_FORMATS.includes(b.dateFormat))
    return "তারিখ ফরম্যাট সঠিক নয়";
  if (
    b.printOrientation !== undefined &&
    !ORIENTATIONS.includes(b.printOrientation)
  )
    return "প্রিন্টের দিক সঠিক নয়";
  for (const k of ["printHeader", "printSignature"])
    if (b[k] !== undefined && typeof b[k] !== "boolean")
      return "প্রিন্ট সেটিং সঠিক নয়";
  if (b.logo !== undefined && b.logo !== "") {
    const m = LOGO_RE.exec(String(b.logo));
    if (!m) return "লোগো PNG অথবা JPG ছবি হতে হবে";
    const buf = Buffer.from(m[2], "base64");
    // ছবির ফাইলের শুরু মিলিয়ে দেখা (শুধু নামে PNG/JPG লেখা থাকলেই চলবে না)
    const png = buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e;
    const jpg = buf[0] === 0xff && buf[1] === 0xd8;
    if ((m[1] === "png" && !png) || (m[1] === "jpeg" && !jpg))
      return "লোগো PNG অথবা JPG ছবি হতে হবে";
    if (buf.length > LOGO_MAX_BYTES) return "লোগো ২০০ KB-এর বেশি হতে পারবে না";
  }
  return null;
}

module.exports = {
  DATE_FORMATS,
  DEFAULT_DATE_FORMAT,
  ORIENTATIONS,
  LOGO_MAX_BYTES,
  formatDate,
  excelDateFmt,
  logoBuffer,
  checkPrefs,
};
