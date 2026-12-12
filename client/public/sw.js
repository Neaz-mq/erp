// Smart Office ERP: Service Worker (অফলাইন ধাপ ১)
// নেট বা সার্ভার না থাকলেও অ্যাপ খোলে: পাতা (index.html) ও JS/CSS/ফন্ট এখানে জমা থাকে।
// /api/... এখানে ধরা হয় না; ডেটার অফলাইন জমা অ্যাপের ভেতরে (IndexedDB, src/offline.js)।
const CACHE = "soe-shell-v1";
const SHELL = "/";

// প্রথমবারেই সব জমা: index.html, তার JS/CSS, আর CSS-এর ভেতরের ফন্ট
const assetsIn = (text) => [
  ...new Set(text.match(/\/assets\/[^"')\s]+/g) || []),
];
async function precache() {
  const c = await caches.open(CACHE);
  const html = await fetch(SHELL, { cache: "no-store" });
  if (!html.ok) return;
  const text = await html.clone().text();
  await c.put(SHELL, html);
  const first = assetsIn(text);
  await c.addAll(first);
  for (const css of first.filter((u) => u.endsWith(".css"))) {
    const r = await c.match(css);
    if (r) await c.addAll(assetsIn(await r.text())).catch(() => {});
  }
}
self.addEventListener("install", (e) => {
  e.waitUntil(precache().catch(() => {}));
  self.skipWaiting();
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

const put = (req, res) => {
  if (res && res.ok && res.type === "basic") {
    const copy = res.clone();
    caches.open(CACHE).then((c) => c.put(req, copy));
  }
  return res;
};

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith("/api/"))
    return;

  // পাতা খোলা (যেকোনো ঠিকানা): আগে নেট, না পেলে জমা index.html
  if (req.mode === "navigate") {
    e.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(CACHE).then((c) => c.put(SHELL, res.clone()));
          return res;
        })
        .catch(() => caches.match(SHELL)),
    );
    return;
  }
  // /assets/... (নামে hash থাকে, বদলায় না): আগে জমা, না থাকলে নেট থেকে এনে জমা
  if (url.pathname.startsWith("/assets/")) {
    e.respondWith(
      caches
        .match(req)
        .then((hit) => hit || fetch(req).then((res) => put(req, res))),
    );
    return;
  }
  // বাকি (manifest, আইকন): নেট, না পেলে জমা
  e.respondWith(
    fetch(req)
      .then((res) => put(req, res))
      .catch(() => caches.match(req)),
  );
});
