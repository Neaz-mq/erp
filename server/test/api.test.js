"use strict";
const os = require("os");
const fs = require("fs");
const path = require("path");
const request = require("supertest");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const { toPaisa } = require("../src/lib/money");

const fresh = () => {
  const store = new FileStore(null);
  return { store, api: request(createApp({ store })) };
};

// নমুনা তৈরির সহায়ক
async function budget(api, over = {}) {
  const r = await api
    .post("/api/budgets")
    .send({
      economicCode: "3111101",
      description: "বেতন",
      distribution: "100000",
      withdrawal: "0",
      ...over,
    });
  expect(r.status).toBe(201);
  return r.body.data;
}
async function bill(api, over = {}) {
  return api
    .post("/api/bills")
    .send({
      billNo: "B-1",
      billDate: "2026-03-10",
      vendor: "ক",
      economicCode: "3111101",
      amount: "10000",
      ...over,
    });
}
async function pay(api, billId, amount, over = {}) {
  return api
    .post("/api/payments")
    .send({
      billId,
      amount,
      paymentDate: "2026-03-15",
      method: "Cash",
      ...over,
    });
}
const getBill = async (api, id) =>
  (await api.get(`/api/bills/${id}`)).body.data;
const getBudget = async (api, id) =>
  (await api.get(`/api/budgets/${id}`)).body.data;

