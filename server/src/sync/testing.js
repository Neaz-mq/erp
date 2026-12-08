'use strict';
// পরীক্ষার জন্য নকল নেটওয়ার্ক: বিচ্ছিন্ন হওয়া, ও সবচেয়ে বিপজ্জনক ঘটনা,
// "সার্ভার কাজটি করল কিন্তু উত্তর ডিভাইসে পৌঁছাল না", অনুকরণ করে।
class FakeTransport {
  constructor(server) {
    this.server = server;
    this.online = true;
    this.loseNextPushResponse = false;
    this.failNextPush = false;
    this.pushCalls = 0;
  }
  _check() { if (!this.online) throw new Error('offline'); }
  async push(ops) {
    this._check();
    this.pushCalls++;
    if (this.failNextPush) { this.failNextPush = false; throw new Error('request failed'); }
    const res = this.server.push(JSON.parse(JSON.stringify(ops)));
    if (this.loseNextPushResponse) { this.loseNextPushResponse = false; throw new Error('response lost'); }
    return res;
  }
  async pull(since) { this._check(); return JSON.parse(JSON.stringify(this.server.pull(since))); }
}
/** হাতে চালানো ঘড়ি, যেন সময় নিয়ন্ত্রণ করা যায়। */
const clock = (start = 1000) => { let t = start; const f = () => t; f.set = (v) => { t = v; }; f.tick = (d = 1) => { t += d; return t; }; return f; };
module.exports = { FakeTransport, clock };
