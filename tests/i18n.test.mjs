// Çeviriler: üç dilde aynı anahtarlar, veri çevirilerinde eksik metin yok, biçimler doğru.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dictionaryKeys, setLang, normalizeLang, detectLang, localizeData, t } from '../core/i18n.js';
import { pointingInstruction } from '../core/directions.js';
import { formatPercent, formatDuration, formatTimeAt } from '../core/format.js';
import { buildTargets } from '../core/objects.js';

const readJson = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url), 'utf8'));
const raw = {
  catalog: readJson('data/catalog.json'),
  planets: readJson('data/planets.json'),
  constellations: readJson('data/constellations.json'),
  meteorShowers: readJson('data/meteor-showers.json'),
};
const TEXT_FIELDS = ['name', 'info', 'tip', 'see'];

test('Sözlükler: üç dil aynı anahtarları taşır', () => {
  const tr = dictionaryKeys('tr').sort();
  assert.deepEqual(dictionaryKeys('en').sort(), tr);
  assert.deepEqual(dictionaryKeys('de').sort(), tr);
});

test('Dil seçimi: bilinmeyen diller İngilizceye düşer', () => {
  assert.equal(normalizeLang('de-AT'), 'de');
  assert.equal(normalizeLang('fr'), 'en');
  assert.equal(normalizeLang(undefined, 'tr'), 'tr');
  assert.equal(detectLang(['fr-FR', 'tr-TR']), 'tr');
  assert.equal(detectLang(['ja']), 'en');
});

for (const lang of ['en', 'de']) {
  test(`Veri çevirisi (${lang}): Türkçe metin kalmaz`, () => {
    const data = localizeData(raw, readJson(`data/i18n/${lang}.json`));
    const pairs = [
      ...raw.catalog.objects.map((o, i) => [o, data.catalog.objects[i]]),
      ...Object.keys(raw.planets).map((k) => [raw.planets[k], data.planets[k]]),
      ...raw.constellations.featured.map((f, i) => [f, data.constellations.featured[i]]),
    ];
    for (const [tr, loc] of pairs) {
      for (const f of TEXT_FIELDS) {
        if (tr[f] == null) continue;
        assert.ok(loc[f] && loc[f] !== tr[f] || f === 'name', `${tr.id || tr.name}.${f} çevrilmemiş`);
      }
    }
    for (const code of Object.keys(raw.constellations.names)) assert.ok(data.constellations.names[code], code);
    const overlay = readJson(`data/i18n/${lang}.json`);
    for (const s of raw.meteorShowers) assert.ok(overlay.showers[s.id] && overlay.showers[s.id].name, `meteor ${s.id}`);
    // Hedef listesi çeviriyle de kurulabilmeli.
    assert.equal(buildTargets(data).length, buildTargets(raw).length);
  });
}

test('Yön tarifi ve biçimler dile göre değişir', () => {
  setLang('en');
  assert.equal(pointingInstruction(135, 35), 'face south-east (135°) and look 35° above the horizon (≈3.5 fists).');
  assert.equal(formatPercent(0.42), '42%');
  assert.equal(formatDuration(320), '5 h 20 min');
  assert.equal(formatTimeAt(new Date('2026-10-20T22:30:00Z'), 'UTC'), 'At 22:30,');
  setLang('de');
  assert.equal(pointingInstruction(135, 35), 'Dreh dich nach Südosten (135°) und schau 35° über den Horizont (≈3,5 Fäuste).');
  assert.equal(formatPercent(0.42), '42 %');
  assert.equal(t('status.good'), 'Beobachtungsnacht');
  setLang('tr');
  assert.equal(formatPercent(0.42), '%42');
});
