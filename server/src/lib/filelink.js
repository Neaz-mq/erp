"use strict";
// ফাইল খোলার জন্য ছোট মেয়াদের সই-করা লিংক। এতে ফাইলের নাম লিংকের শেষে থাকে, তাই ব্রাউজারের ট্যাবে নাম দেখায়।
// টোকেন শুধু একটি ফাইলের জন্য, ডিফল্টে ২ মিনিট বৈধ। সার্ভার চালু হওয়ার সময় নতুন গোপন কী তৈরি হয়।
const crypto = require("crypto");

function createLinkSigner({ ttlMs = 120000, secret } = {}) {
  const key = secret || crypto.randomBytes(32);
  const mac = (s) =>
    crypto.createHmac("sha256", key).update(s).digest("base64url");
  return {
    ttlMs,
    sign({ col, id, fid }) {
      const body = Buffer.from(
        JSON.stringify({ c: col, i: id, f: fid, e: Date.now() + ttlMs }),
      ).toString("base64url");
      return `${body}.${mac(body)}`;
    },
    // ঠিক থাকলে { col, id, fid }, নইলে null (ভুল সই বা মেয়াদ শেষ)
    verify(token) {
      const [body, sig, extra] = String(token || "").split(".");
      if (!body || !sig || extra !== undefined) return null;
      const want = Buffer.from(mac(body));
      const got = Buffer.from(sig);
      if (want.length !== got.length || !crypto.timingSafeEqual(want, got))
        return null;
      try {
        const p = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
        if (!(typeof p.e === "number" && p.e > Date.now())) return null;
        return { col: p.c, id: p.i, fid: p.f };
      } catch {
        return null;
      }
    },
  };
}

module.exports = { createLinkSigner };
