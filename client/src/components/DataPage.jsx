import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api } from "../api.js";
import { fmt, fmtDate } from "../money.js";
import { useApp } from "../AppContext.jsx";
import FormModal from "./FormModal.jsx";
import Attachments from "./Attachments.jsx";
import ExportButtons from "./ExportButtons.jsx";
import DateInput from "./DateInput.jsx";
import { Modal, Toast, Empty } from "./ui.jsx";

/**
 * যেকোনো সংগ্রহের জন্য সাধারণ পাতা: তালিকা, খোঁজা, তারিখ ফিল্টার, নতুন/সম্পাদনা/দেখা/মোছা।
 * extraColumns: [{key,label,render(row)}], rowActions(row, reload), refOptions, formExtra
 */
export default function DataPage({
  name,
  extraColumns = [],
  rowActions,
  refOptions = {},
  formExtra,
  canDelete = () => true,
  canEdit = () => true,
}) {
  const { t, collections, lakh, name: fname } = useApp();
  const cfg = collections[name];
  const [rows, setRows] = useState([]);
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [modal, setModal] = useState(null); // {mode:'new'|'edit'|'view', row}
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(true);
  const [params, setParams] = useSearchParams();
  const [atts, setAtts] = useState([]); // বিদ্যমান রেকর্ডের সংযুক্ত ফাইল
  const [pending, setPending] = useState([]); // নতুন রেকর্ডের আপলোডের অপেক্ষায় ফাইল
  useEffect(() => {
    setAtts((modal && modal.row && modal.row.attachments) || []);
    setPending([]);
  }, [modal]);

  const load = useCallback(async () => {
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (from) qs.set("from", from);
    if (to) qs.set("to", to);
    try {
      setRows((await api.get(`/api/${name}?${qs}`)).data);
    } catch (e) {
      setToast({ kind: "error", text: e.message });
    }
    setLoading(false);
  }, [name, q, from, to]);

  useEffect(() => {
    const id = setTimeout(load, 200);
    return () => clearTimeout(id);
  }, [load]);
  useEffect(() => {
    if (params.get("new") === "1") {
      setModal({ mode: "new" });
      params.delete("new");
      setParams(params, { replace: true });
    }
  }, [params, setParams]);

  const columns = cfg.fields.filter(
    (f) => !f.hidden && (f.type !== "text" || f.inTable),
  );
  const render = (f, r) =>
    f.type === "money"
      ? r[f.name] || f.required
        ? fmt(r[f.name], lakh)
        : ""
      : f.type === "date"
        ? r[f.name] && <span className="nowrap">{fmtDate(r[f.name])}</span>
        : (r[f.name] ?? "");

  const save = async (form) => {
    const res =
      modal.mode === "edit"
        ? await api.put(`/api/${name}/${modal.row.id}`, form)
        : await api.post(`/api/${name}`, form);
    // নতুন রেকর্ড সংরক্ষিত হলে অপেক্ষায় থাকা ফাইলগুলো এবার আপলোড
    const failed = [];
    if (modal.mode !== "edit" && pending.length) {
      for (const f of pending) {
        try {
          await api.upload(`/api/${name}/${res.data.id}/attachments`, f);
        } catch (e) {
          failed.push(`${f.name} (${e.message})`);
        }
      }
    }
    setModal(null);
    setToast(
      failed.length
        ? { kind: "warn", text: `${t.attach.partFail}: ${failed.join("; ")}` }
        : res.warning
          ? { kind: "warn", text: `${t.saved}. ⚠ ${res.warning}` }
          : { kind: "ok", text: t.saved },
    );
    load();
  };
  const remove = async (r) => {
    if (!window.confirm(t.confirmDelete)) return;
    try {
      await api.del(`/api/${name}/${r.id}`);
      setToast({ kind: "ok", text: t.deleted });
      load();
    } catch (e) {
      setToast({ kind: "error", text: e.message });
    }
  };

  return (
    <div className="page">
      <div className="toolbar no-print">
        <input
          className="search"
          placeholder={t.search}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {cfg.dateField && (
          <>
            <label className="inline">
              {t.from}
              <DateInput value={from} onChange={setFrom} />
            </label>
            <label className="inline">
              {t.to}
              <DateInput value={to} onChange={setTo} />
            </label>
            {(from || to || q) && (
              <button
                className="btn ghost"
                onClick={() => {
                  setQ("");
                  setFrom("");
                  setTo("");
                }}
              >
                {t.clear}
              </button>
            )}
          </>
        )}
        <span className="spacer" />
        <ExportButtons
          path={`/api/${name}/export`}
          base={name}
          params={{ q, from, to }}
          onError={(text) => setToast({ kind: "error", text })}
        />
        <button className="btn ghost" onClick={() => window.print()}>
          🖨 {t.print}
        </button>
        <button
          className="btn primary"
          onClick={() => setModal({ mode: "new" })}
        >
          ＋ {t.add}
        </button>
      </div>

      <div className="table-wrap">
        <table className="table stack">
          <thead>
            <tr>
              {columns.map((f) => (
                <th key={f.name} className={f.type === "money" ? "num" : ""}>
                  {fname(f)}
                </th>
              ))}
              {extraColumns.map((c) => (
                <th key={c.key} className={c.num ? "num" : ""}>
                  {c.label(t)}
                </th>
              ))}
              {cfg.attachments && (
                <th className="no-print">{t.attach.title}</th>
              )}
              <th className="no-print">{t.actions}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={r.cancelled ? "muted-row" : ""}>
                {columns.map((f) => (
                  <td
                    key={f.name}
                    data-label={fname(f)}
                    className={f.type === "money" ? "num" : ""}
                  >
                    {render(f, r)}
                  </td>
                ))}
                {extraColumns.map((c) => (
                  <td
                    key={c.key}
                    data-label={c.label(t)}
                    className={c.num ? "num" : ""}
                  >
                    {c.render(r, { lakh, t })}
                  </td>
                ))}
                {cfg.attachments && (
                  <td className="no-print" data-label={t.attach.title}>
                    {r.attachments && r.attachments.length > 0 && (
                      <span className="attach-count">
                        📎 {r.attachments.length}
                      </span>
                    )}
                  </td>
                )}
                <td className="actions no-print">
                  <button
                    className="link"
                    onClick={() => setModal({ mode: "view", row: r })}
                  >
                    {t.view}
                  </button>
                  {canEdit(r) && (
                    <button
                      className="link"
                      onClick={() => setModal({ mode: "edit", row: r })}
                    >
                      {t.edit}
                    </button>
                  )}
                  {rowActions && rowActions(r, load, setToast)}
                  {canDelete(r) && (
                    <button className="link danger" onClick={() => remove(r)}>
                      {t.del}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && rows.length === 0 && <Empty>{t.noData}</Empty>}
      </div>

      {modal && modal.mode !== "view" && (
        <FormModal
          title={`${fname({ label: cfg.label })} — ${modal.mode === "edit" ? t.edit : t.add}`}
          fields={cfg.fields}
          initial={modal.row}
          refOptions={refOptions}
          extra={(form, initial) => (
            <>
              {formExtra && formExtra(form, initial)}
              {cfg.attachments &&
                (name !== "management" ||
                  form.type === "Documents" ||
                  atts.length > 0) && (
                  <Attachments
                    col={name}
                    recordId={modal.mode === "edit" ? modal.row.id : ""}
                    items={atts}
                    onItemsChange={(n) => {
                      setAtts(n);
                      load();
                    }}
                    pending={pending}
                    setPending={setPending}
                  />
                )}
            </>
          )}
          onSubmit={save}
          onClose={() => setModal(null)}
        />
      )}
      {modal && modal.mode === "view" && (
        <Modal
          title={`${fname({ label: cfg.label })} — ${t.view}`}
          onClose={() => setModal(null)}
        >
          <dl className="detail">
            {cfg.fields
              .filter((f) => !f.hidden)
              .map((f) => (
                <React.Fragment key={f.name}>
                  <dt>{fname(f)}</dt>
                  <dd>{render(f, modal.row) || "—"}</dd>
                </React.Fragment>
              ))}
            {extraColumns.map((c) => (
              <React.Fragment key={c.key}>
                <dt>{c.label(t)}</dt>
                <dd>{c.render(modal.row, { lakh, t })}</dd>
              </React.Fragment>
            ))}
          </dl>
          {modal.row.attachments && modal.row.attachments.length > 0 && (
            <Attachments
              col={name}
              recordId={modal.row.id}
              items={modal.row.attachments}
              readOnly
            />
          )}
        </Modal>
      )}
      <Toast toast={toast} onDone={() => setToast(null)} />
    </div>
  );
}
