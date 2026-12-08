'use strict';
// দুটি সংস্করণের মধ্যে কোনটি নতুন, তা ঠিক করার একটাই নিয়ম (সার্ভার ও ক্লায়েন্ট দুজনেই এটা ব্যবহার করে)।
// প্রথমে সময় (updatedAt), সমান হলে opId-র অক্ষরক্রম। তাই দুই ডিভাইসে একই সময় হলেও ফল সবসময় একই হয়।
function isNewer(a, b) {
  if (!b) return true;
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt;
  return a.opId > b.opId;
}
const keyOf = (collection, id) => `${collection}:${id}`;
module.exports = { isNewer, keyOf };
