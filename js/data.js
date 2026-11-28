/**
 * data.js — Statik veri dosyalarını (katalog, gezegen metinleri, takımyıldızlar,
 * meteor yağmurları) ve seçili dilin çeviri dosyasını yükler. Service worker bunları
 * önbelleğe aldığı için ikinci açılıştan itibaren çevrimdışı da çalışır.
 */

import { localizeData } from '../core/i18n.js';

async function getJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

/** Ham (Türkçe) veri; dil değişince yeniden indirmemek için saklanır. */
let raw = null;
const overlays = new Map();

/**
 * @param {string} lang 'tr' | 'en' | 'de'
 * @returns {Promise<{catalog:object, planets:object, constellations:object, meteorShowers:Array}>}
 */
export async function loadData(lang) {
  if (!raw) {
    const [catalog, planets, constellations, meteorShowers] = await Promise.all([
      getJson('data/catalog.json'),
      getJson('data/planets.json'),
      getJson('data/constellations.json'),
      getJson('data/meteor-showers.json'),
    ]);
    raw = { catalog, planets, constellations, meteorShowers };
  }
  if (lang === 'tr') return raw;
  if (!overlays.has(lang)) overlays.set(lang, await getJson(`data/i18n/${lang}.json`));
  return localizeData(raw, overlays.get(lang));
}
