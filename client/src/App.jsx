import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  NavLink,
  Navigate,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { api, getToken, setToken } from "./api.js";
import { AppCtx, makeCtx } from "./AppContext.jsx";
import { STR } from "./i18n.js";
import Dashboard from "./pages/Dashboard.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import EstimatePage from "./pages/EstimatePage.jsx";
import AccountsPage from "./pages/AccountsPage.jsx";
import ManagementPage from "./pages/ManagementPage.jsx";
import Reports from "./pages/Reports.jsx";
import Settings from "./pages/Settings.jsx";
import Login from "./pages/Login.jsx";

const ICONS = {
  dashboard: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  admin:
    "M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z",
  estimate:
    "M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM8 7h8M8 11h2M12 11h2M8 15h2M12 15h2",
  accounts:
    "M3 7a2 2 0 0 1 2-2h13a1 1 0 0 1 1 1v2M3 7v11a2 2 0 0 0 2 2h14a1 1 0 0 0 1-1v-3M3 7h16a2 2 0 0 1 2 2v3h-4a2 2 0 0 0 0 4h4",
  management:
    "M4 8h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18",
  reports: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  settings:
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  menu: "M4 6h16M4 12h16M4 18h16",
};
const Icon = ({ name }) => (
  <svg
    className="ico"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <path d={ICONS[name]} />
  </svg>
);

const NAV = [
  { key: "dashboard", to: "/", end: true },
  { key: "admin", to: "/admin" },
  { key: "estimate", to: "/estimate" },
  { key: "accounts", to: "/accounts" },
  { key: "management", to: "/management" },
  { key: "reports", to: "/reports" },
  { key: "settings", to: "/settings" },
];

const readLang = () => {
  try {
    return localStorage.getItem("lang");
  } catch {
    return null;
  }
};

