// অফলাইন (ধাপ ১: শুধু দেখা)।
// অনলাইনে প্রতিটি GET-এর উত্তর IndexedDB-তে জমা থাকে। সার্ভারে পৌঁছানো না গেলে সেই জমা
// উত্তর দেখানো হয়, আর অ্যাপ "অফলাইন" অবস্থা জানায় (সর্বশেষ মিলের সময়সহ)।
// খোঁজা/তারিখ-ফিল্টারের উত্তর আগে না খোলা থাকলে পুরো তালিকা থেকে এখানেই ফিল্টার করা হয়
// (সার্ভারের listRows-এর একই নিয়মে)।

const DB = "smart-office-erp";
const STORE = "cache";
const LAST_KEY = "last_sync_at";

// ---------- ছোট IndexedDB সহায়ক (বাড়তি প্যাকেজ ছাড়া) ----------
let dbp = null;
function openDb() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no idb"));
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((e) => {
    dbp = null;
    throw e;
  });
  return dbp;
}
async function idb(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req && req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
const idbGet = (k) => idb("readonly", (s) => s.get(k)).catch(() => undefined);
const idbPut = (k, v) => idb("readwrite", (s) => s.put(v, k)).catch(() => {});
export const clearCache = () =>
  idb("readwrite", (s) => s.clear()).catch(() => {});

// ---------- কী (URL) সাজানো ----------
// প্যারামিটার ক্রম বা ফাঁকা মানে আলাদা কী যেন না হয়
function cacheKey(url) {
  const u = new URL(url, "http://x");
  const p = new URLSearchParams();
  let keys = [...u.searchParams.keys()].sort();
  // রিপোর্টে যে প্যারামিটার সময়কালের জন্য কাজে লাগে না, সেগুলো বাদ
  if (u.pathname === "/api/reports/summary") {
    const per = u.searchParams.get("period") || "all";
    const use = {
      monthly: ["period", "year", "month", "code"],
      yearly: ["period", "year", "code"],
      all: ["period", "code"],
      range: ["period", "from", "to", "code"],
    }[per] || ["period", "code"];
    keys = keys.filter((k) => use.includes(k));
  }
  for (const k of keys) {
    const v = u.searchParams.get(k);
    if (v !== null && v !== "") p.set(k, v);
  }
  const qs = p.toString();
  return qs ? `${u.pathname}?${qs}` : u.pathname;
}

// ---------- নেটওয়ার্ক অবস্থা (React-এর বাইরে, subscribe করে শোনা যায়) ----------
const readLast = () => {
  try {
    return localStorage.getItem(LAST_KEY) || null;
  } catch {
    return null;
  }
};
let state = { offline: false, lastSync: readLast() };
const subs = new Set();
const emit = (patch) => {
  const next = { ...state, ...patch };
  if (next.offline === state.offline && next.lastSync === state.lastSync)
    return;
  state = next;
  subs.forEach((f) => f(state));
};
export const getNet = () => state;
export function subscribeNet(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
export function markOnline() {
  const at = new Date().toISOString();
  try {
    localStorage.setItem(LAST_KEY, at);
  } catch {
    /* ঠিক আছে */
  }
  // প্রতিটি অনুরোধে পুরো অ্যাপ নতুন করে আঁকা এড়াতে: অবস্থা বদলালে বা ৩০ সেকেন্ড পর পর
  const old = state.lastSync ? Date.parse(state.lastSync) : 0;
  if (state.offline || Date.now() - old > 30000)
    emit({ offline: false, lastSync: at });
}
export const markOffline = () => emit({ offline: true });
if (typeof window !== "undefined") {
  window.addEventListener("offline", markOffline);
  // নেট ফিরলে সার্ভার সত্যিই পাওয়া যায় কি না, পরের অনুরোধ দেখে ঠিক হবে; এখানে শুধু জানানো
  window.addEventListener("online", () =>
    window.dispatchEvent(new Event("net-back")),
  );
}

// ---------- জমা রাখা ও ফেরত আনা ----------
let metaCols = null; // /api/meta-এর collections (খোঁজার কলাম ও তারিখের ঘর জানতে)
export async function remember(url, json) {
  const key = cacheKey(url);
  if (key === "/api/meta" && json && json.collections)
    metaCols = json.collections;
  await idbPut(key, { at: new Date().toISOString(), json });
}

async function cols() {
  if (metaCols) return metaCols;
  const m = await idbGet("/api/meta");
  metaCols = (m && m.json && m.json.collections) || {};
  return metaCols;
}

/** সার্ভার না পেলে: জমা উত্তর, বা জমা পুরো তালিকা থেকে ফিল্টার করা উত্তর। না থাকলে null। */
export async function recall(url) {
  const key = cacheKey(url);
  const hit = await idbGet(key);
  if (hit) return hit.json;

  const u = new URL(url, "http://x");
  const parts = u.pathname.split("/").filter(Boolean); // ["api", col, id?]
  if (parts[0] !== "api" || parts.length < 2) return null;
  const C = await cols();
  const cfg = C[parts[1]];
  if (!cfg) return null;
  const base = await idbGet(`/api/${parts[1]}`);
  if (!base || !base.json || !Array.isArray(base.json.data)) return null;
  let rows = base.json.data;

  // একটি রেকর্ড: /api/bills/<id>
  if (parts.length === 3) {
    const row = rows.find((r) => r.id === parts[2]);
    return row ? { data: row } : null;
  }
  if (parts.length !== 2) return null;

  // তালিকা + খোঁজা/তারিখ/কলাম ফিল্টার
  const sp = u.searchParams;
  const q = (sp.get("q") || "").toLowerCase();
  if (q)
    rows = rows.filter((r) =>
      (cfg.search || []).some((k) =>
        String(r[k] ?? "")
          .toLowerCase()
          .includes(q),
      ),
    );
  const from = sp.get("from");
  const to = sp.get("to");
  const df = cfg.dateField;
  if (df && (from || to))
    rows = rows.filter(
      (r) => r[df] && (!from || r[df] >= from) && (!to || r[df] <= to),
    );
  for (const [k, v] of sp.entries()) {
    if (["q", "from", "to", "lang", "format"].includes(k) || v === "") continue;
    if ((cfg.fields || []).some((f) => f.name === k))
      rows = rows.filter((r) => String(r[k] ?? "") === String(v));
  }
  return { data: rows };
}

/** অনলাইনে থাকার সময় সব পাতার তালিকা আগেই জমা রাখা, যাতে না-খোলা পাতাও অফলাইনে দেখা যায় */
export async function prefetchAll(get, collections) {
  const now = new Date();
  const y = String(now.getFullYear());
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const urls = [
    ...Object.keys(collections || {}).map((c) => `/api/${c}`),
    "/api/dashboard",
    `/api/reports/summary?period=monthly&year=${y}&month=${m}`,
    `/api/reports/summary?period=yearly&year=${y}`,
    "/api/reports/summary?period=all",
  ];
  for (const u of urls) {
    try {
      await get(u);
    } catch {
      return; // অফলাইন হয়ে গেলে থামি
    }
  }
}
