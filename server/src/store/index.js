'use strict';
const path = require('path');
const { FileStore } = require('./file-store');
const { MongoStore } = require('./mongo-store');

/** MONGODB_URI থাকলে MongoDB, না থাকলে ফাইল (data/dev-db.json)। */
async function createStore({ mongoUri, dataFile } = {}) {
  if (mongoUri) {
    const s = await new MongoStore(mongoUri).connect();
    return { store: s, kind: 'mongodb' };
  }
  const file = dataFile || path.join(__dirname, '..', '..', 'data', 'dev-db.json');
  return { store: new FileStore(file), kind: `file (${file})` };
}
module.exports = { createStore };
