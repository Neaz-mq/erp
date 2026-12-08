"use strict";
const request = require("supertest");
const JSZip = require("jszip");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const { createMemoryStorage } = require("../src/lib/files");

const fresh = (withFiles = true) => {
  const store = new FileStore(null);
  const files = withFiles ? createMemoryStorage() : null;
  return { store, files, api: request(createApp({ store, files })) };
};
const bin = (r) => {
  r.buffer(true).parse((res, cb) => {
    const c = [];
    res.on("data", (d) => c.push(d));
    res.on("end", () => cb(null, Buffer.concat(c)));
  });
  return r;
};
const mkDoc = async (api, subject = "পরীক্ষা") =>
  (
    await api
      .post("/api/documents")
      .send({ docType: "Memo", docDate: "2026-11-01", subject })
  ).body.data;
const attach = (api, id, name, text) =>
  api
    .post(`/api/documents/${id}/attachments?name=${encodeURIComponent(name)}`)
    .set("Content-Type", "application/octet-stream")
    .send(Buffer.from(text));
const restore = (api, buf) =>
  api
    .post("/api/restore")
    .set("Content-Type", "application/octet-stream")
    .send(buf);

describe("ফাইলসহ ব্যাকআপ ও Restore", () => {
  test("ZIP ব্যাকআপে ডেটা ও ফাইল থাকে; অন্য ফাঁকা সিস্টেমে Restore করলে সবই ফেরে", async () => {
    const a = fresh();
    const d = await mkDoc(a.api, "চিঠি");
    await attach(a.api, d.id, "চিঠি.pdf", "%PDF-1.4 আসল");
    const r = await bin(a.api.get("/api/backup?files=1"));
    expect(r.status).toBe(200);
    expect(r.headers["content-type"]).toMatch(/application\/zip/);
    expect(r.headers["content-disposition"]).toMatch(
      /smart-office-erp-backup-\d{4}-\d{2}-\d{2}\.zip/,
    );
    const zip = await JSZip.loadAsync(r.body);
    const names = Object.keys(zip.files);
    expect(names).toContain("backup.json");
    expect(
      names.filter((n) => n.startsWith("files/") && !zip.files[n].dir),
    ).toHaveLength(1);

    const b = fresh(); // সম্পূর্ণ আলাদা ডেটা ও আলাদা ফাইল-স্টোরেজ
    const rr = await restore(b.api, r.body);
    expect(rr.status).toBe(200);
    expect(rr.body.data.files).toBe(1);
    const docs = (await b.api.get("/api/documents")).body.data;
    expect(docs).toHaveLength(1);
    expect(docs[0].subject).toBe("চিঠি");
    expect(docs[0].attachments).toHaveLength(1);
    expect(docs[0].attachments[0].ref).toBeUndefined();
    const f = await bin(
      b.api.get(
        `/api/documents/${docs[0].id}/attachments/${docs[0].attachments[0].id}`,
      ),
    );
    expect(f.status).toBe(200);
    expect(f.body.toString("utf8")).toBe("%PDF-1.4 আসল");
  });

  test("Restore আগের ডেটা মুছে দেয় এবং আগের অনাথ ফাইলও স্টোরেজ থেকে মোছে", async () => {
    const a = fresh();
    const d1 = await mkDoc(a.api, "ব্যাকআপের নথি");
    await attach(a.api, d1.id, "এক.pdf", "%PDF one");
    const zip = (await bin(a.api.get("/api/backup?files=1"))).body;

    const d2 = await mkDoc(a.api, "পরে বানানো");
    await attach(a.api, d2.id, "দুই.pdf", "%PDF two");
    expect(a.files.m.size).toBe(2);

    const rr = await restore(a.api, zip);
    expect(rr.status).toBe(200);
    const docs = (await a.api.get("/api/documents")).body.data;
    expect(docs.map((x) => x.subject)).toEqual(["ব্যাকআপের নথি"]);
    expect(a.files.m.size).toBe(1); // "পরে বানানো" নথির ফাইল মুছেছে, ব্যাকআপেরটা আছে
    const f = await bin(
      a.api.get(
        `/api/documents/${docs[0].id}/attachments/${docs[0].attachments[0].id}`,
      ),
    );
    expect(f.body.toString("utf8")).toBe("%PDF one");
  });

  test("শুধু JSON ব্যাকআপও Restore হয় (ফাইলের তথ্য আগের মতো থাকে)", async () => {
    const a = fresh();
    const d = await mkDoc(a.api, "জেসন");
    await attach(a.api, d.id, "x.pdf", "%PDF x");
    const j = (await a.api.get("/api/backup")).body;
    await a.api.delete(
      `/api/documents/${d.id}/attachments/${(await a.api.get("/api/documents")).body.data[0].attachments[0].id}`,
    );
    await mkDoc(a.api, "অতিরিক্ত");
    const rr = await restore(a.api, Buffer.from(JSON.stringify(j)));
    expect(rr.status).toBe(200);
    const docs = (await a.api.get("/api/documents")).body.data;
    expect(docs.map((x) => x.subject)).toEqual(["জেসন"]);
  });

  test("ভুল/অন্য ধরনের ফাইল দিলে ৪০০ আর আগের ডেটা অক্ষত", async () => {
    const a = fresh();
    await mkDoc(a.api, "থাকবে");
    for (const body of [
      Buffer.from("এটা ব্যাকআপ নয়"),
      Buffer.from(JSON.stringify({ app: "other", data: {} })),
      Buffer.from(JSON.stringify({ hello: 1 })),
    ]) {
      const r = await restore(a.api, body);
      expect(r.status).toBe(400);
    }
    const z = new JSZip();
    z.file("something.txt", "x");
    const r = await restore(
      a.api,
      await z.generateAsync({ type: "nodebuffer" }),
    );
    expect(r.status).toBe(400); // backup.json নেই
    expect((await a.api.get("/api/documents")).body.data).toHaveLength(1);
  });

  test("ফাইল সংরক্ষণ চালু না থাকলে ZIP Restore ৫০৩ দেয়, ডেটা অক্ষত থাকে", async () => {
    const a = fresh();
    const d = await mkDoc(a.api, "ফাইলসহ");
    await attach(a.api, d.id, "y.pdf", "%PDF y");
    const zip = (await bin(a.api.get("/api/backup?files=1"))).body;
    const b = fresh(false);
    await mkDoc(b.api, "আগের");
    const r = await restore(b.api, zip);
    expect(r.status).toBe(503);
    expect(
      (await b.api.get("/api/documents")).body.data.map((x) => x.subject),
    ).toEqual(["আগের"]);
    expect((await bin(b.api.get("/api/backup?files=1"))).status).toBe(503);
    expect((await b.api.get("/api/backup")).status).toBe(200); // শুধু JSON চলে
  });

  test("ব্যাকআপের সময় আনা না যাওয়া ফাইল তালিকায় লেখা থাকে, বাকিটা ঠিক চলে", async () => {
    const a = fresh();
    const d = await mkDoc(a.api, "একটা হারানো");
    await attach(a.api, d.id, "ভালো.pdf", "%PDF ok");
    await attach(a.api, d.id, "হারানো.pdf", "%PDF gone");
    const row = (await a.api.get("/api/documents")).body.data[0];
    const lost = (await a.store.collection("documents").get(d.id))
      .attachments[1];
    a.files.m.delete(lost.ref);
    const r = await bin(a.api.get("/api/backup?files=1"));
    expect(r.status).toBe(200);
    const zip = await JSZip.loadAsync(r.body);
    const j = JSON.parse(await zip.file("backup.json").async("string"));
    expect(j.missingFiles).toEqual([
      { collection: "documents", record: d.id, name: "হারানো.pdf" },
    ]);
    const b = fresh();
    const rr = await restore(b.api, r.body);
    expect(rr.body.data).toMatchObject({ files: 1, skipped: 1 });
    expect(
      (await b.api.get("/api/documents")).body.data[0].attachments,
    ).toHaveLength(1);
    expect(row.attachments).toHaveLength(2);
  });

  test("ব্যাকআপ ও Restore-এর তারিখ ও হিসাব Settings-এ জমা হয়; PIN ব্যাকআপে যায় না", async () => {
    const a = fresh();
    const d = await mkDoc(a.api);
    await attach(a.api, d.id, "z.pdf", "%PDF z");
    expect(
      (await a.api.get("/api/settings")).body.data.lastBackup,
    ).toBeUndefined();
    const zip = (await bin(a.api.get("/api/backup?files=1"))).body;
    let s = (await a.api.get("/api/settings")).body.data;
    expect(s.lastBackup).toMatchObject({
      kind: "zip",
      records: 1,
      files: 1,
      missing: 0,
    });
    expect(typeof s.lastBackup.at).toBe("string");
    await restore(a.api, zip);
    s = (await a.api.get("/api/settings")).body.data;
    expect(s.lastRestore).toMatchObject({ records: 1, files: 1, skipped: 0 });
    expect(s.lastBackup.kind).toBe("zip"); // Restore-এ আগের ব্যাকআপের তথ্য মোছে না
    const raw = JSON.stringify(
      JSON.parse(
        await (await JSZip.loadAsync(zip)).file("backup.json").async("string"),
      ),
    );
    expect(raw).not.toMatch(/pinHash|authSecret/);
    // সেটিংস PUT-এ এই তথ্য নষ্ট হয় না
    await a.api.put("/api/settings").send({ officeName: "নতুন নাম" });
    expect((await a.api.get("/api/settings")).body.data.lastBackup.kind).toBe(
      "zip",
    );
  });
});
