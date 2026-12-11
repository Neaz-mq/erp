"use strict";
// Settings-এর নতুন অংশ (তারিখ ফরম্যাট, লোগো, প্রিন্ট, Software Information),
// ডেটা Import, তারিখ অনুযায়ী রিপোর্ট ও Dashboard-এর নোটিশ।
const request = require("supertest");
const ExcelJS = require("exceljs");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const { dashboard } = require("../src/routes/reports");
const exportsLib = require("../src/lib/exports");
const { formatDate } = require("../src/lib/prefs");

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const bin = (res, cb) => {
  const d = [];
  res.on("data", (x) => d.push(x));
  res.on("end", () => cb(null, Buffer.concat(d)));
};
const fresh = () => request(createApp({ store: new FileStore(null) }));

describe("তারিখ ফরম্যাট", () => {
  test("formatDate তিন ফরম্যাট", () => {
    expect(formatDate("2026-11-05", "dd/mm/yyyy")).toBe("05/11/2026");
    expect(formatDate("2026-11-05", "dd-mm-yyyy")).toBe("05-11-2026");
    expect(formatDate("2026-11-05", "yyyy-mm-dd")).toBe("2026-11-05");
    expect(formatDate("2026-11-05", "অজানা")).toBe("05/11/2026");
    expect(formatDate("", "dd-mm-yyyy")).toBe("");
  });
  test("ডিফল্ট dd/mm/yyyy, ঠিক মান সংরক্ষণ হয়, ভুল মান বাতিল", async () => {
    const api = fresh();
    expect((await api.get("/api/settings")).body.data.dateFormat).toBe(
      "dd/mm/yyyy",
    );
    const ok = await api
      .put("/api/settings")
      .send({ dateFormat: "dd-mm-yyyy" });
    expect(ok.status).toBe(200);
    expect(ok.body.data.dateFormat).toBe("dd-mm-yyyy");
    const bad = await api
      .put("/api/settings")
      .send({ dateFormat: "mm/dd/yyyy" });
    expect(bad.status).toBe(400);
    expect((await api.get("/api/settings")).body.data.dateFormat).toBe(
      "dd-mm-yyyy",
    );
  });
  test("PDF spec-এ তারিখ সেটিং অনুযায়ী", () => {
    const cfg = require("../src/config/collections").collections.estimates;
    const spec = exportsLib.buildListSpec({
      name: "estimates",
      cfg,
      rows: [
        {
          estimateNo: "E-1",
          date: "2026-08-14",
          projectName: "ক",
          amount: 100,
        },
      ],
      settings: { dateFormat: "yyyy-mm-dd" },
      lang: "bn",
    });
    const pdf = exportsLib.toPdfSpec(spec);
    expect(pdf.sections[0].rows[0]).toContain("2026-08-14");
    expect(spec.footerLeft).toMatch(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}/);
  });
  test("Excel-এ তারিখ ঘরের numFmt সেটিং অনুযায়ী", async () => {
    const api = fresh();
    await api.put("/api/settings").send({ dateFormat: "dd-mm-yyyy" });
    await api.post("/api/estimates").send({
      estimateNo: "E-1",
      date: "2026-08-14",
      projectName: "ভবন",
    });
    const r = await api
      .get("/api/estimates/export?format=xlsx")
      .buffer(true)
      .parse(bin);
    expect(r.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.body);
    let found = null;
    wb.worksheets[0].eachRow((row) =>
      row.eachCell((c) => {
        if (c.value instanceof Date) found = c.numFmt;
      }),
    );
    expect(found).toBe("dd-mm-yyyy");
  });
});

