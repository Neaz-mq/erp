'use strict';
const { randomUUID } = require('crypto');
const { SyncServer } = require('../src/sync/server');
const { SyncClient, MemoryStorage } = require('../src/sync/client');
const { FakeTransport, clock } = require('../src/sync/testing');
const { budgetSummary } = require('../src/lib/calc');
const { toPaisa } = require('../src/lib/money');

// একটি সার্ভার ও তার সাথে যুক্ত ডিভাইস বানানোর সহজ উপায়
function world() {
  const server = new SyncServer();
  const time = clock(1000);
  const device = (name, snapshot) => {
    const transport = new FakeTransport(server);
    const storage = new MemoryStorage(snapshot);
    const client = new SyncClient({ deviceId: name, storage, transport, now: time });
    return { client, transport, storage };
  };
  return { server, time, device };
}
const BUDGET = { id: 'bud-1', economicCode: '3111101', distribution: toPaisa(100000), withdrawal: 0 };
const summaryOf = (budgets, bills, payments) => budgetSummary(budgets[0], bills, payments);

describe('১. অফলাইনে বানিয়ে অনলাইনে এলে ঠিক একবারই সার্ভারে যায়', () => {
  test('অফলাইনে ৩টি রেকর্ড → সিংক → সার্ভারে ঠিক ৩টি; সারি খালি', async () => {
    const { server, device, time } = world();
    const a = device('A');
    a.transport.online = false;
    a.client.upsert('bills', randomUUID(), { billNo: '1', amount: toPaisa(100) }); time.tick();
    a.client.upsert('bills', randomUUID(), { billNo: '2', amount: toPaisa(200) }); time.tick();
    a.client.upsert('bills', randomUUID(), { billNo: '3', amount: toPaisa(300) });
    await expect(a.client.sync()).rejects.toThrow('offline');
    expect(a.client.pendingCount).toBe(3); // কিছু হারায়নি
    expect(server.list('bills')).toHaveLength(0);

    a.transport.online = true;
    await a.client.sync();
    expect(server.list('bills')).toHaveLength(3);
    expect(a.client.pendingCount).toBe(0);
  });

  test('অফলাইনেও স্থানীয়ভাবে সব দেখা ও বদলানো যায়', () => {
    const { device } = world();
    const a = device('A');
    a.transport.online = false;
    a.client.upsert('bills', 'b1', { amount: 100 });
    a.client.upsert('bills', 'b1', { amount: 150 }); // সম্পাদনা
    expect(a.client.list('bills')).toEqual([{ id: 'b1', amount: 150 }]);
  });

  test('দ্বিতীয়বার সিংক করলে কিছু বদলায় না', async () => {
    const { server, device } = world();
    const a = device('A');
    a.client.upsert('bills', 'b1', { amount: 100 });
    await a.client.sync();
    const seqAfterFirst = server.seq;
    await a.client.sync();
    await a.client.sync();
    expect(server.seq).toBe(seqAfterFirst);
    expect(server.list('bills')).toHaveLength(1);
  });
});