describe("যাচাই (validation)", () => {
  test("প্রয়োজনীয় ঘর না থাকলে ৪০০ ও বাংলা বার্তা", async () => {
    const { api } = fresh();
    const r = await api.post("/api/documents").send({ docType: "Memo" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/তারিখ দিতে হবে/);
    expect(r.body.error).toMatch(/বিষয় দিতে হবে/);
  });
  test("ভুল তারিখ, ভুল enum ও ৩ দশমিক ঘরের টাকা বাতিল", async () => {
    const { api } = fresh();
    expect(
      (
        await api
          .post("/api/documents")
          .send({ docType: "Memo", docDate: "২০২৬", subject: "x" })
      ).status,
    ).toBe(400);
    expect(
      (
        await api
          .post("/api/documents")
          .send({ docType: "Other", docDate: "2026-01-01", subject: "x" })
      ).status,
    ).toBe(400);
    expect(
      (
        await api
          .post("/api/estimates")
          .send({
            estimateNo: "1",
            date: "2026-01-01",
            projectName: "p",
            amount: "10.123",
          })
      ).status,
    ).toBe(400);
  });
  test("টাকা পয়সায় জমা হয় (কমাসহ ইনপুটও)", async () => {
    const { api } = fresh();
    const r = await api
      .post("/api/estimates")
      .send({
        estimateNo: "E1",
        date: "2026-01-01",
        projectName: "পুকুর",
        amount: "1,250.75",
      });
    expect(r.status).toBe(201);
    expect(r.body.data.amount).toBe(125075);
  });
  test("অজানা সংগ্রহ ও অজানা রেকর্ডে ৪০৪", async () => {
    const { api } = fresh();
    expect((await api.get("/api/nothing")).status).toBe(404);
    expect((await api.get("/api/bills/xyz")).status).toBe(404);
    expect((await api.delete("/api/bills/xyz")).status).toBe(404);
  });
  test("ভাঙা JSON-এ ৪০০", async () => {
    const { api } = fresh();
    const r = await api
      .post("/api/documents")
      .set("Content-Type", "application/json")
      .send("{bad");
    expect(r.status).toBe(400);
  });
});

describe("সাধারণ CRUD, Search ও তারিখ ফিল্টার", () => {
  test("বানানো, বদলানো, খোঁজা, মোছা", async () => {
    const { api } = fresh();
    const c = await api
      .post("/api/documents")
      .send({
        docType: "Memo",
        refNo: "M-12",
        docDate: "2026-02-01",
        subject: "ছুটির নোটিশ",
        department: "প্রশাসন",
      });
    const id = c.body.data.id;
    await api
      .post("/api/documents")
      .send({
        docType: "Letter",
        refNo: "L-1",
        docDate: "2026-05-01",
        subject: "চিঠি",
      });

    expect((await api.get("/api/documents?q=M-12")).body.data).toHaveLength(1);
    expect((await api.get("/api/documents?q=ছুটি")).body.data).toHaveLength(1);
    expect(
      (await api.get("/api/documents?docType=Letter")).body.data,
    ).toHaveLength(1);
    expect(
      (await api.get("/api/documents?from=2026-04-01&to=2026-06-30")).body.data,
    ).toHaveLength(1);

    const u = await api
      .put(`/api/documents/${id}`)
      .send({ subject: "বদলানো বিষয়" });
    expect(u.body.data.subject).toBe("বদলানো বিষয়");
    expect(u.body.data.refNo).toBe("M-12"); // না-পাঠানো ঘর অক্ষত

    expect((await api.delete(`/api/documents/${id}`)).status).toBe(200);
    expect((await api.get("/api/documents")).body.data).toHaveLength(1);
  });
});

describe("Budget নিয়ম", () => {
  test("একই অর্থনৈতিক কোড দুবার হয় না (৪০৯)", async () => {
    const { api } = fresh();
    await budget(api);
    const r = await api.post("/api/budgets").send({ economicCode: "3111101" });
    expect(r.status).toBe(409);
  });
  test("নিজের কোড রেখে সম্পাদনা চলে, অন্যের কোডে বদলানো যায় না", async () => {
    const { api } = fresh();
    const a = await budget(api);
    const b = await budget(api, { economicCode: "3111102" });
    expect(
      (await api.put(`/api/budgets/${a.id}`).send({ description: "নতুন" }))
        .status,
    ).toBe(200);
    expect(
      (await api.put(`/api/budgets/${b.id}`).send({ economicCode: "3111101" }))
        .status,
    ).toBe(409);
  });
  test("বিল থাকা কোডের Budget মোছা যায় না", async () => {
    const { api } = fresh();
    const b = await budget(api);
    await bill(api);
    expect((await api.delete(`/api/budgets/${b.id}`)).status).toBe(409);
  });
});

describe("Budget ও Bill-এর স্বয়ংক্রিয় সংযোগ (HTTP পর্যায়ে, ১০,০০০ টাকার উদাহরণ)", () => {
  test("১০,০০০ টাকার বিল → প্রক্রিয়াধীন ১০,০০০, প্রকৃত ০; Budget-এ আপডেট", async () => {
    const { api } = fresh();
    const bd = await budget(api);
    const b = (await bill(api)).body.data;
    expect(b._status).toBe("Unpaid");
    expect(b._pending).toBe(toPaisa(10000));
    const row = await getBudget(api, bd.id);
    expect(row._pending).toBe(toPaisa(10000));
    expect(row._actual).toBe(0);
    expect(row._remaining).toBe(toPaisa(90000));
    expect(row._total).toBe(toPaisa(100000));
  });

  test("৪,০০০ দিলে প্রকৃত ৪,০০০ ও প্রক্রিয়াধীন ৬,০০০; বাকিটা দিলে প্রক্রিয়াধীন ০", async () => {
    const { api } = fresh();
    const bd = await budget(api);
    const b = (await bill(api)).body.data;
    expect((await pay(api, b.id, "4000")).status).toBe(201);
    let row = await getBudget(api, bd.id);
    expect(row._actual).toBe(toPaisa(4000));
    expect(row._pending).toBe(toPaisa(6000));
    expect(row._rate).toBe(4); // ৪,০০০ ÷ ১,০০,০০০
    expect((await getBill(api, b.id))._status).toBe("Partial");

    expect((await pay(api, b.id, "6000")).status).toBe(201);
    row = await getBudget(api, bd.id);
    expect(row._pending).toBe(0);
    expect(row._actual).toBe(toPaisa(10000));
    expect((await getBill(api, b.id))._status).toBe("Paid");
  });

  test("বিলের চেয়ে বেশি পরিশোধ ৪০৯ এবং কত পর্যন্ত দেওয়া যায় জানায়", async () => {
    const { api } = fresh();
    await budget(api);
    const b = (await bill(api)).body.data;
    await pay(api, b.id, "7000");
    const r = await pay(api, b.id, "3000.01");
    expect(r.status).toBe(409);
    expect(r.body.maxAllowed).toBe(toPaisa(3000));
  });

  test("একই কোডের অনেক বিল একসাথে যোগ হয়", async () => {
    const { api } = fresh();
    const bd = await budget(api);
    await bill(api, { billNo: "1", amount: "10000" });
    await bill(api, { billNo: "2", amount: "5000" });
    await bill(api, { billNo: "3", amount: "2500.50" });
    const row = await getBudget(api, bd.id);
    expect(row._pending).toBe(toPaisa(17500.5));
    expect(row._billCount).toBe(3);
  });

  test("Budget-এ নেই এমন কোডে বিল হয় না", async () => {
    const { api } = fresh();
    const r = await bill(api, { economicCode: "9999999" });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/Budget নেই/);
  });

  test("বিলের পরিমাণ বদলালে বা বিল বাতিল করলে Budget নিজে ঠিক হয়", async () => {
    const { api } = fresh();
    const bd = await budget(api);
    const b = (await bill(api)).body.data;
    await pay(api, b.id, "4000");
    await api.put(`/api/bills/${b.id}`).send({ amount: "8000" });
    expect((await getBudget(api, bd.id))._pending).toBe(toPaisa(4000));
    await api.put(`/api/bills/${b.id}`).send({ cancelled: true });
    const row = await getBudget(api, bd.id);
    expect(row._pending).toBe(0);
    expect(row._actual).toBe(0);
    expect((await getBill(api, b.id))._status).toBe("Cancelled");
  });

  test("আগের পরিশোধের চেয়ে কম পরিমাণে বিল বদলানো যায় না", async () => {
    const { api } = fresh();
    await budget(api);
    const b = (await bill(api)).body.data;
    await pay(api, b.id, "6000");
    expect(
      (await api.put(`/api/bills/${b.id}`).send({ amount: "5000" })).status,
    ).toBe(409);
  });

  test("পেমেন্ট থাকা বিল মোছা যায় না; পেমেন্ট মুছলে মোছা যায় ও হিসাব ফেরে", async () => {
    const { api } = fresh();
    const bd = await budget(api);
    const b = (await bill(api)).body.data;
    const p = (await pay(api, b.id, "4000")).body.data;
    expect((await api.delete(`/api/bills/${b.id}`)).status).toBe(409);
    await api.delete(`/api/payments/${p.id}`);
    expect((await getBudget(api, bd.id))._actual).toBe(0);
    expect((await api.delete(`/api/bills/${b.id}`)).status).toBe(200);
    expect((await getBudget(api, bd.id))._pending).toBe(0);
  });

  test("বাতিল বিলে পেমেন্ট হয় না", async () => {
    const { api } = fresh();
    await budget(api);
    const b = (await bill(api)).body.data;
    await api.put(`/api/bills/${b.id}`).send({ cancelled: true });
    expect((await pay(api, b.id, "100")).status).toBe(409);
  });

  test("বিল সবসময় নতুন হিসেবে শুরু হয় (cancelled পাঠিয়ে ফাঁকি দেওয়া যায় না)", async () => {
    const { api } = fresh();
    const bd = await budget(api);
    await bill(api, { cancelled: true });
    expect((await getBudget(api, bd.id))._pending).toBe(toPaisa(10000));
  });
});

