"use strict";
const crypto = require("crypto");

// ---- PIN/পাসওয়ার্ড: সাধারণ লেখা হিসেবে কোথাও রাখা হয় না; scrypt + salt দিয়ে hash ----
const scrypt = (pin, salt) =>
  new Promise((resolve, reject) =>
    crypto.scrypt(String(pin), salt, 32, (e, k) =>
      e ? reject(e) : resolve(k),
    ),
  );

async function hashPin(pin) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pin, salt);
  return `${salt.toString("hex")}:${key.toString("hex")}`;
}

async function verifyPin(pin, stored) {
  if (!stored || typeof pin !== "string") return false;
  const [s, k] = String(stored).split(":");
  if (!s || !k) return false;
  const key = await scrypt(pin, Buffer.from(s, "hex"));
  const expected = Buffer.from(k, "hex");
  return (
    key.length === expected.length && crypto.timingSafeEqual(key, expected)
  );
}

const newSecret = () => crypto.randomBytes(32).toString("hex");

// ---- সই করা টোকেন (stateless)। PIN বদলালে secret বদলায়, তাই পুরোনো সব টোকেন বাতিল হয়ে যায় ----
const sign = (secret, payload) =>
  crypto.createHmac("sha256", secret).update(payload).digest("base64url");

function signToken(secret, ttlMs, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ exp: now + ttlMs })).toString(
    "base64url",
  );
  return `${payload}.${sign(secret, payload)}`;
}

function verifyToken(secret, token, now = Date.now()) {
  if (!secret || typeof token !== "string") return false;
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return false;
  const expected = sign(secret, payload);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  try {
    return (
      JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).exp > now
    );
  } catch {
    return false;
  }
}

// ---- ভুল PIN বারবার দিলে অপেক্ষা: প্রথম ৫টা ভুলের পর ৩০ সেকেন্ড, প্রতি ভুলে দ্বিগুণ (সর্বোচ্চ ১৫ মিনিট) ----
function createThrottle({ free = 5, baseMs = 30000, maxMs = 15 * 60000 } = {}) {
  let fails = 0;
  let lockedUntil = 0;
  return {
    wait: (now = Date.now()) => Math.max(0, lockedUntil - now),
    fail: (now = Date.now()) => {
      fails += 1;
      if (fails >= free)
        lockedUntil = now + Math.min(baseMs * 2 ** (fails - free), maxMs);
    },
    ok: () => {
      fails = 0;
      lockedUntil = 0;
    },
  };
}

const validPin = (pin) =>
  typeof pin === "string" && pin.length >= 4 && pin.length <= 64;

module.exports = {
  hashPin,
  verifyPin,
  newSecret,
  signToken,
  verifyToken,
  createThrottle,
  validPin,
};
