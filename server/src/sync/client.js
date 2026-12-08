'use strict';
const { isNewer, keyOf } = require('./order');

// ডিভাইসের স্থানীয় সংরক্ষণ। ব্রাউজারে এর জায়গায় IndexedDB (Dexie) বসবে; interface একই থাকবে।
class MemoryStorage {
  constructor(snapshot) {
    const s = snapshot ? JSON.parse(snapshot) : { records: [], outbox: [], meta: { lastSeq: 0, counter: 0 } };
    this.records = new Map(s.records);
    this.outbox = s.outbox;
    this.meta = s.meta;
  }
  /** "ডিভাইস বন্ধ/ক্র্যাশ" অনুকরণের জন্য: এই মুহূর্তের অবস্থা স্ট্রিং হিসেবে নেওয়া। */
  snapshot() {
    return JSON.stringify({ records: [...this.records], outbox: this.outbox, meta: this.meta });
  }
}

class SyncClient {
  constructor({ deviceId, storage, transport, now = () => Date.now(), batchSize = 50 }) {
    Object.assign(this, { deviceId, storage, transport, now, batchSize });
    this._inflight = null;
  }

  // ---- স্থানীয় পরিবর্তন (অফলাইনেও কাজ করে) ----
  _write(type, collection, id, data) {
    const opId = `${this.deviceId}-${++this.storage.meta.counter}`;
    const op = { opId, type, collection, id, data: type === 'delete' ? null : data, updatedAt: this.now() };
    this.storage.records.set(keyOf(collection, id), {
      collection, id, data: op.data, updatedAt: op.updatedAt, opId, deleted: type === 'delete',
    });
    this.storage.outbox.push(op);
    return op;
  }
  upsert(collection, id, data) { return this._write('upsert', collection, id, data); }
  remove(collection, id) { return this._write('delete', collection, id, null); }

  list(collection) {
    return [...this.storage.records.values()]
      .filter((r) => r.collection === collection && !r.deleted)
      .map((r) => ({ id: r.id, ...r.data }));
  }
  get pendingCount() { return this.storage.outbox.length; }

  // ---- সিংক: একই সময়ে একটিই চলে ----
  sync() {
    if (this._inflight) return this._inflight;
    this._inflight = this._run().finally(() => { this._inflight = null; });
    return this._inflight;
  }

  async _run() {
    // ১) পাঠানো: ক্রমানুসারে ব্যাচে; সার্ভার "acked" বললেই কেবল সারি থেকে সরে
    while (this.storage.outbox.length) {
      const batch = this.storage.outbox.slice(0, this.batchSize);
      const { acked } = await this.transport.push(batch); // ব্যর্থ হলে এখানেই থামে, সারি অক্ষত
      const done = new Set(acked);
      this.storage.outbox = this.storage.outbox.filter((o) => !done.has(o.opId));
    }
    // ২) আনা: শেষ দেখা seq-এর পরের পরিবর্তন
    const { records, seq } = await this.transport.pull(this.storage.meta.lastSeq);
    for (const r of records) {
      const key = keyOf(r.collection, r.id);
      const local = this.storage.records.get(key);
      const pendingLocal = this.storage.outbox.some((o) => keyOf(o.collection, o.id) === key);
      if (pendingLocal) continue; // নিজের অপ্রেরিত পরিবর্তন আছে; সেটাই আগে যাবে
      if (isNewer(r, local)) {
        this.storage.records.set(key, {
          collection: r.collection, id: r.id, data: r.data,
          updatedAt: r.updatedAt, opId: r.opId, deleted: r.deleted,
        });
      }
    }
    this.storage.meta.lastSeq = seq;
  }
}
module.exports = { SyncClient, MemoryStorage };