describe("বাজেটের চেয়ে বিল বেশি হলে (নীতি Settings থেকে)", () => {
  const setup = async (policy) => {
    const { api } = fresh();
    await budget(api, { distribution: "10000" });
    await api.put("/api/settings").send({ budgetPolicy: policy });
    return api;
  };
  test("block: সংরক্ষণ হয় না", async () => {
    const api = await setup("block");
    const r = await bill(api, { amount: "15000" });
    expect(r.status).toBe(409);
    expect((await api.get("/api/bills")).body.data).toHaveLength(0);
  });
  test("warn: সংরক্ষণ হয়, সতর্কবার্তা আসে", async () => {
    const api = await setup("warn");
    const r = await bill(api, { amount: "15000" });
    expect(r.status).toBe(201);
    expect(r.body.warning).toMatch(/ঘাটতি/);
  });
  test("allow: কিছু বলে না", async () => {
    const api = await setup("allow");
    const r = await bill(api, { amount: "15000" });
    expect(r.status).toBe(201);
    expect(r.body.warning).toBeUndefined();
  });
  test("বিল বদলানোর সময় নিজের পুরনো পরিমাণ দুবার ধরা হয় না", async () => {
    const api = await setup("block");
    const b = (await bill(api, { amount: "9000" })).body.data;
    expect(
      (await api.put(`/api/bills/${b.id}`).send({ amount: "10000" })).status,
    ).toBe(200);
  });
  test("ভুল নীতির নাম বাতিল", async () => {
    const { api } = fresh();
    expect(
      (await api.put("/api/settings").send({ budgetPolicy: "maybe" })).status,
    ).toBe(400);
  });
});

