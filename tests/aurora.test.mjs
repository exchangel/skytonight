// Kutup ışığı: jeomanyetik enlem, gereken Kp, NOAA verisinin okunması ve gece değerlendirmesi.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  geomagneticLatitude, requiredKp, visibilityLevel, parseKpForecast, fetchKpForecast,
  auroraForNight, auroraAlertWorthy, formatRequired, stormScale,
} from '../core/aurora.js';
import { evaluateNight } from '../core/night.js';
import { setLang } from '../core/i18n.js';
import { buildMessage } from '../notifier/template.js';
import { auroraPossibleSoon } from '../notifier/run.mjs';

const ISTANBUL = { lat: 41.01, lon: 28.97 };
const OSLO = { lat: 59.91, lon: 10.75 };
const BERLIN = { lat: 52.52, lon: 13.4 };

test('Jeomanyetik enlem: Avrupa coğrafi enleminden düşük, kutupta ~90°', () => {
  const ist = geomagneticLatitude(ISTANBUL.lat, ISTANBUL.lon);
  assert.ok(ist > 37.5 && ist < 39.5, `İstanbul ${ist}`);
  assert.ok(geomagneticLatitude(80.8, -72.6) > 89.9);
  assert.ok(geomagneticLatitude(-41, 29) < 0, 'güney yarımküre negatif');
});

test('Gereken Kp: kuzeye gidildikçe azalır, fotoğraf eşiği gözden düşüktür', () => {
  const oslo = requiredKp(OSLO.lat, OSLO.lon);
  const berlin = requiredKp(BERLIN.lat, BERLIN.lon);
  const ist = requiredKp(ISTANBUL.lat, ISTANBUL.lon);
  assert.ok(oslo.eye < berlin.eye && berlin.eye < ist.eye);
  for (const r of [oslo, berlin, ist]) assert.ok(r.camera <= r.eye);
  assert.ok(berlin.eye > 5 && berlin.eye < 7, `Berlin ${berlin.eye}`);
  assert.ok(ist.camera > 8 && ist.camera <= 9, `İstanbul foto ${ist.camera}`);
  assert.ok(ist.eye > 9, 'İstanbul şehir içi: Kp 9 bile çıplak göz için yetmeyebilir');
});

test('10 km yakınlık eşiği biraz düşürür', () => {
  const here = requiredKp(BERLIN.lat, BERLIN.lon, 0);
  const near = requiredKp(BERLIN.lat, BERLIN.lon, 10);
  assert.ok(near.eye < here.eye && here.eye - near.eye < 0.1);
});

test('Görülebilirlik seviyesi ve kullanıcı tercihi', () => {
  const req = { eye: 6, camera: 4.5 };
  assert.equal(visibilityLevel(6, req), 'eye');
  assert.equal(visibilityLevel(5, req), 'camera');
  assert.equal(visibilityLevel(3, req), null);
  assert.equal(auroraAlertWorthy({ level: 'camera' }, 'eye'), false);
  assert.equal(auroraAlertWorthy({ level: 'camera' }, 'camera'), true);
  assert.equal(auroraAlertWorthy({ level: 'eye' }, 'off'), false);
  assert.equal(auroraAlertWorthy(null, 'camera'), false);
  setLang('tr');
  assert.equal(formatRequired(9.4), "Kp 9'da bile zor");
  assert.equal(formatRequired(6.09), 'Kp ≥ 6,3');
  assert.equal(formatRequired(0), 'her Kp değerinde');
  assert.equal(stormScale(4.67), null);
  assert.equal(stormScale(6.67), 'G2');
  assert.equal(stormScale(9), 'G5');
});

test('NOAA biçimleri: yeni nesne dizisi ve eski tablo dizisi', () => {
  const modern = parseKpForecast([
    { time_tag: '2026-11-29T21:00:00', kp: 6.67, observed: 'predicted', noaa_scale: 'G2' },
    { time_tag: '2026-11-29T18:00:00', kp: 3.33, observed: 'observed', noaa_scale: null },
  ]);
  assert.equal(modern.length, 2);
  assert.equal(modern[0].start.toISOString(), '2026-11-29T18:00:00.000Z', 'UTC ve sıralı');
  assert.equal(modern[1].end.toISOString(), '2026-11-30T00:00:00.000Z');
  assert.equal(modern[1].kind, 'predicted');

  const legacy = parseKpForecast([
    ['time_tag', 'kp', 'observed', 'noaa_scale'],
    ['2024-05-10 21:00:00', '9.00', 'observed', 'G5'],
  ]);
  assert.equal(legacy[0].kp, 9);
  assert.equal(legacy[0].start.toISOString(), '2024-05-10T21:00:00.000Z');
});

