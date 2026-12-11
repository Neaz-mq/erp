"use strict";
const request = require("supertest");
const { createApp } = require("../src/app");
const { FileStore } = require("../src/store/file-store");
const auth = require("../src/lib/auth");
const { resetPin } = require("../src/reset-pin");

const fresh = () => {
  const store = new FileStore(null);
  return { store, api: request(createApp({ store })) };
};
const bearer = (t) => ({ Authorization: `Bearer ${t}` });
async function withPin(pin = "1234") {
  const ctx = fresh();
  const r = await ctx.api.put("/api/auth/pin").send({ newPin: pin });
  expect(r.status).toBe(200);
  return { ...ctx, token: r.body.token };
}

describe("লগইন: PIN সেট না থাকলে আগের মতোই খোলা", () => {
  test("status required=false, ডেটা API খোলা", async () => {
    const { api } = fresh();
    expect((await api.get("/api/auth/status")).body.required).toBe(false);
    expect((await api.get("/api/meta")).status).toBe(200);
    expect((await api.get("/api/budgets")).status).toBe(200);
  });
  test("PIN না থাকলে login ও remove ব্যর্থ", async () => {
    const { api } = fresh();
    expect(
      (await api.post("/api/auth/login").send({ pin: "1234" })).status,
    ).toBe(400);
    expect(
      (await api.post("/api/auth/pin/remove").send({ currentPin: "1234" }))
        .status,
    ).toBe(400);
  });
});

describe("PIN চালু করা", () => {
  test("৪ অক্ষরের কম বা অ-লেখা PIN বাতিল", async () => {
    const { api } = fresh();
    expect(
      (await api.put("/api/auth/pin").send({ newPin: "123" })).status,
    ).toBe(400);
    expect((await api.put("/api/auth/pin").send({ newPin: 1234 })).status).toBe(
      400,
    );
    expect((await api.put("/api/auth/pin").send({})).status).toBe(400);
    expect((await api.get("/api/auth/status")).body.required).toBe(false);
  });
  test("চালু হলে টোকেন ছাড়া ডেটা API ৪০১, টোকেনসহ ২০০", async () => {
    const { api, token } = await withPin();
    const no = await api.get("/api/budgets");
    expect(no.status).toBe(401);
    expect(no.body.code).toBe("AUTH_REQUIRED");
    expect((await api.get("/api/budgets").set(bearer(token))).status).toBe(200);
    expect(
      (
        await api
          .post("/api/documents")
          .send({ docType: "Memo", docDate: "2026-01-01", subject: "x" })
      ).status,
    ).toBe(401);
    expect((await api.get("/api/meta")).status).toBe(401);
    expect((await api.get("/api/backup")).status).toBe(401);
    expect((await api.get("/api/budgets").set(bearer("abc.def"))).status).toBe(
      401,
    );
  });
  test("health ও status টোকেন ছাড়াই খোলা, status-এ নাম ও ভাষা আছে, গোপন কিছু নেই", async () => {
    const { api, token } = await withPin();
    await api
      .put("/api/settings")
      .set(bearer(token))
      .send({ officeName: "আমার অফিস", language: "en" });
    expect((await api.get("/api/health")).status).toBe(200);
    const s = (await api.get("/api/auth/status")).body;
    expect(s).toEqual({
      required: true,
      officeName: "আমার অফিস",
      language: "en",
      logo: "",
    });
  });
});

describe("গোপন তথ্য বাইরে যায় না", () => {
  test("settings, meta ও ব্যাকআপে pinHash/authSecret নেই, সাধারণ PIN কোথাও সংরক্ষিত নয়", async () => {
    const { api, store, token } = await withPin("গোপন-9876");
    const h = bearer(token);
    const settings = (await api.get("/api/settings").set(h)).body.data;
    const meta = (await api.get("/api/meta").set(h)).body.settings;
    const backup = (await api.get("/api/backup").set(h)).body.settings;
    for (const s of [settings, meta, backup]) {
      expect(s.pinHash).toBeUndefined();
      expect(s.authSecret).toBeUndefined();
      expect(s.pinEnabled).toBe(true);
    }
    expect(
      JSON.stringify(await store.collection("settings").list()),
    ).not.toContain("গোপন-9876");
  });
  test("settings PUT দিয়ে pinHash জোর করে বদলানো যায় না", async () => {
    const { api, store, token } = await withPin();
    const before = (await store.collection("settings").list())[0].pinHash;
    await api
      .put("/api/settings")
      .set(bearer(token))
      .send({ pinHash: "", authSecret: "x", officeName: "ক" });
    expect((await store.collection("settings").list())[0].pinHash).toBe(before);
    expect((await api.get("/api/budgets")).status).toBe(401);
  });
});

describe("লগইন", () => {
  test("সঠিক PIN-এ টোকেন, ভুল PIN-এ ৪০১", async () => {
    const { api } = await withPin("abcd");
    expect(
      (await api.post("/api/auth/login").send({ pin: "ভুল১২৩" })).status,
    ).toBe(401);
    expect((await api.post("/api/auth/login").send({})).status).toBe(401);
    const ok = await api.post("/api/auth/login").send({ pin: "abcd" });
    expect(ok.status).toBe(200);
    expect(
      (await api.get("/api/budgets").set(bearer(ok.body.token))).status,
    ).toBe(200);
  });
  test("৫টা ভুলের পর সঠিক PIN-ও ৪২৯ (অপেক্ষা)", async () => {
    const { api } = await withPin("abcd");
    for (let i = 0; i < 5; i++)
      expect(
        (await api.post("/api/auth/login").send({ pin: "nope" + i })).status,
      ).toBe(401);
    const locked = await api.post("/api/auth/login").send({ pin: "abcd" });
    expect(locked.status).toBe(429);
    expect(locked.body.retryAfter).toBeGreaterThan(0);
  });
});