describe("Management", () => {
  test("ক্রম নম্বর নিজে তৈরি হয়", async () => {
    const { api } = fresh();
    const a = await api
      .post("/api/management")
      .send({ description: "এক", type: "Documents" });
    const b = await api
      .post("/api/management")
      .send({ description: "দুই", type: "Others" });
    expect(a.body.data.srNo).toBe(1);
    expect(b.body.data.srNo).toBe(2);
  });
  test("Amount হলে আয়/ব্যয় ও টাকা লাগে; অন্য ধরনে ফাঁকা হয়ে যায়", async () => {
    const { api } = fresh();
    expect(
      (
        await api
          .post("/api/management")
          .send({ description: "x", type: "Amount", amount: "500" })
      ).status,
    ).toBe(400);
    expect(
      (
        await api
          .post("/api/management")
          .send({ description: "x", type: "Amount", flow: "Income" })
      ).status,
    ).toBe(400);
    const ok = await api
      .post("/api/management")
      .send({
        description: "x",
        type: "Amount",
        flow: "Income",
        amount: "500",
      });
    expect(ok.status).toBe(201);
    const other = await api
      .post("/api/management")
      .send({
        description: "y",
        type: "Others",
        flow: "Expense",
        amount: "99",
      });
    expect(other.body.data.flow).toBe("");
    expect(other.body.data.amount).toBe(0);
  });
});

