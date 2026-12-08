'use strict';
const { isNewer, keyOf } = require('./order');

// সিংক সার্ভারের মূল যুক্তি (ডেটাবেস ছাড়া, মেমোরিতে)। পরে Express ও MongoDB-তে বসানো হবে।
class SyncServer {
  constructor() {
    this.records = new Map(); // key -> {collection,id,data,updatedAt,opId,deleted,seq}
    this.seq = 0;
  }

  /**
   * ডিভাইসের পাঠানো পরিবর্তনের ব্যাচ গ্রহণ।
   * একই ব্যাচ দুবার এলেও কিছু বদলায় না: রেকর্ডের নিজস্ব UUID থাকায় এবং isNewer-এর কঠোর
   * তুলনার কারণে একই (updatedAt, opId) আবার এলে "নতুন" গণ্য হয় না। আলাদা opId-তালিকা লাগে না।
   */
  push(ops) {
    for (const op of ops) {
      const key = keyOf(op.collection, op.id);
      const incoming = {
        collection: op.collection, id: op.id,
        data: op.type === 'delete' ? null : op.data,
        updatedAt: op.updatedAt, opId: op.opId, deleted: op.type === 'delete',
      };
      if (isNewer(incoming, this.records.get(key))) {
        this.records.set(key, { ...incoming, seq: ++this.seq });
      }
    }
    return { acked: ops.map((o) => o.opId) };
  }

  /** since-এর পরের সব পরিবর্তন (মোছা রেকর্ডসহ)। */
  pull(sinceSeq) {
    const records = [...this.records.values()].filter((r) => r.seq > sinceSeq);
    return { records, seq: this.seq };
  }

  list(collection) {
    return [...this.records.values()]
      .filter((r) => r.collection === collection && !r.deleted)
      .map((r) => ({ id: r.id, ...r.data }));
  }
}
module.exports = { SyncServer };