test('fetchKpForecast: HTTP hatası anlaşılır mesaj verir', async () => {
  const fetchImpl = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(fetchKpForecast({ fetchImpl }), /503/);
});

const TZ = 'Europe/Istanbul';
const start = Date.UTC(2026, 10, 29, 0);
const weather = {
  timezone: TZ,
  hours: Array.from({ length: 72 }, (_, i) => ({
    time: new Date(start + i * 3600e3), temp: 5, rh: 60, dew: 0, pop: 0, cloud: 20, low: 0, mid: 0, high: 20,
    visibility: 30000, wind: 5, gust: 8, jet: 60, aod: 0.1, dust: 0,
  })),
};
const series = (kps) => kps.map((kp, i) => ({
  start: new Date(start + i * 3 * 3600e3), end: new Date(start + (i + 1) * 3 * 3600e3), kp, kind: 'predicted',
}));

test('Gece değerlendirmesi: yalnızca karanlık saatlerdeki Kp sayılır', () => {
  const sub = { name: 'T', place: 'Berlin', ...BERLIN, bortle: 4 };
  const night = evaluateNight({ key: '2026-11-29', location: sub, timeZone: 'Europe/Berlin', weather: { ...weather, timezone: 'Europe/Berlin' }, bortle: 4 });
  // 29 Kasım 12:00–15:00 UTC (gündüz) Kp 8, gece boyunca Kp 6.67.
  const kps = new Array(24).fill(1);
  kps[4] = 8;
  kps[7] = 6.67;
  const a = auroraForNight({ series: series(kps), window: night.window, lat: sub.lat, lon: sub.lon });
  assert.equal(a.maxKp, 6.67, 'gündüzdeki Kp 8 sayılmamalı');
  assert.equal(a.level, 'eye');
  assert.equal(a.direction, 'north');

  setLang('tr');
  const msg = buildMessage({ sub, night, picks: [], events: [], great: false, aurora: a, link: 'https://x.test/' });
  assert.equal(msg.subject, 'Kutup ışığı: Kp 6,7, çıplak gözle görülebilir');
  assert.match(msg.text, /G2 orta fırtına/);
  assert.match(msg.text, /bulut %20/);
  assert.match(msg.text, /Kuzey ufkunda/);
  assert.ok(msg.html.includes('Kp 6,7 · çıplak gözle görülebilir'));

  setLang('de');
  const de = buildMessage({ sub, night, picks: [], events: [], great: false, aurora: a, link: 'https://x.test/' });
  assert.equal(de.subject, 'Polarlicht: Kp 6,7, mit bloßem Auge sichtbar');
  assert.match(de.text, /G2-Sturm \(mäßig\)/);
  setLang('en');
  assert.match(buildMessage({ sub, night, picks: [], events: [], great: false, aurora: a, link: 'https://x.test/' }).subject, /^Aurora: Kp 6\.7, visible to the naked eye$/);
  setLang('tr');
});

test('Akşam kontrolü: Kp abonenin seviyesine yaklaşmıyorsa hava tahmini çekilmez', () => {
  const now = new Date(start + 18 * 3600e3);
  const s = series(new Array(24).fill(3));
  const sub = { ...BERLIN, email: 'a@b.c' };
  assert.equal(auroraPossibleSoon(sub, s, now), false);
  s[8].kp = 5; // 24:00–03:00 UTC: Berlin için fotoğraf seviyesi, göz değil
  assert.equal(auroraPossibleSoon(sub, s, now), false);
  assert.equal(auroraPossibleSoon({ ...sub, aurora: 'camera' }, s, now), true);
  assert.equal(auroraPossibleSoon({ ...sub, aurora: 'off' }, s, now), false);
  s[8].kp = 7;
  assert.equal(auroraPossibleSoon(sub, s, now), true);
});

test('Gece değerlendirmesi: "şimdi"den önce biten dilimler ve kapsanmayan geceler', () => {
  const night = evaluateNight({ key: '2026-11-29', location: { ...ISTANBUL }, timeZone: TZ, weather, bortle: 5 });
  const kps = new Array(24).fill(2);
  kps[6] = 9; // 18:00–21:00 UTC
  const s = series(kps);
  assert.equal(auroraForNight({ series: s, window: night.window, ...ISTANBUL }).maxKp, 9);
  assert.equal(auroraForNight({ series: s, window: night.window, ...ISTANBUL, now: new Date(Date.UTC(2026, 10, 29, 22)) }).maxKp, 2);
  assert.equal(auroraForNight({ series: s.slice(0, 2), window: night.window, ...ISTANBUL }), null);
  assert.equal(auroraForNight({ series: null, window: night.window, ...ISTANBUL }), null);
});