describe("Reports ও Dashboard", () => {
  async function seed(api) {
    await budget(api, { distribution: "100000" });
    const b1 = (
      await bill(api, { billNo: "1", billDate: "2026-03-10", amount: "10000" })
    ).body.data;
    await bill(api, { billNo: "2", billDate: "2026-04-05", amount: "5000" });
    await bill(api, { billNo: "3", billDate: "2025-12-20", amount: "1000" });
    await pay(api, b1.id, "4000", { paymentDate: "2026-03-15" });
    await api
      .post("/api/documents")
      .send({ docType: "Memo", docDate: "2026-03-02", subject: "ক" });
    await api
      .post("/api/documents")
      .send({ docType: "Memo", docDate: "2026-04-02", subject: "খ" });
    await api
      .post("/api/tenders")
      .send({ tenderId: "T1", date: "2026-03-20", tenderName: "ক" });
    await api
      .post("/api/estimates")
      .send({ estimateNo: "E1", date: "2025-06-20", projectName: "ক" });
    await api
      .post("/api/management")
      .send({
        description: "আয়",
        type: "Amount",
        flow: "Income",
        amount: "700",
        disbursedDate: "2026-03-03",
      });
    await api
      .post("/api/management")
      .send({
        description: "ব্যয়",
        type: "Amount",
        flow: "Expense",
        amount: "200",
        disbursedDate: "2026-03-04",
      });
    await api
      .post("/api/management")
      .send({
        description: "কাজ ১",
        type: "Others",
        task: "Done",
        disbursedDate: "2026-03-05",
      });
    await api
      .post("/api/management")
      .send({
        description: "কাজ ২",
        type: "Others",
        task: "Remaining",
        disbursedDate: "2026-04-05",
      });
  }
  const sum = async (api, qs) =>
    (await api.get(`/api/reports/summary?${qs}`)).body.data;

  test("All-time: সব কার্ডের সংখ্যা ঠিক", async () => {
    const { api } = fresh();
    await seed(api);
    const { cards } = await sum(api, "period=all");
    expect(cards.totalBills.count).toBe(3);
    expect(cards.totalBills.amount).toBe(toPaisa(16000));
    expect(cards.documents).toBe(2);
    expect(cards.tenders).toBe(1);
    expect(cards.estimates).toBe(1);
    expect(cards.tasksDone).toBe(1);
    expect(cards.tasksRemaining).toBe(1);
    expect(cards.totalBudget).toBe(toPaisa(100000));
    expect(cards.remainingBudget).toBe(toPaisa(84000));
  });

  test("Monthly (মার্চ ২০২৬): শুধু ওই মাসের তথ্য, বাকি কার্ডও বদলায়", async () => {
    const { api } = fresh();
    await seed(api);
    const { cards, extra } = await sum(
      api,
      "period=monthly&year=2026&month=03",
    );
    expect(cards.totalBills.count).toBe(1);
    expect(cards.totalBills.amount).toBe(toPaisa(10000));
    expect(cards.documents).toBe(1);
    expect(cards.tenders).toBe(1);
    expect(cards.estimates).toBe(0);
    expect(cards.tasksDone).toBe(1);
    expect(cards.tasksRemaining).toBe(0);
    expect(extra.paidInPeriod).toBe(toPaisa(4000));
    expect(extra.income).toBe(toPaisa(700));
    expect(extra.expense).toBe(toPaisa(200));
  });

  test("Yearly (২০২৬): ১২ মাসের ভাগ এবং মোটের সাথে মিল", async () => {
    const { api } = fresh();
    await seed(api);
    const r = await sum(api, "period=yearly&year=2026");
    expect(r.cards.totalBills.count).toBe(2);
    expect(r.months).toHaveLength(12);
    expect(r.months[2].billAmount).toBe(toPaisa(10000)); // মার্চ
    expect(r.months[3].billAmount).toBe(toPaisa(5000)); // এপ্রিল
    expect(r.months.reduce((s, m) => s + m.billAmount, 0)).toBe(
      r.cards.totalBills.amount,
    );
    expect(r.months.reduce((s, m) => s + m.paid, 0)).toBe(r.extra.paidInPeriod);
  });

  test("Yearly: মাস শেষে বাজেট ও ব্যয় (জমা হিসাব) ঠিক মাসে বদলায়, বাতিল বিল ধরা হয় না, শেষ মাস মোটের সাথে মেলে", async () => {
    const { api } = fresh();
    await budget(api); // বরাদ্দ ১,০০,০০০
    const b1 = (await bill(api)).body.data; // মার্চ ১০, ১০,০০০
    await bill(api, { billNo: "B-2", billDate: "2026-04-05", amount: "5000" });
    const x = (
      await bill(api, { billNo: "B-3", billDate: "2026-04-20", amount: "7000" })
    ).body.data;
    await api.put(`/api/bills/${x.id}`).send({ cancelled: true });
    await pay(api, b1.id, 4000); // ১৫ মার্চ
    await pay(api, b1.id, 1000, { paymentDate: "2026-05-02" });
    const r = await sum(api, "period=yearly&year=2026");
    const bm = r.budgetMonths;
    expect(bm).toHaveLength(12);
    const row = (m) => bm[m - 1];
    expect(row(2)).toMatchObject({
      actual: 0,
      pending: 0,
      remaining: toPaisa(100000),
      rate: 0,
    });
    expect(row(3)).toMatchObject({
      actual: toPaisa(4000),
      pending: toPaisa(6000),
      remaining: toPaisa(90000),
      rate: 4,
    });
    expect(row(4)).toMatchObject({
      actual: toPaisa(4000),
      pending: toPaisa(11000),
      remaining: toPaisa(85000),
    });
    expect(row(5)).toMatchObject({
      actual: toPaisa(5000),
      pending: toPaisa(10000),
      remaining: toPaisa(85000),
      rate: 5,
    });
    // ডিসেম্বর = সব বিল এই বছরের হলে বাজেট ট্যাবের মোটের সাথে হুবহু এক
    expect(row(12).remaining).toBe(r.cards.remainingBudget);
    expect(row(12).actual).toBe(r.extra.actualAll);
    expect(row(12).pending).toBe(r.extra.pendingAll);
    // Monthly/All-এ এই তালিকা নেই
    expect(
      (await sum(api, "period=monthly&year=2026&month=03")).budgetMonths,
    ).toBeUndefined();
    expect((await sum(api, "period=all")).budgetMonths).toBeUndefined();
  });

  test("Yearly: আগের বছরের বিল পরের বছরের অবশিষ্টে ধরা হয়, বিল তারিখের আগের পেমেন্ট গোনা হয় না", async () => {
    const { api } = fresh();
    await budget(api);
    const old = (
      await bill(api, {
        billNo: "OLD",
        billDate: "2025-12-20",
        amount: "20000",
      })
    ).body.data;
    await pay(api, old.id, 8000, { paymentDate: "2025-12-25" });
    const r = await sum(api, "period=yearly&year=2026");
    expect(r.budgetMonths[0]).toMatchObject({
      actual: toPaisa(8000),
      pending: toPaisa(12000),
      remaining: toPaisa(80000),
    });
    const y25 = await sum(api, "period=yearly&year=2025");
    expect(y25.budgetMonths[10]).toMatchObject({
      actual: 0,
      pending: 0,
      remaining: toPaisa(100000),
    }); // নভেম্বর ২০২৫: বিল তখনো হয়নি
    expect(y25.budgetMonths[11]).toMatchObject({
      actual: toPaisa(8000),
      pending: toPaisa(12000),
      remaining: toPaisa(80000),
    });
  });

  test("ভুল period/year/month দিলে ভেঙে পড়ে না", async () => {
    const { api } = fresh();
    await seed(api);
    const r = await sum(api, "period=zzz&year=abc&month=99");
    expect(r.period.type).toBe("all");
  });

  test("Edit/Delete করলে রিপোর্টও আপডেট", async () => {
    const { api } = fresh();
    await seed(api);
    const bills = (await api.get("/api/bills")).body.data;
    const march = bills.find((b) => b.billNo === "1");
    await api.put(`/api/bills/${march.id}`).send({ cancelled: true });
    const { cards } = await sum(api, "period=monthly&year=2026&month=03");
    expect(cards.totalBills.count).toBe(0);
  });

  test('শুধু Income/Expense এন্ট্রি "বাকি কাজ" হিসেবে গোনা হয় না', async () => {
    const { api } = fresh();
    await api
      .post("/api/management")
      .send({
        description: "আয়",
        type: "Amount",
        flow: "Income",
        amount: "100",
      });
    const { cards } = await sum(api, "period=all");
    expect(cards.tasksRemaining).toBe(0);
    expect(cards.tasksDone).toBe(0);
  });

  test("Dashboard: কার্ড, সাম্প্রতিক কার্যক্রম ও অনুস্মারক", async () => {
    const { api } = fresh();
    await seed(api);
    const d = (await api.get("/api/dashboard")).body.data;
    expect(d.cards.totalBills.count).toBe(3);
    expect(d.recent.length).toBeGreaterThan(0);
    expect(d.reminders.some((r) => r.kind === "task")).toBe(true);
    expect(d.reminders.some((r) => r.kind === "bill")).toBe(true);
  });
});