export default function App() {
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState("");
  const [lang, setLangState] = useState(() => readLang() || "bn");
  const [open, setOpen] = useState(false);
  const [gate, setGate] = useState(null); // null = দেখা হচ্ছে, { officeName, language } = লগইন লাগবে
  const loc = useLocation();

  const isAuthErr = (e) =>
    e && e.status === 401 && e.data && e.data.code === "AUTH_REQUIRED";

  const loadMeta = useCallback(async () => {
    try {
      setMeta(await api.get("/api/meta"));
      setError("");
    } catch (e) {
      if (!isAuthErr(e)) setError(e.message);
    }
  }, []);

  // চালুর সময়: PIN লাগলে ও টোকেন না থাকলে লগইন পাতা; নইলে সরাসরি অ্যাপ
  const boot = useCallback(async () => {
    try {
      const st = await api.get("/api/auth/status");
      if (st.required && !getToken()) {
        setMeta(null);
        setError("");
        setGate({
          officeName: st.officeName,
          language: st.language,
          logo: st.logo,
        });
        return;
      }
      setGate(null);
      await loadMeta();
    } catch (e) {
      setError(e.message);
    }
  }, [loadMeta]);
  useEffect(() => {
    boot();
  }, [boot]);
  useEffect(() => {
    const h = () => boot();
    window.addEventListener("auth-required", h);
    return () => window.removeEventListener("auth-required", h);
  }, [boot]);
  const logout = () => {
    setToken("");
    boot();
  };
  useEffect(() => setOpen(false), [loc.pathname]);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  const setLang = useCallback((l) => {
    setLangState(l);
    try {
      localStorage.setItem("lang", l);
    } catch {
      /* ব্রাউজার বন্ধ রাখলে সমস্যা নেই */
    }
    api.put("/api/settings", { language: l }).catch(() => {});
  }, []);

  const ctx = useMemo(
    () =>
      meta ? makeCtx({ lang, setLang, meta, reloadMeta: loadMeta }) : null,
    [lang, setLang, meta, loadMeta],
  );
  const t = STR[lang];

  useEffect(() => {
    document.title =
      meta && meta.settings.officeName
        ? `${meta.settings.officeName} · ${t.appName}`
        : t.appName;
  }, [meta, t]);

  if (gate)
    return (
      <Login
        officeName={gate.officeName}
        logo={gate.logo}
        lang={readLang() || gate.language || "bn"}
        onSuccess={boot}
      />
    );

  if (!ctx) {
    return (
      <div className="boot">
        <h1>{t.appName}</h1>
        {error ? (
          <>
            <p className="form-error" role="alert">
              {error}
            </p>
            <p>
              {lang === "bn"
                ? "টার্মিনালে `npm run dev` (বা `npm start`) চালু আছে কি না দেখুন।"
                : "Check that `npm run dev` (or `npm start`) is running."}
            </p>
            <button className="btn primary" onClick={loadMeta}>
              {lang === "bn" ? "আবার চেষ্টা করুন" : "Try again"}
            </button>
          </>
        ) : (
          <p>{t.loading}</p>
        )}
      </div>
    );
  }

  const current =
    NAV.find((n) =>
      n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to),
    ) || NAV[0];
  const officeName = ctx.settings.officeName;
  const logo = ctx.settings.logo;
  const showHead = ctx.settings.printHeader !== false;
  const orient = ctx.settings.printOrientation;

  return (
    <AppCtx.Provider value={ctx}>
      <div className="shell">
        <aside className={`sidebar no-print ${open ? "open" : ""}`}>
          <div className="brand">
            <div className={`logo ${logo ? "has-img" : ""}`} aria-hidden="true">
              {logo ? <img src={logo} alt="" /> : "S"}
            </div>
            <div>
              <strong>{officeName || t.appName}</strong>
              <small>{officeName ? t.appName : t.tagline}</small>
            </div>
          </div>
          <nav>
            {NAV.map((n) => (
              <NavLink
                key={n.key}
                to={n.to}
                end={n.end}
                className={({ isActive }) => (isActive ? "nav active" : "nav")}
              >
                <Icon name={n.key} />
                <span>{t.nav[n.key]}</span>
              </NavLink>
            ))}
          </nav>
          <div className="side-foot">
            {ctx.settings.pinEnabled && (
              <button className="btn logout" onClick={logout}>
                ⎋ {t.auth.logout}
              </button>
            )}
            <div className="seg" role="group" aria-label={t.set.language}>
              <button
                className={lang === "bn" ? "on" : ""}
                onClick={() => setLang("bn")}
              >
                বাংলা
              </button>
              <button
                className={lang === "en" ? "on" : ""}
                onClick={() => setLang("en")}
              >
                English
              </button>
            </div>
          </div>
        </aside>
        {open && (
          <div className="scrim no-print" onClick={() => setOpen(false)} />
        )}

        <div className="main">
          <header className="topbar no-print">
            <button
              className="icon-btn menu-btn"
              onClick={() => setOpen(true)}
              aria-label="menu"
            >
              <Icon name="menu" />
            </button>
            <h1>{t.nav[current.key]}</h1>
          </header>
          <main className="content">
            {/* Print Settings: পাতার দিক (স্বয়ংক্রিয় হলে styles.css-এর আড়াআড়ি) */}
            {(orient === "portrait" || orient === "landscape") && (
              <style>{`@page { size: A4 ${orient}; margin: 12mm; }`}</style>
            )}
            {showHead && (officeName || logo) && (
              <div className="print-only print-head">
                {logo && <img className="print-logo" src={logo} alt="" />}
                <div>
                  <strong>{officeName}</strong>
                  {ctx.settings.address ? ` — ${ctx.settings.address}` : ""}
                </div>
              </div>
            )}
            <Routes>
              <Route path="/" element={<Dashboard />} />
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/estimate" element={<EstimatePage />} />
              <Route path="/accounts" element={<AccountsPage />} />
              <Route path="/management" element={<ManagementPage />} />
              <Route path="/reports" element={<Reports />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </main>
        </div>
      </div>
    </AppCtx.Provider>
  );
}
