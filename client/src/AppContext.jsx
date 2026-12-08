import React, { createContext, useContext } from 'react';
import { STR } from './i18n.js';
export const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);
export const makeCtx = ({ lang, setLang, meta, reloadMeta }) => ({
  lang, setLang, t: STR[lang], meta, reloadMeta,
  collections: meta.collections, settings: meta.settings,
  lakh: meta.settings.lakh !== false,
  name: (field) => field.label[lang],
});
