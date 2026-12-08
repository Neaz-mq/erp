"use strict";
const request = require("supertest");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const { importBackup } = require("../src/import-backup");

const mk = () => {
  const store = new FileStore(null);
  return { store, api: request(createApp({ store })) };
};

async function sample() {
  const a = mk();
  await a.api
    .post("/api/budgets")
    .send({
      economicCode: "3255101",
      description: "মুদ্রণ",
      distribution: "200000",
      withdrawal: "0",
    });
  const b = (
    await a.api
      .post("/api/bills")
      .send({
        billNo: "B-1",
        billDate: "2026-11-03",
        vendor: "ক",
        economicCode: "3255101",
        amount: "60000",
      })
  ).body.data;
  await a.api
    .post("/api/payments")
    .send({
      billId: b.id,
      amount: "35000",
      paymentDate: "2026-11-10",
      method: "Cash",
    });
  await a.api
    .post("/api/management")
    .send({
      description: "আয়",
      type: "Amount",
      flow: "Income",
      amount: "50000",
      disbursedDate: "2026-10-01",
    });
  await a.api
    .put("/api/settings")
    .send({ officeName: "নমুনা অফিস", address: "ঢাকা" });
  return { ...a, backup: (await a.api.get("/api/backup")).body };
}

describe("ব্যাকআপ থেকে ডেটা বসানো", () => {
  test("ফাঁকা ডেটাবেসে বসালে সব মেলে (ডেটা, আইডি, হিসাব, সেটিংস)", async () => {
    const src = await sample();
    const dst = mk();
    const counts = await importBackup(dst.store, src.backup);
    expect(counts).toMatchObject({
      budgets: 1,
      bills: 1,
      payments: 1,
      management: 1,
    });
    for (const n of ["budgets", "bills", "payments", "management"]) {
      expect((await dst.api.get(`/api/${n}`)).body.data).toEqual(
        (await src.api.get(`/api/${n}`)).body.data,
      );
    }
    expect((await dst.api.get("/api/dashboard")).body.data).toEqual(
      (await src.api.get("/api/dashboard")).body.data,
    );
    const s = (await dst.api.get("/api/settings")).body.data;
    expect(s.officeName).toBe("নমুনা অফিস");
    expect(s.address).toBe("ঢাকা");
  });
  test("আগে থেকে ডেটা থাকলে --replace ছাড়া থামে, ডেটা অক্ষত", async () => {
    const src = await sample();
    const dst = mk();
    await importBackup(dst.store, src.backup);
    await expect(importBackup(dst.store, src.backup)).rejects.toThrow(
      /আগে থেকে ডেটা আছে/,
    );
    expect((await dst.api.get("/api/bills")).body.data).toHaveLength(1);
  });
  test("--replace আগের ডেটা মুছে নতুন বসায়, দ্বিগুণ হয় না", async () => {
    const src = await sample();
    const dst = mk();
    await dst.api
      .post("/api/documents")
      .send({ docType: "Memo", docDate: "2026-01-01", subject: "পুরোনো" });
    await importBackup(dst.store, src.backup, { replace: true });
    expect((await dst.api.get("/api/documents")).body.data).toHaveLength(0);
    expect((await dst.api.get("/api/bills")).body.data).toHaveLength(1);
    await importBackup(dst.store, src.backup, { replace: true });
    expect((await dst.api.get("/api/bills")).body.data).toHaveLength(1);
    expect((await dst.api.get("/api/payments")).body.data).toHaveLength(1);
  });
  test("ব্যাকআপে PIN-এর চিহ্ন থাকলেও ঢোকে না", async () => {
    const src = await sample();
    const dst = mk();
    const evil = {
      ...src.backup,
      settings: {
        ...src.backup.settings,
        pinHash: "aa:bb",
        authSecret: "x",
        pinEnabled: true,
      },
    };
    await importBackup(dst.store, evil);
    expect((await dst.api.get("/api/auth/status")).body.required).toBe(false);
    expect((await dst.api.get("/api/budgets")).status).toBe(200);
  });
  test("ভুল ফাইল বাতিল", async () => {
    const dst = mk();
    await expect(
      importBackup(dst.store, { app: "other", data: {} }),
    ).rejects.toThrow(/ব্যাকআপ ফাইল নয়/);
    await expect(importBackup(dst.store, null)).rejects.toThrow();
    await expect(
      importBackup(dst.store, { app: "smart-office-erp" }),
    ).rejects.toThrow();
  });
});