describe("Settings ও স্থায়িত্ব", () => {
  test("Settings সংরক্ষণ ও ফেরত", async () => {
    const { api } = fresh();
    await api
      .put("/api/settings")
      .send({ officeName: "নমুনা অফিস", lakh: false });
    const s = (await api.get("/api/settings")).body.data;
    expect(s.officeName).toBe("নমুনা অফিস");
    expect(s.lakh).toBe(false);
    await api.put("/api/settings").send({ phone: "017" });
    expect((await api.get("/api/settings")).body.data.officeName).toBe(
      "নমুনা অফিস",
    ); // আগেরটা মোছেনি
  });

  test("ফাইল-স্টোরে ডেটা বন্ধ করে আবার খুললেও থাকে", async () => {
    const file = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "erp-")),
      "db.json",
    );
    const s1 = new FileStore(file);
    const api1 = request(createApp({ store: s1 }));
    await budget(api1);
    await bill(api1);
    await s1.close();
    const api2 = request(createApp({ store: new FileStore(file) }));
    expect((await api2.get("/api/bills")).body.data).toHaveLength(1);
    expect((await api2.get("/api/budgets")).body.data[0]._pending).toBe(
      toPaisa(10000),
    );
  });

  test("একসাথে অনেক লেখা (concurrent) হারায় না", async () => {
    const file = path.join(
      fs.mkdtempSync(path.join(os.tmpdir(), "erp-")),
      "db.json",
    );
    const store = new FileStore(file);
    const api = request(createApp({ store }));
    await Promise.all(
      Array.from({ length: 20 }, (_, i) =>
        api
          .post("/api/documents")
          .send({ docType: "Memo", docDate: "2026-01-01", subject: `s${i}` }),
      ),
    );
    await store.close();
    expect(JSON.parse(fs.readFileSync(file, "utf8")).documents).toHaveLength(
      20,
    );
  });
});

