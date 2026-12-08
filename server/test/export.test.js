"use strict";
const request = require("supertest");
const ExcelJS = require("exceljs");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");

const bin = (res, cb) => {
  const d = [];
  res.on("data", (x) => d.push(x));
  res.on("end", () => cb(null, Buffer.concat(d)));
};
async function seeded() {
  const api = request(createApp({ store: new FileStore(null) }));
  await api.post("/api/budgets").send({
    economicCode: "3255101",
    description: "মুদ্রণ ও প্রকাশনা",
    budget: "400000",
    revised: "450000",
    distribution: "200000",
    withdrawal: "20000",
  });
  const b = (
    await api.post("/api/bills").send({
      billNo: "B-1",
      billDate: "2026-11-03",
      economicCode: "3255101",
      vendor: "ডেল্টা স্টেশনারি",
      amount: "60000",
    })
  ).body.data;
  await api.post("/api/payments").send({
    billId: b.id,
    amount: "35000",
    paymentDate: "2026-11-10",
    method: "Cash",
  });
  const c = (
    await api.post("/api/bills").send({
      billNo: "B-2",
      billDate: "2026-11-05",
      economicCode: "3255101",
      amount: "9999",
    })
  ).body.data;
  await api.put(`/api/bills/${c.id}`).send({ cancelled: true });
  await api.post("/api/management").send({
    description: "অনুদান",
    type: "Amount",
    flow: "Income",
    amount: "50000",
    disbursedDate: "2026-10-01",
  });
  return api;
}
const get = (api, u) => api.get(u).buffer(true).parse(bin);

describe("Excel ও PDF export", () => {
  test("PDF: বৈধ %PDF ফাইল, ডাউনলোডের হেডার, সব তালিকায়", async () => {
    const api = await seeded();
    for (const col of [
      "budgets",
      "bills",
      "documents",
      "estimates",
      "tenders",
      "management",
    ]) {
      const r = await get(api, `/api/${col}/export?format=pdf&lang=bn`);
      expect(r.status).toBe(200);
      expect(r.headers["content-type"]).toMatch(/application\/pdf/);
      expect(r.headers["content-disposition"]).toMatch(
        /^attachment; filename="smart-office-.*\.pdf"$/,
      );
      expect(r.body.subarray(0, 5).toString()).toBe("%PDF-");
      expect(r.body.length).toBeGreaterThan(1000);
    }
  }, 30000);

  test("Excel (বিল): আসল সংখ্যা টাকায়, বাতিল বিল মোটে বাদ", async () => {
    const api = await seeded();
    const r = await get(api, "/api/bills/export?format=xlsx&lang=bn");
    expect(r.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.body);
    const ws = wb.worksheets[0];
    const rows = [];
    ws.eachRow((row) => rows.push(row.values.slice(1)));
    const head = rows.find((x) => x.includes("বিল নম্বর"));
    expect(head).toBeTruthy();
    const col = (name) => head.indexOf(name);
    const b1 = rows.find((x) => x[0] === "B-1");
    expect(b1[col("বিলের পরিমাণ")]).toBe(60000);
    expect(b1[col("পরিশোধিত")]).toBe(35000);
    expect(b1[col("প্রক্রিয়াধীন")]).toBe(25000);
    const b2 = rows.find((x) => x[0] === "B-2");
    expect(b2[col("অবস্থা")]).toBe("বাতিল");
    const total = rows.find((x) => String(x[0]).startsWith("সর্বমোট"));
    expect(total[col("বিলের পরিমাণ")]).toBe(60000); // বাতিল B-2 (৯৯.৯৯) বাদ
  });

  test("Excel (বাজেট): ১৬টি কলাম, মোট ও হিসাব মেলে", async () => {
    const api = await seeded();
    const r = await get(api, "/api/budgets/export?format=xlsx&lang=bn");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.body);
    const ws = wb.worksheets[0];
    const rows = [];
    ws.eachRow((row) => rows.push(row.values.slice(1)));
    const head = rows.find((x) => x.includes("অর্থনৈতিক কোড"));
    expect(head.filter((x) => x !== undefined).length).toBe(16);
    const d = rows.find((x) => String(x[3]) === "3255101");
    expect(d[head.indexOf("মোট")]).toBe(180000); // বিতরণ ২,০০,০০০ − প্রত্যাহার ২০,০০০
    expect(d[head.indexOf("প্রকৃত ব্যয়")]).toBe(35000);
    expect(d[head.indexOf("ব্যয় (প্রক্রিয়াধীন)")]).toBe(25000);
    expect(d[head.indexOf("অবশিষ্ট")]).toBe(120000); // ১,৮০,০০০ − ২৫,০০০ − ৩৫,০০০
  });

  test("খোঁজা ফিল্টার export-এও চলে", async () => {
    const api = await seeded();
    const r = await get(api, "/api/bills/export?format=xlsx&lang=bn&q=B-2");
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.body);
    const names = [];
    wb.worksheets[0].eachRow((row) => names.push(String(row.getCell(1).value)));
    expect(names).toContain("B-2");
    expect(names).not.toContain("B-1");
  });

  test("Reports export: Monthly, Yearly (১২ মাস শিট), All-time; PDF ও Excel", async () => {
    const api = await seeded();
    for (const period of ["monthly", "yearly", "all"]) {
      const p = await get(
        api,
        `/api/reports/export?format=pdf&period=${period}&year=2026&month=11&lang=en`,
      );
      expect(p.status).toBe(200);
      expect(p.body.subarray(0, 5).toString()).toBe("%PDF-");
    }
    const x = await get(
      api,
      "/api/reports/export?format=xlsx&period=yearly&year=2026&lang=bn",
    );
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(x.body);
    expect(wb.worksheets.length).toBe(4); // সারসংক্ষেপ, মাসভিত্তিক, মাস শেষে বাজেট, কোডভিত্তিক
    const months = wb.worksheets[1];
    let dataRows = 0;
    months.eachRow((row) => {
      if (typeof row.getCell(2).value === "number") dataRows++;
    });
    expect(dataRows).toBe(13); // ১২ মাস + সর্বমোট সারি
  });

  test("ভুল format হলে ৪০০, নেই এমন সংগ্রহে ৪০৪", async () => {
    const api = await seeded();
    expect((await get(api, "/api/bills/export?format=doc")).status).toBe(400);
    expect((await get(api, "/api/nope/export?format=pdf")).status).toBe(404);
  });

  test("PIN চালু থাকলে লগইন ছাড়া export বন্ধ", async () => {
    const api = await seeded();
    const pin = await api.put("/api/auth/pin").send({ newPin: "1234" });
    expect((await get(api, "/api/bills/export?format=pdf")).status).toBe(401);
    const ok = await api
      .get("/api/bills/export?format=pdf")
      .set("Authorization", `Bearer ${pin.body.token}`)
      .buffer(true)
      .parse(bin);
    expect(ok.status).toBe(200);
  });
});