describe("লোগো ও Print Settings", () => {
  test("ছোট PNG লোগো নেয়, status-এ লোগো আসে", async () => {
    const api = fresh();
    const r = await api.put("/api/settings").send({ logo: PNG });
    expect(r.status).toBe(200);
    expect(r.body.data.logo).toBe(PNG);
    expect((await api.get("/api/auth/status")).body.logo).toBe(PNG);
    const off = await api.put("/api/settings").send({ logo: "" });
    expect(off.body.data.logo).toBe("");
  });
  test("ছবি নয় বা বড় লোগো বাতিল", async () => {
    const api = fresh();
    const fake = `data:image/png;base64,${Buffer.from("hello").toString("base64")}`;
    expect((await api.put("/api/settings").send({ logo: fake })).status).toBe(
      400,
    );
    expect(
      (
        await api
          .put("/api/settings")
          .send({ logo: "data:image/svg+xml;base64,PHN2Zz4=" })
      ).status,
    ).toBe(400);
    const big = Buffer.alloc(210 * 1024);
    big[0] = 0x89;
    big[1] = 0x50;
    big[2] = 0x4e;
    const r = await api
      .put("/api/settings")
      .send({ logo: `data:image/png;base64,${big.toString("base64")}` });
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/২০০ KB/);
  });
  test("প্রিন্টের দিক ও চালু/বন্ধ মান যাচাই", async () => {
    const api = fresh();
    const d = (await api.get("/api/settings")).body.data;
    expect(d.printOrientation).toBe("auto");
    expect(d.printHeader).toBe(true);
    expect(d.printSignature).toBe(false);
    expect(
      (await api.put("/api/settings").send({ printOrientation: "sideways" }))
        .status,
    ).toBe(400);
    expect(
      (await api.put("/api/settings").send({ printSignature: "yes" })).status,
    ).toBe(400);
    const ok = await api
      .put("/api/settings")
      .send({ printOrientation: "portrait", printSignature: true });
    expect(ok.body.data.printOrientation).toBe("portrait");
    expect(ok.body.data.printSignature).toBe(true);
  });
  test("spec: দিক, স্বাক্ষর, অফিসের তথ্য লুকানো", () => {
    const cfg = require("../src/config/collections").collections.bills;
    const base = { officeName: "অফিস", address: "ঢাকা", logo: PNG };
    const a = exportsLib.buildListSpec({
      name: "bills",
      cfg,
      rows: [],
      settings: { ...base, printOrientation: "portrait", printSignature: true },
      lang: "bn",
    });
    expect(a.landscape).toBe(false);
    expect(a.signatures).toEqual(["প্রস্তুতকারী", "যাচাইকারী", "অনুমোদনকারী"]);
    expect(a.lines[0]).toBe("অফিস");
    expect(a.logo).toBe(PNG);
    const b = exportsLib.buildListSpec({
      name: "bills",
      cfg,
      rows: [],
      settings: { ...base, printHeader: false },
      lang: "bn",
    });
    expect(b.landscape).toBe(true);
    expect(b.signatures).toBeNull();
    expect(b.lines).not.toContain("অফিস");
    expect(b.logo).toBe("");
  });
  test("লোগো ও স্বাক্ষরসহ PDF তৈরি হয়", async () => {
    const api = fresh();
    await api
      .put("/api/settings")
      .send({ officeName: "অফিস", logo: PNG, printSignature: true });
    const r = await api
      .get("/api/reports/export?format=pdf&period=all")
      .buffer(true)
      .parse(bin);
    expect(r.status).toBe(200);
    expect(r.body.slice(0, 4).toString()).toBe("%PDF");
    expect(r.body.includes(Buffer.from("/Subtype /Image"))).toBe(true);
  });
});

describe("Software Information", () => {
  test("সংস্করণ, ডেটাবেস, মুদ্রা", async () => {
    const r = await fresh().get("/api/system-info");
    expect(r.status).toBe(200);
    expect(r.body.data.serverVersion).toBe(require("../package.json").version);
    expect(r.body.data.database).toBe("file");
    expect(r.body.data.fileStorage).toBe("off");
    expect(r.body.data.currency).toBe("BDT (৳)");
    expect(r.body.data.lastBackup).toBeNull();
  });
});

describe("ডেটা Import", () => {
  test("টেমপ্লেট Excel-এ কলামের নাম ও নির্দেশনা", async () => {
    const r = await fresh()
      .get("/api/import/budgets/template")
      .buffer(true)
      .parse(bin);
    expect(r.status).toBe(200);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(r.body);
    expect(wb.worksheets).toHaveLength(2);
    const head = wb.worksheets[0].getRow(1).values.filter(Boolean);
    expect(head).toContain("অর্থনৈতিক কোড *");
    expect(head).toContain("বাজেট");
  });
  test("payments বা অজানা সংগ্রহে Import নেই", async () => {
    const api = fresh();
    expect((await api.get("/api/import/payments/template")).status).toBe(404);
    expect((await api.post("/api/import/settings").send("x")).status).toBe(404);
  });
  test("CSV থেকে বাজেট ঢোকে (টাকা→পয়সা, কমা-সহ সংখ্যা)", async () => {
    const api = fresh();
    const csv =
      "অর্থনৈতিক কোড,বিবরণ,বাজেট,Revised\n" +
      '3111101,মূল বেতন,"48,00,000",5000000\n' +
      "3211106,আপ্যায়ন,600000,\n";
    const r = await api
      .post("/api/import/budgets")
      .set("Content-Type", "text/csv")
      .send(csv);
    expect(r.status).toBe(201);
    expect(r.body.data.created).toBe(2);
    const rows = (await api.get("/api/budgets")).body.data;
    const b = rows.find((x) => x.economicCode === "3111101");
    expect(b.budget).toBe(480000000);
    expect(b.revised).toBe(500000000);
  });
  test("একটি সারিতে ভুল থাকলে কিছুই ঢোকে না", async () => {
    const api = fresh();
    const csv =
      "Estimate No,Date,Project Name,Amount\n" +
      "E-1,14/08/2026,ভবন,1000\n" +
      "E-2,32/13/2026,সার্ভার,2000\n";
    const r = await api
      .post("/api/import/estimates")
      .set("Content-Type", "text/csv")
      .send(csv);
    expect(r.status).toBe(400);
    expect(r.body.errors[0]).toMatch(/^সারি 3:/);
    expect((await api.get("/api/estimates")).body.data).toHaveLength(0);
  });
  test("ব্যবসায়িক নিয়মে আটকালে আগের সারিগুলোও ফেরত যায় (বিল, অজানা কোড)", async () => {
    const api = fresh();
    await api.post("/api/budgets").send({
      economicCode: "3255101",
      budget: "100000",
      revised: "100000",
      distribution: "100000",
    });
    const csv =
      "Bill No,Bill Date,Economic Code,Bill Amount\n" +
      "B-1,2026-11-01,3255101,5000\n" +
      "B-2,2026-11-02,9999999,5000\n";
    const r = await api
      .post("/api/import/bills")
      .set("Content-Type", "text/csv")
      .send(csv);
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/সারি 3/);
    expect((await api.get("/api/bills")).body.data).toHaveLength(0);
  });
  test("Excel (.xlsx) থেকে Management, ক্রম নম্বর নিজে বসে", async () => {
    const api = fresh();
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("x");
    ws.addRow([
      "বিবরণ",
      "ধরন",
      "আয় / ব্যয়",
      "টাকার পরিমাণ",
      "প্রদানের তারিখ",
    ]);
    ws.addRow([
      "অনুদান",
      "amount",
      "Income",
      5000,
      new Date(Date.UTC(2026, 9, 1)),
    ]);
    ws.addRow(["ফাইল গোছানো", "Others", "", "", "10/10/2026"]);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const r = await api
      .post("/api/import/management")
      .set("Content-Type", "application/octet-stream")
      .send(buf);
    expect(r.status).toBe(201);
    const rows = (await api.get("/api/management")).body.data;
    expect(rows.map((x) => x.srNo).sort()).toEqual([1, 2]);
    const a = rows.find((x) => x.description === "অনুদান");
    expect(a.type).toBe("Amount");
    expect(a.amount).toBe(500000);
    expect(a.disbursedDate).toBe("2026-10-01");
    expect(rows.find((x) => x.srNo && x.type === "Others").disbursedDate).toBe(
      "2026-10-10",
    );
  });
  test("চেনা কলাম না থাকলে স্পষ্ট বার্তা", async () => {
    const r = await fresh()
      .post("/api/import/tenders")
      .set("Content-Type", "text/csv")
      .send("foo,bar\n1,2\n");
    expect(r.status).toBe(400);
    expect(r.body.error).toMatch(/টেমপ্লেট/);
  });
});

