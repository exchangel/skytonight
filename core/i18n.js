/**
 * i18n.js — Dil seçimi ve çeviri.
 *
 * Site ve e-posta betiği aynı sözlükleri kullanır. Dil modül düzeyinde tutulur
 * (setLang): tarayıcıda kullanıcı seçer, e-posta betiğinde her abone için ayrı ayarlanır.
 *
 * Sözlük değerleri ya düz metin ya da parametre alan fonksiyondur. Fonksiyon kullanmamızın
 * sebebi dilbilgisi: Türkçedeki ekler, Almancadaki büyük harfler gibi şeyleri her dil
 * kendi içinde çözer.
 *
 * Gök cismi açıklamaları gibi uzun metinler sözlükte değil, data/i18n/<dil>.json
 * dosyalarındadır; localizeData() bunları ana veri dosyalarının üstüne yazar.
 */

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

/** "de-AT", "EN" gibi değerleri desteklenen bir dile çevirir; bilinmiyorsa `fallback`. */
export function normalizeLang(lang, fallback = 'en') {
  const code = String(lang || '').toLowerCase().slice(0, 2);
  return DICTS[code] ? code : fallback;
}

/** Tarayıcının dil listesinden ilk desteklenen dili seçer. */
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

/** Intl için yerel ayar: tarih, saat ve sayı biçimleri buna göre yazılır. */
export function getLocale() {
  return LANGUAGES[current].locale;
}

/**
 * Çeviri. Eksik anahtar önce Türkçeye (kaynak dil), o da yoksa anahtarın kendisine düşer;
 * testler üç sözlüğün aynı anahtarlara sahip olduğunu ayrıca denetler.
 */
export function t(key, params) {
  const value = DICTS[current][key] ?? DICTS.tr[key];
  if (value == null) return key;
  return typeof value === 'function' ? value(params || {}) : value;
}

/** Sözlük anahtarları (testler için). */
export function dictionaryKeys(lang) {
  return Object.keys(DICTS[lang] || {});
}

/**
 * Veri dosyalarındaki Türkçe metinlerin yerine seçilen dilin metinlerini koyar.
 * Orijinal nesneler değiştirilmez; dil değişince ham veriden yeniden üretilebilir.
 *
 * @param {{catalog:object, planets:object, constellations:object, meteorShowers?:Array}} data
 * @param {object|null} overlay data/i18n/<dil>.json (Türkçe için null)
 */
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
