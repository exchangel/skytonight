// the site and the emails share the texts. some are functions, because grammar differs: turkish
// endings, german capitals. long texts about objects are in data/i18n

import tr from './locales/tr.js';
import en from './locales/en.js';
import de from './locales/de.js';

export const LANGUAGES = {
  tr: { label: 'Türkçe', locale: 'tr-TR' },
  en: { label: 'English', locale: 'en-GB' },
  de: { label: 'Deutsch', locale: 'de-DE' },
};

const DICTS = { tr, en, de };

let current = 'tr';

// "de-AT" and "EN" work too
export function normalizeLang(lang, fallback = 'en') {
  const code = String(lang || '').toLowerCase().slice(0, 2);
  return DICTS[code] ? code : fallback;
}

export function detectLang(preferred = []) {
  for (const p of preferred) {
    const code = normalizeLang(p, null);
    if (code) return code;
  }
  return 'en';
}

export function setLang(lang) {
  current = normalizeLang(lang, current);
  return current;
}

export function getLang() {
  return current;
}

export function getLocale() {
  return LANGUAGES[current].locale;
}

// falls back to turkish and then to the key itself
export function t(key, params) {
  const value = DICTS[current][key] ?? DICTS.tr[key];
  if (value == null) return key;
  return typeof value === 'function' ? value(params || {}) : value;
}

// for the tests
export function dictionaryKeys(lang) {
  return Object.keys(DICTS[lang] || {});
}

// puts the texts of a language over the turkish ones in the data. the data itself stays as it is
export function localizeData(data, overlay) {
  if (!overlay) return data;
  const merge = (base, extra) => (extra ? { ...base, ...extra } : base);
  const o = overlay;
  return {
    ...data,
    catalog: {
      ...data.catalog,
      objects: data.catalog.objects.map((obj) => merge(obj, o.objects && o.objects[obj.id])),
    },
    planets: Object.fromEntries(Object.entries(data.planets).map(([k, v]) => [k, merge(v, o.planets && o.planets[k])])),
    constellations: {
      ...data.constellations,
      names: { ...data.constellations.names, ...(o.constellations && o.constellations.names) },
      featured: data.constellations.featured.map((f) => merge(f, o.constellations && o.constellations.featured && o.constellations.featured[f.con])),
    },
    meteorShowers: data.meteorShowers
      ? data.meteorShowers.map((s) => merge(s, o.showers && o.showers[s.id]))
      : data.meteorShowers,
  };
}
