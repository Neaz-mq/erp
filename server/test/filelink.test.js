"use strict";
const request = require("supertest");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const { createMemoryStorage } = require("../src/lib/files");

const mk = (opts = {}) => {
  const store = new FileStore(null);
  const files = createMemoryStorage();
  return { store, files, api: request(createApp({ store, files, ...opts })) };
};
const bin = (r) =>
  r.buffer(true).parse((res, cb) => {
    const c = [];
    res.on("data", (d) => c.push(d));
    res.on("end", () => cb(null, Buffer.concat(c)));
  });
const bearer = (t) => ({ Authorization: `Bearer ${t}` });

async function withDoc(ctx, headers = {}) {
  const d = (
    await ctx.api
      .post("/api/documents")
      .set(headers)
      .send({ docType: "Memo", docDate: "2026-11-01", subject: "লিংক" })
  ).body.data;
  const up = await ctx.api
    .post(
      `/api/documents/${d.id}/attachments?name=${encodeURIComponent("নথি ১.pdf")}`,
    )
    .set(headers)
    .set("Content-Type", "application/octet-stream")
    .send(Buffer.from("%PDF-1.4 লিংক"));
  expect(up.status).toBe(201);
  return { doc: d, att: up.body.data };
}

describe("ফাইল খোলার ছোট মেয়াদের লিংক", () => {
  test("লিংক পাওয়া যায়, শেষে ফাইলের নাম থাকে, আর লিংক দিয়ে ফাইল খোলে", async () => {
    const c = mk();
    const { doc, att } = await withDoc(c);
    const r = await c.api.post(
      `/api/documents/${doc.id}/attachments/${att.id}/link`,
    );
    expect(r.status).toBe(200);
    const url = r.body.data.url;
    expect(url).toMatch(/^\/api\/files\/[^/]+\/[^/]+$/);
    expect(decodeURIComponent(url.split("/").pop())).toBe("নথি ১.pdf");
    expect(r.body.data.expiresIn).toBe(120);
    const f = await bin(c.api.get(url));
    expect(f.status).toBe(200);
    expect(f.headers["content-type"]).toMatch(/application\/pdf/);
    expect(f.headers["content-disposition"]).toMatch(/^inline;/);
    expect(f.headers["cache-control"]).toMatch(/no-store/);
    expect(f.body.toString("utf8")).toBe("%PDF-1.4 লিংক");
  });

  test("PIN চালু থাকলে লিংক চাইতে লগইন লাগে; লিংক নিজে লগইন ছাড়াই চলে", async () => {
    const c = mk();
    const pin = await c.api.put("/api/auth/pin").send({ newPin: "1234" });
    const h = bearer(pin.body.token);
    const { doc, att } = await withDoc(c, h);
    const base = `/api/documents/${doc.id}/attachments/${att.id}`;
    expect((await c.api.post(`${base}/link`)).status).toBe(401);
    expect((await c.api.get(base)).status).toBe(401); // সরাসরি ফাইল আগের মতোই সুরক্ষিত
    const r = await c.api.post(`${base}/link`).set(h);
    expect(r.status).toBe(200);
    expect((await bin(c.api.get(r.body.data.url))).status).toBe(200);
    // অন্য রুট এই ছাড়ে খোলে না
    expect((await c.api.get("/api/documents")).status).toBe(401);
  });

  test("ভুল, বদলানো বা অন্যের টোকেনে ফাইল মেলে না", async () => {
    const c = mk();
    const { doc, att } = await withDoc(c);
    const url = (
      await c.api.post(`/api/documents/${doc.id}/attachments/${att.id}/link`)
    ).body.data.url;
    const [, , , token, name] = url.split("/");
    const bad = [
      `/api/files/${token}x/${name}`,
      `/api/files/${token.replace(/^./, (ch) => (ch === "a" ? "b" : "a"))}/${name}`,
      `/api/files/${token.split(".")[0]}/${name}`,
      `/api/files/abc.def/${name}`,
      `/api/files/${token}.extra/${name}`,
    ];
    for (const u of bad) expect((await c.api.get(u)).status).toBe(403);
    // নাম বদলালেও আসল ফাইলই আসে (নাম শুধু দেখানোর জন্য)
    const f = await bin(c.api.get(`/api/files/${token}/অন্য.pdf`));
    expect(f.status).toBe(200);
    expect(f.headers["content-disposition"]).toContain(
      encodeURIComponent("নথি ১.pdf"),
    );
  });

  test("মেয়াদ শেষ হলে লিংক চলে না", async () => {
    const c = mk({ linkTtlMs: -1 });
    const { doc, att } = await withDoc(c);
    const url = (
      await c.api.post(`/api/documents/${doc.id}/attachments/${att.id}/link`)
    ).body.data.url;
    const r = await c.api.get(url);
    expect(r.status).toBe(403);
    expect(r.body.error).toMatch(/মেয়াদ/);
  });

  test("ফাইল মুছে গেলে বা নথি না থাকলে ৪০৪", async () => {
    const c = mk();
    const { doc, att } = await withDoc(c);
    const base = `/api/documents/${doc.id}/attachments/${att.id}`;
    const url = (await c.api.post(`${base}/link`)).body.data.url;
    await c.api.delete(base);
    expect((await c.api.get(url)).status).toBe(404);
    expect((await c.api.post(`${base}/link`)).status).toBe(404);
    expect(
      (await c.api.post(`/api/documents/nai/attachments/x/link`)).status,
    ).toBe(404);
    expect((await c.api.post(`/api/bills/x/attachments/y/link`)).status).toBe(
      404,
    ); // সংযুক্তি নেই এমন সংগ্রহ
  });
});
