// E-posta metni, site bağlantısı, abone listesi ve hatırlatıcı zamanlaması.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { evaluateNight } from '../core/night.js';
import { setLang } from '../core/i18n.js';
import { buildMessage, siteLink } from '../notifier/template.js';
import { parseSubscribers, remindToday } from '../notifier/run.mjs';

const TZ = 'Europe/Istanbul';
const start = Date.UTC(2026, 9, 19, 0);
const weather = {
  timezone: TZ,
  hours: Array.from({ length: 96 }, (_, i) => ({
    time: new Date(start + i * 3600e3), temp: 10, rh: 50, dew: 0, pop: 0, cloud: 0, low: 0, mid: 0, high: 0,
    visibility: 40000, wind: 4, gust: 6, jet: 40, aod: 0.05, dust: 0,
  })),
};
const sub = { name: 'Test', place: 'Kırsal <yer>', lat: 39.92, lon: 32.85, bortle: 3, threshold: 75, email: 'a@b.test' };
const reminder = { id: 'meteor-orionids-2026', title: 'Orionid meteor yağmuru zirvesi', text: 'Saatte ~20 meteor.', time: new Date('2026-10-20T19:00:00Z') };

test('Site bağlantısı konum, gece ve dili taşır', () => {
  setLang('tr');
  const url = new URL(siteLink('https://exchangel.github.io/skytonight', sub, '2026-10-20'));
  assert.equal(url.pathname, '/skytonight/');
  assert.equal(url.searchParams.get('lat'), '39.92');
  assert.equal(url.searchParams.get('name'), 'Kırsal <yer>');
  assert.equal(url.searchParams.get('date'), '2026-10-20');
  assert.equal(url.searchParams.get('lang'), 'tr');
});

test('E-posta: konu, özet satırı ve HTML kaçırma', () => {
  setLang('tr');
  const night = evaluateNight({ key: '2026-10-20', location: sub, timeZone: TZ, weather, bortle: 3 });
  const msg = buildMessage({ sub, night, picks: [], events: [], great: true, link: 'https://x.test/' });
  assert.match(msg.subject, /gözlem gecesi/);
  assert.match(msg.text, /Kırsal <yer>/);
  assert.match(msg.text, /En iyi saatler/);
  assert.ok(msg.html.includes('Kırsal &lt;yer&gt;'), 'HTML içinde yer adı kaçırılmalı');
  assert.doesNotMatch(msg.subject, /\p{Extended_Pictographic}/u, 'konuda emoji olmamalı');
});

test('Hatırlatıcı e-postası olayı ve o gecenin skorunu içerir', () => {
  setLang('tr');
  const night = evaluateNight({ key: '2026-10-20', location: sub, timeZone: TZ, weather, bortle: 3 });
  const msg = buildMessage({ sub, night, picks: [], events: [reminder], reminders: [reminder], great: false, link: 'https://x.test/' });
  assert.match(msg.subject, /^Hatırlatma: Orionid meteor yağmuru zirvesi · bu gece \d+\/100$/);
  assert.match(msg.text, /Saatte ~20 meteor/);
  // Hatırlatılan olay, "bu geceki olaylar" listesinde ikinci kez yazılmaz.
  assert.equal(msg.text.split('Orionid').length - 1, 1);
});

test('E-posta abonenin dilinde yazılır', () => {
  setLang('en');
  const night = evaluateNight({ key: '2026-10-20', location: sub, timeZone: TZ, weather, bortle: 3 });
  const msg = buildMessage({ sub, night, picks: [], events: [], great: true, link: 'https://x.test/' });
  assert.match(msg.subject, /^Good night for observing \(\d+\/100\)$/);
  assert.match(msg.text, /Best hours/);
  assert.match(msg.html, /<html lang="en">/);
  setLang('tr');
});

test('Abone listesi: e-posta zorunlu, hatalı kayıtlar atlanır', () => {
  const list = parseSubscribers(JSON.stringify([
    { name: 'ok', lat: 41, lon: 29, email: 'x@y.z' },
    { name: 'eski ntfy', lat: 41, lon: 29, ntfy: 'kanal' },
    { name: 'konumsuz', email: 'x@y.z' },
  ]));
  assert.deepEqual(list.map((s) => s.name), ['ok']);
  assert.throws(() => parseSubscribers(''), /boş/);
});

test('Hatırlatıcı günü: bugün 16:00 – yarın 16:00 arası olaylar bugün gönderilir', () => {
  const now = new Date('2026-10-20T13:10:00Z'); // 16:10 İstanbul
  const at = (iso) => ({ time: new Date(iso) });
  assert.ok(remindToday(at('2026-10-20T19:00:00Z'), now, TZ), 'bu akşam 22:00');
  assert.ok(remindToday(at('2026-10-21T00:30:00Z'), now, TZ), 'gece 03:30');
  assert.ok(remindToday(at('2026-10-21T07:00:00Z'), now, TZ), 'yarın 10:00 (Güneş tutulması gibi gündüz olayı)');
  assert.ok(!remindToday(at('2026-10-21T14:00:00Z'), now, TZ), 'yarın 17:00 → yarının e-postası');
  assert.ok(!remindToday(at('2026-10-20T12:00:00Z'), now, TZ), 'bugün 15:00 → dünün e-postasıydı');
});

test('Sitede kurulan her hatırlatıcı, olay günü betikte aynı kimlikle bulunur', async () => {
  const { readFileSync } = await import('node:fs');
  const { upcomingEvents } = await import('../core/events.js');
  const { currentNightKey, zonedTimeToUtc, dateKey, parseDateKey } = await import('../core/format.js');
  const meteorShowers = JSON.parse(readFileSync(new URL('../data/meteor-showers.json', import.meta.url), 'utf8'));
  const location = { lat: 41.01, lon: 28.97, elevation: 40 };
  const startKey = '2026-11-28';
  // Sitenin gösterdiği liste (60 gün; tutulma/karşı konum için ufuk daha uzun).
  const site = upcomingEvents({ location, timeZone: TZ, startKey, meteorShowers }).filter((e) => e.time < new Date('2027-01-25'));
  assert.ok(site.length > 5);
  for (const e of site) {
    // Betiğin hatırlatıcıyı göndermesi gereken gün: olaydan 16 saat önceki yerel tarih, saat 16:30.
    const day = dateKey(new Date(e.time.getTime() - 16 * 3600e3), TZ);
    const runAt = zonedTimeToUtc({ ...parseDateKey(day), hour: 16, minute: 30 }, TZ);
    const key = currentNightKey(runAt, TZ);
    const script = upcomingEvents({ location, timeZone: TZ, startKey: key, days: 2, horizonDays: 2, meteorShowers });
    const match = script.find((x) => x.id === e.id);
    assert.ok(match, `${e.id} (${day}) betikte bulunamadı`);
    assert.ok(remindToday(match, runAt, TZ), `${e.id} o gün gönderilmiyor`);
  }
});
