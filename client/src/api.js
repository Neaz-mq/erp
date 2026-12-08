const KEY = "auth_token";
export const getToken = () => {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};
export const setToken = (t) => {
  try {
    if (t) localStorage.setItem(KEY, t);
    else localStorage.removeItem(KEY);
  } catch {
    /* ব্রাউজার বন্ধ রাখলে সমস্যা নেই */
  }
};

const headers = (body) => {
  const h = {};
  if (body) h["Content-Type"] = "application/json";
  const tk = getToken();
  if (tk) h.Authorization = `Bearer ${tk}`;
  return h;
};

// সার্ভার "লগইন করুন" বললে টোকেন মুছে অ্যাপকে জানায়, তখন লগইন পাতা আসে
function authExpired(res, json) {
  if (res.status === 401 && json && json.code === "AUTH_REQUIRED") {
    setToken("");
    window.dispatchEvent(new Event("auth-required"));
  }
}

async function call(method, url, body) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: headers(body),
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(
      new Error("সার্ভারের সাথে যোগাযোগ হচ্ছে না। সার্ভার চালু আছে কি?"),
      { status: 0 },
    );
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    authExpired(res, json);
    throw Object.assign(new Error(json.error || "সমস্যা হয়েছে"), {
      status: res.status,
      data: json,
    });
  }
  return json;
}

// ফাইল নামানো (ব্যাকআপ): সাধারণ লিংকে টোকেন যায় না, তাই fetch করে ফাইল বানানো হয়
async function download(url, filename) {
  let res;
  try {
    res = await fetch(url, { headers: headers() });
  } catch {
    throw Object.assign(
      new Error("সার্ভারের সাথে যোগাযোগ হচ্ছে না। সার্ভার চালু আছে কি?"),
      { status: 0 },
    );
  }
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    authExpired(res, json);
    throw Object.assign(new Error(json.error || "সমস্যা হয়েছে"), {
      status: res.status,
      data: json,
    });
  }
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ফাইল আপলোড: ফাইলের বাইটই body, নাম query-তে
async function upload(url, file) {
  let res;
  try {
    res = await fetch(`${url}?name=${encodeURIComponent(file.name)}`, {
      method: "POST",
      headers: { ...headers(), "Content-Type": "application/octet-stream" },
      body: file,
    });
  } catch {
    throw Object.assign(
      new Error("সার্ভারের সাথে যোগাযোগ হচ্ছে না। সার্ভার চালু আছে কি?"),
      { status: 0 },
    );
  }
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    authExpired(res, json);
    throw Object.assign(new Error(json.error || "সমস্যা হয়েছে"), {
      status: res.status,
      data: json,
    });
  }
  return json;
}

// ফাইল নতুন ট্যাবে খোলা: সার্ভার থেকে ছোট মেয়াদের লিংক নিই (লিংকের শেষে ফাইলের নাম থাকে,
// তাই ট্যাব ও PDF টুলবারে নাম দেখায়)। ট্যাব আগে খুলি, নইলে ব্রাউজার পপআপ আটকে দিতে পারে।
async function openFile(url) {
  const w = window.open("", "_blank");
  try {
    const r = await call("POST", `${url}/link`);
    const href = r.data.url;
    if (w) w.location.href = href;
    else window.location.href = href;
  } catch (e) {
    if (w) w.close();
    throw e;
  }
}

export const api = {
  get: (u) => call("GET", u),
  post: (u, b) => call("POST", u, b),
  put: (u, b) => call("PUT", u, b),
  del: (u) => call("DELETE", u),
  download,
  upload,
  openFile,
};
