import React, { createContext, useContext } from "react";
import { STR } from "./i18n.js";
import { setDateFormat } from "./money.js";
export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);
export const makeCtx = ({ lang, setLang, meta, reloadMeta }) => {
  setDateFormat(meta.settings.dateFormat);
  return {
    lang,
    setLang,
    t: STR[lang],
    meta,
    reloadMeta,
    collections: meta.collections,
    settings: meta.settings,
    lakh: meta.settings.lakh !== false,
    name: (field) => field.label[lang],
  };
};
