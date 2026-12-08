"use strict";
const request = require("supertest");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const { toPaisa } = require("../src/lib/money");

const fresh = () => request(createApp({ store: new FileStore(null) }));

async function setup(api) {
  const mk = async (economicCode, description, distribution) =>
    (
      await api
        .post("/api/budgets")
        .send({ economicCode, description, distribution, withdrawal: "0" })
    ).body.data;
  await mk("3111101", "বেতন", "100000");
  await mk("3211106", "আপ্যায়ন", "30000");
  const bill = async (billNo, economicCode, amount, billDate) =>
    (
      await api
        .post("/api/bills")
        .send({ billNo, billDate, vendor: "ক", economicCode, amount })
    ).body.data;
  const a = await bill("A", "3111101", "10000", "2026-03-10");
  const b = await bill("B", "3211106", "6000", "2026-04-05");
  await bill("C", "3211106", "1000", "2026-04-06");
  await api.post("/api/payments").send({
    billId: a.id,
    amount: "4000",
    paymentDate: "2026-03-15",
    method: "Cash",
  });
  await api.post("/api/payments").send({
    billId: b.id,
    amount: "2000",
    paymentDate: "2026-04-10",
    method: "Cash",
  });
  await api
    .post("/api/documents")
    .send({ docType: "Memo", docDate: "2026-03-02", subject: "ক" });
}
const sum = async (api, qs) =>
  (await api.get(`/api/reports/summary?${qs}`)).body.data;

describe("Reports: কোড অনুযায়ী ফিল্টার", () => {
  test("কোড না দিলে আগের মতোই সব কোড ধরা হয়", async () => {
    const api = fresh();
    await setup(api);
    const r = await sum(api, "period=all");
    expect(r.code).toBe("");
    expect(r.cards.totalBudget).toBe(toPaisa(130000));
    expect(r.cards.totalBills.count).toBe(3);
    expect(r.cards.totalBills.amount).toBe(toPaisa(17000));
    expect(r.extra.paidInPeriod).toBe(toPaisa(6000));
  });

  test("এক কোড: বাজেট, বিল, পরিশোধ, ব্যয়ের অংশ শুধু ওই কোডের", async () => {
    const api = fresh();
    await setup(api);
    const r = await sum(api, "period=all&code=3211106");
    expect(r.code).toBe("3211106");
    expect(r.cards.totalBudget).toBe(toPaisa(30000));
    expect(r.cards.totalBills.count).toBe(2);
    expect(r.cards.totalBills.amount).toBe(toPaisa(7000));
    expect(r.extra.paidInPeriod).toBe(toPaisa(2000));
    expect(r.extra.actualAll).toBe(toPaisa(2000));
    expect(r.extra.pendingAll).toBe(toPaisa(5000));
    // অবশিষ্ট = ৩০,০০০ − ২,০০০ − ৫,০০০
    expect(r.cards.remainingBudget).toBe(toPaisa(23000));
  });

  test("কোড ধরে সব কোডের যোগফল সবার যোগফলের সাথে মেলে", async () => {
    const api = fresh();
    await setup(api);
    const all = await sum(api, "period=all");
    const x = await sum(api, "period=all&code=3111101");
    const y = await sum(api, "period=all&code=3211106");
    expect(x.cards.totalBudget + y.cards.totalBudget).toBe(
      all.cards.totalBudget,
    );
    expect(x.cards.remainingBudget + y.cards.remainingBudget).toBe(
      all.cards.remainingBudget,
    );
    expect(x.cards.totalBills.amount + y.cards.totalBills.amount).toBe(
      all.cards.totalBills.amount,
    );
    expect(x.extra.paidInPeriod + y.extra.paidInPeriod).toBe(
      all.extra.paidInPeriod,
    );
  });

  test("কোড নেই এমন বিভাগ (Documents) বদলায় না", async () => {
    const api = fresh();
    await setup(api);
    const r = await sum(api, "period=all&code=3211106");
    expect(r.cards.documents).toBe(1);
  });

  test("Yearly: মাস শেষের হিসাবও ওই কোডের, বছরের শেষ মাস মোটের সাথে মেলে", async () => {
    const api = fresh();
    await setup(api);
    const r = await sum(api, "period=yearly&year=2026&code=3211106");
    const dec = r.budgetMonths[11];
    expect(dec.actual).toBe(toPaisa(2000));
    expect(dec.pending).toBe(toPaisa(5000));
    expect(dec.remaining).toBe(toPaisa(23000));
    // মার্চে এই কোডের কোনো বিল নেই
    expect(r.budgetMonths[2]).toMatchObject({
      actual: 0,
      pending: 0,
      remaining: toPaisa(30000),
    });
    expect(r.months[3].billAmount).toBe(toPaisa(7000)); // এপ্রিল
  });

  test("নেই এমন কোড দিলে সব শূন্য, ক্র্যাশ নয়", async () => {
    const api = fresh();
    await setup(api);
    const r = await sum(api, "period=all&code=9999999");
    expect(r.cards.totalBudget).toBe(0);
    expect(r.cards.totalBills.count).toBe(0);
  });

  test("Export (Excel ও PDF) কোড নিয়ে চলে", async () => {
    const api = fresh();
    await setup(api);
    const x = await api
      .get("/api/reports/export?period=all&code=3211106&format=xlsx")
      .buffer(true)
      .parse((res, cb) => {
        const c = [];
        res.on("data", (d) => c.push(d));
        res.on("end", () => cb(null, Buffer.concat(c)));
      });
    expect(x.status).toBe(200);
    expect(x.body.slice(0, 2).toString()).toBe("PK");
    const p = await api
      .get("/api/reports/export?period=all&code=3211106&format=pdf")
      .buffer(true)
      .parse((res, cb) => {
        const c = [];
        res.on("data", (d) => c.push(d));
        res.on("end", () => cb(null, Buffer.concat(c)));
      });
    expect(p.status).toBe(200);
    expect(p.body.slice(0, 4).toString()).toBe("%PDF");
  });
});