describe('২. সিংকের মাঝখানে বিপদ: দ্বিগুণও হয় না, হারায়ও না', () => {
  test('সার্ভার কাজ করল কিন্তু উত্তর হারাল → আবার পাঠালে পেমেন্ট একবারই গণনা', async () => {
    const { server, device } = world();
    const a = device('A');
    a.client.upsert('budgets', BUDGET.id, BUDGET);
    a.client.upsert('bills', 'B1', { economicCode: '3111101', amount: toPaisa(10000) });
    a.client.upsert('payments', 'P1', { billId: 'B1', amount: toPaisa(4000) });

    a.transport.loseNextPushResponse = true;
    await expect(a.client.sync()).rejects.toThrow('response lost');
    expect(a.client.pendingCount).toBe(3); // ডিভাইস জানে না সার্ভার পেয়েছে, তাই সারি রাখল

    await a.client.sync(); // আবার পাঠায়, সার্ভার opId চিনে এড়িয়ে যায়
    expect(server.list('payments')).toHaveLength(1);
    const s = summaryOf(server.list('budgets'), server.list('bills'), server.list('payments'));
    expect(s.actual).toBe(toPaisa(4000)); // ৮,০০০ হয়নি
    expect(s.pending).toBe(toPaisa(6000));
  });

  test('অনুরোধই পৌঁছায়নি → কিছু হারায়নি, পরে ঠিকমতো যায়', async () => {
    const { server, device } = world();
    const a = device('A');
    a.client.upsert('bills', 'B1', { amount: 100 });
    a.transport.failNextPush = true;
    await expect(a.client.sync()).rejects.toThrow();
    expect(server.list('bills')).toHaveLength(0);
    await a.client.sync();
    expect(server.list('bills')).toHaveLength(1);
  });

  test('ডিভাইস বন্ধ/ক্র্যাশ (উত্তর হারানোর পর পুনরায় চালু) → দ্বিগুণ হয় না', async () => {
    const { server, device } = world();
    const a = device('A');
    a.client.upsert('payments', 'P1', { billId: 'B1', amount: toPaisa(500) });
    const beforeCrash = a.storage.snapshot(); // ডিস্কে যা জমা ছিল
    a.transport.loseNextPushResponse = true;
    await expect(a.client.sync()).rejects.toThrow();

    const a2 = device('A', beforeCrash); // অ্যাপ আবার খুলল
    expect(a2.client.pendingCount).toBe(1);
    await a2.client.sync();
    expect(server.list('payments')).toHaveLength(1);
  });

  test('একই ব্যাচ সার্ভারে দুবার পৌঁছালেও কিছু বদলায় না', () => {
    const server = new SyncServer();
    const ops = [
      { opId: 'A-1', type: 'upsert', collection: 'payments', id: 'P1', data: { amount: 500 }, updatedAt: 5 },
      { opId: 'A-2', type: 'upsert', collection: 'payments', id: 'P2', data: { amount: 700 }, updatedAt: 6 },
    ];
    server.push(ops);
    const seq = server.seq;
    server.push(ops); server.push(ops);
    expect(server.seq).toBe(seq);
    expect(server.list('payments')).toHaveLength(2);
  });

  test('একসাথে একাধিকবার sync() ডাকলে একটাই চলে', async () => {
    const { server, device } = world();
    const a = device('A');
    a.client.upsert('bills', 'B1', { amount: 100 });
    await Promise.all([a.client.sync(), a.client.sync(), a.client.sync()]);
    expect(a.transport.pushCalls).toBe(1);
    expect(server.list('bills')).toHaveLength(1);
  });

  test('বড় সারি ব্যাচে ভেঙে যায় এবং সব পৌঁছায় (২৩০টি, ব্যাচ ৫০)', async () => {
    const { server, device } = world();
    const a = device('A');
    for (let i = 0; i < 230; i++) a.client.upsert('bills', `B${i}`, { amount: i + 1 });
    await a.client.sync();
    expect(server.list('bills')).toHaveLength(230);
    expect(a.transport.pushCalls).toBe(5);
  });

  test('ব্যাচের মাঝখানে নেট কাটলে যা গেছে তা আবার যায় না, বাকিটা পরে যায়', async () => {
    const { server, device } = world();
    const a = device('A');
    a.client.batchSize = 2;
    for (let i = 0; i < 5; i++) a.client.upsert('bills', `B${i}`, { amount: 1 });
    let calls = 0;
    const realPush = a.transport.push.bind(a.transport);
    a.transport.push = async (ops) => { if (++calls === 2) throw new Error('offline'); return realPush(ops); };
    await expect(a.client.sync()).rejects.toThrow();
    expect(a.client.pendingCount).toBe(3); // প্রথম ব্যাচের ২টি গেছে
    a.transport.push = realPush;
    await a.client.sync();
    expect(server.list('bills')).toHaveLength(5);
  });
});

