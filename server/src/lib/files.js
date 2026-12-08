"use strict";
// ফাইল সংযুক্তির স্টোরেজ। Cloudinary-তে "authenticated" (private) ধরনে রাখা হয়,
// তাই সরাসরি লিংক জানলেও কেউ খুলতে পারে না; ডাউনলোড সবসময় আমাদের সার্ভার (লগইন যাচাই করে) দিয়ে যায়।
const path = require("path");

const MAX_BYTES = 5 * 1024 * 1024; // প্রতি ফাইল সর্বোচ্চ ৫ MB (ক্লায়েন্ট বললে বদলানো যাবে)
const ALLOWED = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".doc": "application/msword",
  ".docx":
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
};

function mimeFor(name) {
  return ALLOWED[path.extname(String(name || "")).toLowerCase()] || null;
}

/** Cloudinary স্টোরেজ। CLOUDINARY_URL অথবা তিনটি আলাদা ভেরিয়েবল থাকলে চালু হয়। */
function createCloudinaryStorage(env = process.env) {
  const hasUrl = !!env.CLOUDINARY_URL;
  const hasParts =
    env.CLOUDINARY_CLOUD_NAME &&
    env.CLOUDINARY_API_KEY &&
    env.CLOUDINARY_API_SECRET;
  if (!hasUrl && !hasParts) return null;

  const { v2: cloudinary } = require("cloudinary");
  if (hasParts) {
    cloudinary.config({
      cloud_name: env.CLOUDINARY_CLOUD_NAME,
      api_key: env.CLOUDINARY_API_KEY,
      api_secret: env.CLOUDINARY_API_SECRET,
      secure: true,
    });
  } else {
    cloudinary.config({ secure: true });
  }
  const folder = env.CLOUDINARY_FOLDER || "smart-office-erp";

  return {
    kind: "cloudinary",
    async put(key, buffer) {
      const publicId = `${folder}/${key}`;
      await new Promise((resolve, reject) => {
        cloudinary.uploader
          .upload_stream(
            {
              public_id: publicId,
              resource_type: "raw",
              type: "authenticated",
              overwrite: false,
            },
            (err, result) => (err ? reject(err) : resolve(result)),
          )
          .end(buffer);
      });
      return { ref: publicId };
    },
    async get(ref) {
      const url = cloudinary.url(ref, {
        resource_type: "raw",
        type: "authenticated",
        sign_url: true,
        secure: true,
      });
      const res = await fetch(url);
      if (!res.ok) throw new Error(`ফাইল আনা যায়নি (${res.status})`);
      return Buffer.from(await res.arrayBuffer());
    },
    async remove(ref) {
      await cloudinary.uploader.destroy(ref, {
        resource_type: "raw",
        type: "authenticated",
        invalidate: true,
      });
    },
  };
}

/** টেস্টের জন্য: মেমরিতে রাখে, কোনো নেটওয়ার্ক লাগে না। */
function createMemoryStorage() {
  const m = new Map();
  return {
    kind: "memory",
    m,
    async put(key, buffer) {
      m.set(key, Buffer.from(buffer));
      return { ref: key };
    },
    async get(ref) {
      if (!m.has(ref)) throw new Error("ফাইল নেই");
      return m.get(ref);
    },
    async remove(ref) {
      m.delete(ref);
    },
  };
}

module.exports = {
  MAX_BYTES,
  ALLOWED,
  mimeFor,
  createCloudinaryStorage,
  createMemoryStorage,
};