describe("তারিখ অনুযায়ী রিপোর্ট", () => {
  test("from–to-এর ভেতরের বিল ও পরিশোধ", async () => {
    const api = fresh();
    await api.post("/api/budgets").send({
      economicCode: "3255101",
      budget: "1000000",
      revised: "1000000",
      distribution: "1000000",
    });
    const mk = async (no, d, amt) =>
      (
        await api.post("/api/bills").send({
          billNo: no,
          billDate: d,
          economicCode: "3255101",
          amount: amt,
        })
      ).body.data;
    const b1 = await mk("B-1", "2026-09-05", "85000");
    await mk("B-2", "2026-10-12", "42000");
    await mk("B-3", "2026-11-03", "60000");
    await api
      .post("/api/payments")
      .send({ billId: b1.id, amount: "85000", paymentDate: "2026-09-20" });
    const r = await api.get(
      "/api/reports/summary?period=range&from=2026-09-01&to=2026-10-31",
    );
    expect(r.body.data.period).toEqual({
      type: "range",
      from: "2026-09-01",
      to: "2026-10-31",
    });
    expect(r.body.data.cards.totalBills).toEqual({
      count: 2,
      amount: 12700000,
    });
    expect(r.body.data.extra.paidInPeriod).toBe(8500000);
    // উল্টো দিলে নিজে ঠিক করে নেয়
    const u = await api.get(
      "/api/reports/summary?period=range&from=2026-10-31&to=2026-09-01",
    );
    expect(u.body.data.cards.totalBills.count).toBe(2);
    const pdf = await api
      .get(
        "/api/reports/export?format=pdf&period=range&from=2026-09-01&to=2026-10-31",
      )
      .buffer(true)
      .parse(bin);
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-disposition"]).toMatch(
      /report-range-2026-09-01_2026-10-31/,
    );
  });
});

describe("Dashboard নোটিশ", () => {
  test("গত ৩০ দিনের ও সামনের Notice আসে, পুরনো আসে না", () => {
    const data = {
      budgets: [],
      bills: [],
      payments: [],
      estimates: [],
      tenders: [],
      management: [],
      documents: [
        { id: "1", docType: "Notice", subject: "পুরনো", docDate: "2026-10-01" },
        { id: "2", docType: "Notice", subject: "সভা", docDate: "2026-12-01" },
        { id: "3", docType: "Notice", subject: "আগামী", docDate: "2026-12-20" },
        { id: "4", docType: "Memo", subject: "মেমো", docDate: "2026-12-05" },
      ],
    };
    const d = dashboard(data, new Date("2026-12-10T06:00:00Z"));
    const n = d.reminders.filter((r) => r.kind === "notice");
    expect(n.map((x) => x.text)).toEqual(["আগামী", "সভা"]);
    expect(n[0].upcoming).toBe(true);
    expect(n[1].upcoming).toBe(false);
  });
});
