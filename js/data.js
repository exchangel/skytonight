// the data files and the texts of the chosen language

import { localizeData } from '../core/i18n.js';

async function getJson(path) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
  return res.json();
}

// turkish, kept so that a change of language needs no download
let raw = null;
const overlays = new Map();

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