describe("PIN বদল ও বন্ধ", () => {
  test("বদলাতে লগইন ও বর্তমান PIN দুটোই লাগে", async () => {
    const { api, token } = await withPin("1111");
    expect(
      (
        await api
          .put("/api/auth/pin")
          .send({ currentPin: "1111", newPin: "2222" })
      ).status,
    ).toBe(401);
    expect(
      (
        await api
          .put("/api/auth/pin")
          .set(bearer(token))
          .send({ currentPin: "ভুল", newPin: "2222" })
      ).status,
    ).toBe(401);
    expect(
      (
        await api
          .put("/api/auth/pin")
          .set(bearer(token))
          .send({ currentPin: "1111", newPin: "22" })
      ).status,
    ).toBe(400);
  });
  test("বদলালে পুরোনো টোকেন বাতিল, নতুন টোকেন ও নতুন PIN চলে", async () => {
    const { api, token } = await withPin("1111");
    const r = await api
      .put("/api/auth/pin")
      .set(bearer(token))
      .send({ currentPin: "1111", newPin: "2222" });
    expect(r.status).toBe(200);
    expect((await api.get("/api/budgets").set(bearer(token))).status).toBe(401);
    expect(
      (await api.get("/api/budgets").set(bearer(r.body.token))).status,
    ).toBe(200);
    expect(
      (await api.post("/api/auth/login").send({ pin: "1111" })).status,
    ).toBe(401);
    expect(
      (await api.post("/api/auth/login").send({ pin: "2222" })).status,
    ).toBe(200);
  });
  test("বন্ধ করলে আবার সব খোলা; ডেটা অক্ষত", async () => {
    const { api, token } = await withPin("1111");
    const h = bearer(token);
    await api
      .post("/api/budgets")
      .set(h)
      .send({
        economicCode: "3111101",
        description: "বেতন",
        distribution: "1000",
        withdrawal: "0",
      });
    expect(
      (await api.post("/api/auth/pin/remove").send({ currentPin: "1111" }))
        .status,
    ).toBe(401);
    expect(
      (
        await api
          .post("/api/auth/pin/remove")
          .set(h)
          .send({ currentPin: "ভুল" })
      ).status,
    ).toBe(401);
    expect(
      (
        await api
          .post("/api/auth/pin/remove")
          .set(h)
          .send({ currentPin: "1111" })
      ).status,
    ).toBe(200);
    expect((await api.get("/api/auth/status")).body.required).toBe(false);
    expect((await api.get("/api/budgets")).body.data).toHaveLength(1);
  });
});

describe("auth lib", () => {
  test("টোকেনের মেয়াদ ও সই", () => {
    const secret = auth.newSecret();
    const t = auth.signToken(secret, 1000, 5000);
    expect(auth.verifyToken(secret, t, 5500)).toBe(true);
    expect(auth.verifyToken(secret, t, 6001)).toBe(false);
    expect(auth.verifyToken(auth.newSecret(), t, 5500)).toBe(false);
    const [p, s] = t.split(".");
    const forged = `${Buffer.from(JSON.stringify({ exp: 9e15 })).toString("base64url")}.${s}`;
    expect(auth.verifyToken(secret, forged, 5500)).toBe(false);
    expect(auth.verifyToken(secret, p, 5500)).toBe(false);
    expect(auth.verifyToken("", t, 5500)).toBe(false);
  });
  test("hash প্রতিবার আলাদা কিন্তু যাচাই মেলে", async () => {
    const a = await auth.hashPin("1234");
    const b = await auth.hashPin("1234");
    expect(a).not.toBe(b);
    expect(await auth.verifyPin("1234", a)).toBe(true);
    expect(await auth.verifyPin("1235", a)).toBe(false);
    expect(await auth.verifyPin("1234", "")).toBe(false);
  });
  test("throttle: ৫ ভুলে ৩০ সেকেন্ড, তারপর দ্বিগুণ, সর্বোচ্চ ১৫ মিনিট, সফল হলে রিসেট", () => {
    const t = auth.createThrottle();
    for (let i = 0; i < 4; i++) t.fail(0);
    expect(t.wait(0)).toBe(0);
    t.fail(0);
    expect(t.wait(0)).toBe(30000);
    t.fail(0);
    expect(t.wait(0)).toBe(60000);
    for (let i = 0; i < 20; i++) t.fail(0);
    expect(t.wait(0)).toBe(15 * 60000);
    t.ok();
    expect(t.wait(0)).toBe(0);
  });
});

describe("PIN ভুলে গেলে (reset-pin)", () => {
  test("PIN বন্ধ হয়, ডেটা অক্ষত থাকে, PIN না থাকলে false", async () => {
    const { api, store, token } = await withPin("1111");
    await api
      .post("/api/budgets")
      .set(bearer(token))
      .send({
        economicCode: "3111101",
        description: "বেতন",
        distribution: "1000",
        withdrawal: "0",
      });
    expect(await resetPin(store)).toBe(true);
    expect((await api.get("/api/auth/status")).body.required).toBe(false);
    expect((await api.get("/api/budgets")).body.data).toHaveLength(1);
    expect(await resetPin(store)).toBe(false);
    expect(
      (await api.put("/api/auth/pin").send({ newPin: "3333" })).status,
    ).toBe(200);
  });
});