describe('৩. দুই ডিভাইসে একই রেকর্ড বদলালে শেষ পরিবর্তনই জয়ী, দুজনেই একই জায়গায় পৌঁছায়', () => {
  test('A আগে, B পরে বদলায় → দুজনেই B-র মান দেখে', async () => {
    const { server, device, time } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('bills', 'B1', { amount: 100, note: 'আসল' });
    await a.client.sync(); await b.client.sync();

    a.transport.online = false; b.transport.online = false;
    time.tick(10); a.client.upsert('bills', 'B1', { amount: 200, note: 'A বদলাল' });
    time.tick(10); b.client.upsert('bills', 'B1', { amount: 300, note: 'B বদলাল' });
    a.transport.online = true; b.transport.online = true;
    await b.client.sync(); await a.client.sync(); await b.client.sync(); // যেকোনো ক্রমে

    expect(server.list('bills')[0].note).toBe('B বদলাল');
    expect(a.client.list('bills')).toEqual(b.client.list('bills'));
    expect(a.client.list('bills')[0].amount).toBe(300);
  });

  test('সিংকের ক্রম উল্টালেও ফল একই (A-র পাঠানো পরে পৌঁছালেও পুরনো বলে হারে)', async () => {
    const { server, device, time } = world();
    const a = device('A'); const b = device('B');
    time.tick(10); a.client.upsert('bills', 'B1', { note: 'A (আগে)' });
    time.tick(10); b.client.upsert('bills', 'B1', { note: 'B (পরে)' });
    await b.client.sync(); await a.client.sync(); // B আগে পৌঁছাল, A পরে
    await b.client.sync();
    expect(server.list('bills')[0].note).toBe('B (পরে)');
    expect(a.client.list('bills')[0].note).toBe('B (পরে)');
  });

  test('একই মুহূর্তের দুটি পরিবর্তনেও দুই ডিভাইস একই ফলে পৌঁছায়', async () => {
    const { device, time } = world();
    const a = device('A'); const b = device('B');
    time.tick(10);
    a.client.upsert('bills', 'B1', { note: 'A' });
    b.client.upsert('bills', 'B1', { note: 'B' }); // একই updatedAt
    await a.client.sync(); await b.client.sync(); await a.client.sync();
    expect(a.client.list('bills')).toEqual(b.client.list('bills'));
  });

  test('দুই ডিভাইসে আলাদা রেকর্ড বানালে কোনোটি হারায় না (UUID আলাদা)', async () => {
    const { server, device } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('bills', randomUUID(), { amount: 1 });
    b.client.upsert('bills', randomUUID(), { amount: 2 });
    await a.client.sync(); await b.client.sync(); await a.client.sync();
    expect(server.list('bills')).toHaveLength(2);
    expect(a.client.list('bills')).toHaveLength(2);
    expect(b.client.list('bills')).toHaveLength(2);
  });
});

describe('৩ক. সিংক চলাকালীন ব্যবহারকারী সম্পাদনা করলে সেটি হারায় না', () => {
  test('সার্ভারের পুরনো মান এসে নতুন স্থানীয় সম্পাদনা মুছে দেয় না', async () => {
    const { server, device, time } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('bills', 'B1', { note: 'v1' });
    await a.client.sync(); await b.client.sync();
    time.tick(10); b.client.upsert('bills', 'B1', { note: 'B-র সম্পাদনা' });
    await b.client.sync();

    // A সিংক করছে (pull-এর অপেক্ষায়), ঠিক তখনই ব্যবহারকারী নতুন সম্পাদনা করল
    const realPull = a.transport.pull.bind(a.transport);
    a.transport.pull = async (since) => {
      const res = await realPull(since);
      time.tick(10);
      a.client.upsert('bills', 'B1', { note: 'A সিংকের মাঝে লিখছে' });
      return res;
    };
    await a.client.sync();
    expect(a.client.list('bills')[0].note).toBe('A সিংকের মাঝে লিখছে'); // হারায়নি
    expect(a.client.pendingCount).toBe(1);

    a.transport.pull = realPull;
    await a.client.sync(); await b.client.sync();
    expect(server.list('bills')[0].note).toBe('A সিংকের মাঝে লিখছে');
    expect(b.client.list('bills')).toEqual(a.client.list('bills'));
  });
});

describe('৪. মোছা', () => {
  test('অফলাইনে মোছা রেকর্ড অনলাইনে এসে অন্য ডিভাইস থেকেও মুছে যায়', async () => {
    const { server, device, time } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('bills', 'B1', { amount: 100 });
    await a.client.sync(); await b.client.sync();
    expect(b.client.list('bills')).toHaveLength(1);

    a.transport.online = false;
    time.tick(); a.client.remove('bills', 'B1');
    expect(a.client.list('bills')).toHaveLength(0);
    a.transport.online = true;
    await a.client.sync(); await b.client.sync();
    expect(server.list('bills')).toHaveLength(0);
    expect(b.client.list('bills')).toHaveLength(0);
  });

  test('মোছার পর আরেক ডিভাইসে নতুন সম্পাদনা হলে সেটাই জয়ী (রেকর্ড ফিরে আসে)', async () => {
    const { server, device, time } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('bills', 'B1', { amount: 100 });
    await a.client.sync(); await b.client.sync();
    time.tick(10); a.client.remove('bills', 'B1');
    time.tick(10); b.client.upsert('bills', 'B1', { amount: 999 }); // পরে হয়েছে
    await a.client.sync(); await b.client.sync(); await a.client.sync();
    expect(server.list('bills')).toEqual([{ id: 'B1', amount: 999 }]);
    expect(a.client.list('bills')).toEqual(b.client.list('bills'));
  });

  test('দেরিতে পৌঁছানো পুরনো "মোছা" নতুন সম্পাদনাকে মুছতে পারে না', async () => {
    const { server, device, time } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('bills', 'B1', { amount: 100 });
    await a.client.sync(); await b.client.sync();
    a.transport.online = false;
    time.tick(10); a.client.remove('bills', 'B1'); // আগে মুছেছে, কিন্তু অফলাইন
    time.tick(10); b.client.upsert('bills', 'B1', { amount: 777 }); // পরে সম্পাদনা
    await b.client.sync(); // সার্ভারে আগে পৌঁছাল নতুনটি
    a.transport.online = true;
    await a.client.sync(); // পরে পৌঁছাল পুরনো delete
    await b.client.sync(); await a.client.sync();
    expect(server.list('bills')).toEqual([{ id: 'B1', amount: 777 }]);
    expect(a.client.list('bills')).toEqual([{ id: 'B1', amount: 777 }]);
  });

  test('মোছা রেকর্ড (tombstone) নতুন ডিভাইসেও পৌঁছায, রেকর্ড ফিরে আসে না', async () => {
    const { device, time } = world();
    const a = device('A');
    a.client.upsert('bills', 'B1', { amount: 100 }); time.tick();
    a.client.remove('bills', 'B1');
    await a.client.sync();
    const c = device('C'); // একদম নতুন ডিভাইস
    await c.client.sync();
    expect(c.client.list('bills')).toHaveLength(0);
  });
});

