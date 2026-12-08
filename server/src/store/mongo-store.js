'use strict';
const mongoose = require('mongoose');

// MongoDB (Atlas) স্টোর। যাচাই API স্তরে হয়, তাই এখানে কাঠামো শিথিল (strict: false)।
// FileStore-এর সাথে একই interface, তাই বাকি কোড কোনটা চলছে তা জানে না।
class MongoStore {
  constructor(uri) { this.uri = uri; this.models = {}; }

  async connect() {
    mongoose.set('strictQuery', true);
    await mongoose.connect(this.uri, { serverSelectionTimeoutMS: 10000 });
    return this;
  }

  _model(name) {
    if (!this.models[name]) {
      const schema = new mongoose.Schema({ id: { type: String, required: true, unique: true, index: true } }, { strict: false, versionKey: false });
      this.models[name] = mongoose.models[name] || mongoose.model(name, schema, name);
    }
    return this.models[name];
  }

  collection(name) {
    const M = this._model(name);
    const clean = (d) => { if (!d) return d; const { _id, ...rest } = d; return rest; };
    return {
      list: async () => (await M.find().lean()).map(clean),
      get: async (id) => clean(await M.findOne({ id }).lean()),
      create: async (doc) => { await M.create(doc); return doc; },
      update: async (id, patch) => clean(await M.findOneAndUpdate({ id }, { $set: patch }, { new: true }).lean()),
      remove: async (id) => (await M.deleteOne({ id })).deletedCount > 0,
    };
  }
  async close() { await mongoose.disconnect(); }
}
module.exports = { MongoStore };
