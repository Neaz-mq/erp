import React, { useState } from "react";
import { api, setToken } from "../api.js";
import { STR } from "../i18n.js";

export default function Login({ officeName, logo, lang, onSuccess }) {
  const S = STR[lang];
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const r = await api.post("/api/auth/login", { pin });
      setToken(r.token);
      await onSuccess();
    } catch (err) {
      setError(err.message);
      setPin("");
      setBusy(false);
    }
  };

  return (
    <div className="boot login">
      {logo ? (
        <div className="logo has-img login-logo" aria-hidden="true">
          <img src={logo} alt="" />
        </div>
      ) : (
        <div
          className="logo"
          aria-hidden="true"
          style={{
            margin: "0 auto 14px",
            background: "var(--navy)",
            color: "#fff",
          }}
        >
          S
        </div>
      )}
      <h1>{officeName || S.appName}</h1>
      <p className="muted">{S.auth.title}</p>
      <form onSubmit={submit} style={{ textAlign: "left" }}>
        <label className="field">
          <span>{S.auth.pin}</span>
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
          />
        </label>
        {error && (
          <div className="form-error" role="alert">
            {error}
          </div>
        )}
        <div className="form-actions" style={{ justifyContent: "stretch" }}>
          <button
            className="btn primary"
            style={{ width: "100%", justifyContent: "center" }}
            disabled={busy || !pin}
          >
            {S.auth.enter}
          </button>
        </div>
      </form>
    </div>
  );
}