describe('৫. অফলাইনের হিসাব সার্ভারের হিসাবের সাথে হুবহু মেলে (পরীক্ষা ১-এর একই calc.js)', () => {
  test('অফলাইনে বিল ও পেমেন্ট করে হিসাব দেখা → সিংকের পর সার্ভার ও অন্য ডিভাইসে একই', async () => {
    const { server, device } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('budgets', BUDGET.id, BUDGET);
    await a.client.sync(); await b.client.sync();

    a.transport.online = false;
    a.client.upsert('bills', 'B1', { economicCode: '3111101', amount: toPaisa(10000) });
    a.client.upsert('bills', 'B2', { economicCode: '3111101', amount: toPaisa(2500.5) });
    a.client.upsert('payments', 'P1', { billId: 'B1', amount: toPaisa(4000) });
    const offline = summaryOf(a.client.list('budgets'), a.client.list('bills'), a.client.list('payments'));
    expect(offline.actual).toBe(toPaisa(4000));
    expect(offline.pending).toBe(toPaisa(6000) + toPaisa(2500.5));

    a.transport.online = true;
    await a.client.sync(); await b.client.sync();
    const onServer = summaryOf(server.list('budgets'), server.list('bills'), server.list('payments'));
    const onB = summaryOf(b.client.list('budgets'), b.client.list('bills'), b.client.list('payments'));
    expect(onServer).toEqual(offline);
    expect(onB).toEqual(offline);
  });

  test('দুই ডিভাইসে আলাদা পেমেন্ট (কিস্তি) দিলে দুটোই যোগ হয়, কোনোটি হারায় না', async () => {
    const { server, device } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('budgets', BUDGET.id, BUDGET);
    a.client.upsert('bills', 'B1', { economicCode: '3111101', amount: toPaisa(10000) });
    await a.client.sync(); await b.client.sync();

    a.client.upsert('payments', randomUUID(), { billId: 'B1', amount: toPaisa(3000) });
    b.client.upsert('payments', randomUUID(), { billId: 'B1', amount: toPaisa(2000) });
    await a.client.sync(); await b.client.sync(); await a.client.sync();
    const s = summaryOf(server.list('budgets'), server.list('bills'), server.list('payments'));
    expect(s.actual).toBe(toPaisa(5000));
    expect(s.pending).toBe(toPaisa(5000));
  });

  test('বাতিল করা বিল সিংকের পরও সব ডিভাইসে হিসাব থেকে বাদ', async () => {
    const { device, time } = world();
    const a = device('A'); const b = device('B');
    a.client.upsert('budgets', BUDGET.id, BUDGET);
    a.client.upsert('bills', 'B1', { economicCode: '3111101', amount: toPaisa(10000) });
    await a.client.sync(); await b.client.sync();
    time.tick(); a.client.upsert('bills', 'B1', { economicCode: '3111101', amount: toPaisa(10000), cancelled: true });
    await a.client.sync(); await b.client.sync();
    const s = summaryOf(b.client.list('budgets'), b.client.list('bills'), b.client.list('payments'));
    expect(s.pending).toBe(0);
  });
});
