'use strict';
const fs = require('fs');
const path = require('path');

// ছোট, নির্ভরযোগ্য ফাইল-ভিত্তিক স্টোর। MongoDB ছাড়াই অ্যাপ চালানো ও পরীক্ষার জন্য।
// file = null হলে শুধু মেমোরিতে থাকে (পরীক্ষায় ব্যবহার হয়)।
class FileStore {
  constructor(file = null) {
    this.file = file;
    this.data = {};
    this._chain = Promise.resolve();
    if (file && fs.existsSync(file)) {
      try { this.data = JSON.parse(fs.readFileSync(file, 'utf8')); }
      catch (e) { throw new Error(`ডেটা ফাইল পড়া যায়নি (${file}): ${e.message}`); }
    }
  }

  _persist() {
    if (!this.file) return Promise.resolve();
    // লেখাগুলো একটার পর একটা চলে; আগে tmp-তে লিখে rename, যেন মাঝপথে বন্ধ হলে ফাইল নষ্ট না হয়
    this._chain = this._chain.then(() => {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.data));
      fs.renameSync(tmp, this.file);
    });
    return this._chain;
  }

  collection(name) {
    const rows = () => (this.data[name] = this.data[name] || []);
    const clone = (x) => (x ? JSON.parse(JSON.stringify(x)) : x);
    return {
      list: async () => clone(rows()),
      get: async (id) => clone(rows().find((r) => r.id === id) || null),
      create: async (doc) => { rows().push(clone(doc)); await this._persist(); return clone(doc); },
      update: async (id, patch) => {
        const i = rows().findIndex((r) => r.id === id);
        if (i < 0) return null;
        rows()[i] = { ...rows()[i], ...clone(patch) };
        await this._persist();
        return clone(rows()[i]);
      },
      remove: async (id) => {
        const before = rows().length;
        this.data[name] = rows().filter((r) => r.id !== id);
        await this._persist();
        return this.data[name].length < before;
      },
    };
  }
  async close() { await this._chain; }
}
module.exports = { FileStore };
