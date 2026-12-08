"use strict";
const request = require("supertest");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const { createMemoryStorage, MAX_BYTES } = require("../src/lib/files");

const fresh = () => {
  const store = new FileStore(null);
  const files = createMemoryStorage();
  return { store, files, api: request(createApp({ store, files })) };
};
const mkDoc = async (api) =>
  (
    await api
      .post("/api/documents")
      .send({ docType: "Memo", docDate: "2026-11-01", subject: "পরীক্ষা" })
  ).body.data;
const upload = (api, col, id, name, buf) =>
  api
    .post(`/api/${col}/${id}/attachments?name=${encodeURIComponent(name)}`)
    .set("Content-Type", "application/octet-stream")
    .send(buf);

describe("ফাইল সংযুক্তি", () => {
  test("আপলোড, তালিকায় দেখা (ref ছাড়া), খোলা ও ডাউনলোড", async () => {
    const { api, files } = fresh();
    const d = await mkDoc(api);
    const r = await upload(
      api,
      "documents",
      d.id,
      "চিঠি.pdf",
      Buffer.from("%PDF-1.4 test"),
    );
    expect(r.status).toBe(201);
    expect(r.body.data).toMatchObject({
      name: "চিঠি.pdf",
      size: 13,
      mime: "application/pdf",
    });
    expect(r.body.data.ref).toBeUndefined();
    expect(files.m.size).toBe(1);

    const got = (await api.get(`/api/documents/${d.id}`)).body.data;
    expect(got.attachments).toHaveLength(1);
    expect(got.attachments[0].ref).toBeUndefined();
    const list = (await api.get("/api/documents")).body.data;
    expect(list[0].attachments[0].ref).toBeUndefined();

    const open = await api.get(
      `/api/documents/${d.id}/attachments/${r.body.data.id}`,
    );
    expect(open.status).toBe(200);
    expect(open.headers["content-type"]).toMatch(/application\/pdf/);
    expect(open.headers["content-disposition"]).toMatch(/^inline/);
    expect(open.body.toString()).toBe("%PDF-1.4 test");
    const dl = await api.get(
      `/api/documents/${d.id}/attachments/${r.body.data.id}?download=1`,
    );
    expect(dl.headers["content-disposition"]).toMatch(
      /^attachment; filename\*=UTF-8''/,
    );
  });

  test("Word ফাইল সবসময় attachment হিসেবে নামে", async () => {
    const { api } = fresh();
    const d = await mkDoc(api);
    const r = await upload(api, "documents", d.id, "a.docx", Buffer.from("x"));
    const g = await api.get(
      `/api/documents/${d.id}/attachments/${r.body.data.id}`,
    );
    expect(g.headers["content-disposition"]).toMatch(/^attachment/);
  });

  test("৫ MB-এর বেশি, ভুল ধরন ও ফাঁকা ফাইল বাতিল", async () => {
    const { api, files } = fresh();
    const d = await mkDoc(api);
    expect(
      (
        await upload(
          api,
          "documents",
          d.id,
          "big.pdf",
          Buffer.alloc(MAX_BYTES + 1),
        )
      ).status,
    ).toBe(413);
    expect(
      (await upload(api, "documents", d.id, "virus.exe", Buffer.from("x")))
        .status,
    ).toBe(400);
    expect(
      (await upload(api, "documents", d.id, "empty.pdf", Buffer.alloc(0)))
        .status,
    ).toBe(400);
    expect(files.m.size).toBe(0);
  });

  test("ঠিক ৫ MB চলে", async () => {
    const { api } = fresh();
    const d = await mkDoc(api);
    expect(
      (await upload(api, "documents", d.id, "ok.pdf", Buffer.alloc(MAX_BYTES)))
        .status,
    ).toBe(201);
  });

  test("নেই এমন রেকর্ড ৪০৪, যে সংগ্রহে ফাইল নেই (budgets) ৪০৪", async () => {
    const { api } = fresh();
    expect(
      (await upload(api, "documents", "nope", "a.pdf", Buffer.from("x")))
        .status,
    ).toBe(404);
    expect(
      (await upload(api, "budgets", "x", "a.pdf", Buffer.from("x"))).status,
    ).toBe(404);
    expect(
      (await upload(api, "payments", "x", "a.pdf", Buffer.from("x"))).status,
    ).toBe(404);
  });

  test("ফাইল মুছলে স্টোরেজ ও তালিকা থেকে যায়, অন্য ফাইল থাকে", async () => {
    const { api, files } = fresh();
    const d = await mkDoc(api);
    const a = (await upload(api, "documents", d.id, "a.pdf", Buffer.from("1")))
      .body.data;
    await upload(api, "documents", d.id, "b.png", Buffer.from("2"));
    expect(
      (await api.delete(`/api/documents/${d.id}/attachments/${a.id}`)).status,
    ).toBe(200);
    expect(files.m.size).toBe(1);
    const got = (await api.get(`/api/documents/${d.id}`)).body.data;
    expect(got.attachments.map((x) => x.name)).toEqual(["b.png"]);
    expect(
      (await api.get(`/api/documents/${d.id}/attachments/${a.id}`)).status,
    ).toBe(404);
  });

  test("রেকর্ড মুছলে তার সব ফাইলও স্টোরেজ থেকে যায়", async () => {
    const { api, files } = fresh();
    const d = await mkDoc(api);
    await upload(api, "documents", d.id, "a.pdf", Buffer.from("1"));
    await upload(api, "documents", d.id, "b.pdf", Buffer.from("2"));
    expect(files.m.size).toBe(2);
    await api.delete(`/api/documents/${d.id}`);
    expect(files.m.size).toBe(0);
  });

  test("রেকর্ড সম্পাদনা (PUT) করলে সংযুক্তি হারায় না", async () => {
    const { api } = fresh();
    const d = await mkDoc(api);
    await upload(api, "documents", d.id, "a.pdf", Buffer.from("1"));
    await api.put(`/api/documents/${d.id}`).send({ subject: "নতুন বিষয়" });
    const got = (await api.get(`/api/documents/${d.id}`)).body.data;
    expect(got.subject).toBe("নতুন বিষয়");
    expect(got.attachments).toHaveLength(1);
  });

  test("একটি রেকর্ডে সর্বোচ্চ ১০টি ফাইল", async () => {
    const { api } = fresh();
    const d = await mkDoc(api);
    for (let i = 0; i < 10; i++)
      expect(
        (await upload(api, "documents", d.id, `f${i}.txt`, Buffer.from("x")))
          .status,
      ).toBe(201);
    expect(
      (await upload(api, "documents", d.id, "f10.txt", Buffer.from("x")))
        .status,
    ).toBe(409);
  });

  test("Bill, Estimate, Tender, Management-এও কাজ করে", async () => {
    const { api } = fresh();
    await api
      .post("/api/budgets")
      .send({ economicCode: "3111101", distribution: "100000" });
    const bill = (
      await api
        .post("/api/bills")
        .send({
          billNo: "B1",
          billDate: "2026-03-10",
          economicCode: "3111101",
          amount: "1000",
        })
    ).body.data;
    const est = (
      await api
        .post("/api/estimates")
        .send({ estimateNo: "E1", date: "2026-03-10", projectName: "p" })
    ).body.data;
    const ten = (
      await api
        .post("/api/tenders")
        .send({ tenderId: "T1", date: "2026-03-10", tenderName: "t" })
    ).body.data;
    const man = (
      await api
        .post("/api/management")
        .send({ description: "নথি", type: "Documents" })
    ).body.data;
    for (const [col, id] of [
      ["bills", bill.id],
      ["estimates", est.id],
      ["tenders", ten.id],
      ["management", man.id],
    ])
      expect(
        (await upload(api, col, id, "x.jpg", Buffer.from("i"))).status,
      ).toBe(201);
  });

  test("ব্যাকআপে সংযুক্তির তথ্য থাকে", async () => {
    const { api } = fresh();
    const d = await mkDoc(api);
    await upload(api, "documents", d.id, "a.pdf", Buffer.from("1"));
    const b = (await api.get("/api/backup")).body;
    expect(b.data.documents[0].attachments[0].name).toBe("a.pdf");
  });

  test("ফাইল স্টোরেজ চালু না থাকলে ৫০৩ ও বাংলা বার্তা", async () => {
    const store = new FileStore(null);
    const api = request(createApp({ store }));
    const d = (
      await api
        .post("/api/documents")
        .send({ docType: "Memo", docDate: "2026-11-01", subject: "x" })
    ).body.data;
    const r = await upload(api, "documents", d.id, "a.pdf", Buffer.from("1"));
    expect(r.status).toBe(503);
    expect(r.body.error).toMatch(/ফাইল সংরক্ষণ চালু নেই/);
  });

  test("PIN চালু থাকলে লগইন ছাড়া ফাইল খোলা/আপলোড বন্ধ", async () => {
    const { api } = fresh();
    const d = await mkDoc(api);
    const a = (await upload(api, "documents", d.id, "a.pdf", Buffer.from("1")))
      .body.data;
    const pin = await api.put("/api/auth/pin").send({ newPin: "1234" });
    expect(pin.status).toBe(200);
    expect(
      (await api.get(`/api/documents/${d.id}/attachments/${a.id}`)).status,
    ).toBe(401);
    expect(
      (await upload(api, "documents", d.id, "b.pdf", Buffer.from("2"))).status,
    ).toBe(401);
    const ok = await api
      .get(`/api/documents/${d.id}/attachments/${a.id}`)
      .set("Authorization", `Bearer ${pin.body.token}`);
    expect(ok.status).toBe(200);
  });
});