describe("ব্যাকআপ ও নমুনা তথ্য", () => {
  const { seed } = require("../src/seed");

  test("/api/backup: সব সংগ্রহ ও সেটিংস JSON ফাইল হিসেবে আসে", async () => {
    const { api } = fresh();
    await budget(api);
    await api
      .post("/api/documents")
      .send({
        docType: "Memo",
        docDate: "2026-03-02",
        subject: "ব্যাকআপ পরীক্ষা",
      });
    const r = await api.get("/api/backup");
    expect(r.status).toBe(200);
    expect(r.headers["content-disposition"]).toMatch(
      /attachment; filename="smart-office-erp-backup-\d{4}-\d{2}-\d{2}\.json"/,
    );
    expect(r.body.app).toBe("smart-office-erp");
    expect(r.body.data.budgets).toHaveLength(1);
    expect(r.body.data.documents[0].subject).toBe("ব্যাকআপ পরীক্ষা");
    for (const name of [
      "documents",
      "estimates",
      "tenders",
      "budgets",
      "bills",
      "payments",
      "management",
    ]) {
      expect(Array.isArray(r.body.data[name])).toBe(true);
    }
    expect(r.body.settings.budgetPolicy).toBeDefined();
  });

  test("নমুনা তথ্য বসানো যায়, হিসাব মেলে, এবং কোনো বিল বাজেট ছাড়ায় না", async () => {
    const { api } = fresh();
    await seed(api);
    const budgets = (await api.get("/api/budgets")).body.data;
    expect(budgets).toHaveLength(4);
    expect(budgets.every((b) => b._remaining >= 0)).toBe(true);
    const bills = (await api.get("/api/bills")).body.data;
    expect(bills.map((b) => b._status).sort()).toEqual([
      "Paid",
      "Partial",
      "Partial",
      "Unpaid",
    ]);
    for (const b of budgets)
      expect(b._actual + b._pending).toBe(
        bills
          .filter((x) => x.economicCode === b.economicCode)
          .reduce((s, x) => s + x.amount, 0),
      );
    const dash = (await api.get("/api/dashboard")).body.data;
    expect(dash.cards.documents).toBe(4);
    expect(dash.recent.length).toBeGreaterThan(0);
  });
});
