#!/usr/bin/env node
// the daily emails. for every subscriber it takes the forecast, does the same calculation as the
// site and sends a mail if tonight is above their limit, if there is an event and the weather is
// fair, if they asked for a reminder, or if the aurora could be visible. with --aurora-only it runs
// a few more times in the evening and only sends new aurora alerts. AURORA_STATE remembers what went
// out. needs SUBSCRIBE_API_URL, SUBSCRIBE_API_KEY, SMTP_USER and SMTP_PASS, see docs/setup.md.
// SUBSCRIBERS_JSON replaces the server for a local try. --dry-run prints the mails, --force ignores
// the limit

import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { fetchWeather } from '../core/weather.js';
import { evaluateNight } from '../core/night.js';
import { buildTargets, evaluateTargets, topPicks } from '../core/objects.js';
import { upcomingEvents } from '../core/events.js';
import { resolveEquipment } from '../core/equipment.js';
import { currentNightKey, dateKey, addDaysToKey } from '../core/format.js';
import { setLang, normalizeLang, localizeData } from '../core/i18n.js';
import { fetchKpForecast, auroraForNight, auroraAlertWorthy, maxKpBetween, requiredKp, formatKp } from '../core/aurora.js';
import { buildMessage, siteLink, unsubscribeLink } from './template.js';
import { createMailer } from './senders.js';

const args = new Set(process.argv.slice(2));
const DRY_RUN = args.has('--dry-run') || process.env.DRY_RUN === 'true';
const FORCE = args.has('--force') || process.env.FORCE === 'true';
const AURORA_ONLY = args.has('--aurora-only') || process.env.AURORA_ONLY === 'true';
const STATE_FILE = process.env.AURORA_STATE || '.aurora-state.json';

// an event is worth a mail from here on
const EVENT_MIN_SCORE = 50;
const DEFAULT_THRESHOLD = 75;

const readJson = async (path) => JSON.parse(await readFile(new URL(`../${path}`, import.meta.url), 'utf8'));

function defaultSiteUrl() {
  const repo = process.env.GITHUB_REPOSITORY; // "kullanici/repo"
  if (!repo) return 'http://localhost:8000/';
  const [owner, name] = repo.split('/');
  return `https://${owner.toLowerCase()}.github.io/${name}/`;
}

// for the logs
const maskEmail = (email) => String(email).replace(/^(.{0,2})[^@]*/, '$1***');

// wrong entries are skipped and logged
export function parseSubscribers(raw) {
  if (!raw || !raw.trim()) throw new Error('Abone listesi boş.');
  let list;
  try {
    list = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Abone listesi geçerli JSON değil: ${err.message}`);
  }
  if (!Array.isArray(list)) list = [list];
  return list.filter((s, i) => {
    const label = s.name || `#${i + 1}`;
    const ok = Number.isFinite(s.lat) && Number.isFinite(s.lon) && typeof s.email === 'string' && s.email.includes('@');
    if (!ok) console.warn(`! ${label}: lat, lon ve email gerekli, atlandı.`);
    return ok;
  });
}

// from 6 hours before sunset to sunrise
function isTonight(event, window) {
  return event.time >= new Date(window.sunset.getTime() - 6 * 3600e3) && event.time <= window.sunrise;
}

// events from 16:00 today to 16:00 tomorrow go into today's mail. so a solar eclipse is announced a
// day early, and a late start does not lose anything
export function remindToday(event, now, timeZone) {
  return dateKey(new Date(event.time.getTime() - 16 * 3600e3), timeZone) === dateKey(now, timeZone);
}

// no addresses in the state file
const subscriberId = (sub) => createHash('sha256').update(String(sub.token || sub.email)).digest('hex').slice(0, 12);

// empty if the file is missing or broken
async function loadAuroraState() {
  try {
    return JSON.parse(await readFile(STATE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

async function saveAuroraState(state) {
  const oldest = addDaysToKey(dateKey(new Date(), 'UTC'), -3);
  const kept = Object.fromEntries(Object.entries(state).filter(([k]) => k.split('|')[1] >= oldest));
  await writeFile(STATE_FILE, JSON.stringify(kept, null, 1));
}

// saves the forecast if kp stays too low for the next 14 hours
export function auroraPossibleSoon(sub, series, now = new Date()) {
  const pref = sub.aurora ?? 'eye';
  if (pref === 'off') return false;
  const max = maxKpBetween(series, now, new Date(now.getTime() + 14 * 3600e3));
  if (max == null) return false;
  const need = requiredKp(sub.lat, sub.lon);
  return max >= (pref === 'camera' ? need.camera : need.eye) - 1e-9;
}

async function evaluateSubscriber(sub, { targets, meteorShowers }, kpSeries) {
  const weather = await fetchWeather(sub.lat, sub.lon);
  const tz = weather.timezone;
  const now = new Date();
  const key = currentNightKey(now, tz);
  const location = { lat: sub.lat, lon: sub.lon, elevation: weather.elevation || 0 };
  const night = evaluateNight({
    key, location, timeZone: tz, weather, bortle: sub.bortle ?? 6, untilHour: sub.until ?? null, todayKey: key,
  });
  const equipment = resolveEquipment(sub.equipment || 'omegon130');
  // people read this in the evening, so positions are for sunset
  const results = evaluateTargets({ night, targets, equipment, now: night.window.sunset });
  const all = upcomingEvents({ location, timeZone: tz, startKey: key, days: 2, horizonDays: 2, meteorShowers });
  const events = all.filter((e) => isTonight(e, night.window) && e.importance >= 2 && e.visible !== false);
  const remindIds = new Set(Array.isArray(sub.remind) ? sub.remind : []);
  const reminders = all.filter((e) => remindIds.has(e.id) && remindToday(e, now, tz));
  // in the evening runs only what is still to come
  const aurora = kpSeries
    ? auroraForNight({ series: kpSeries, window: night.window, lat: sub.lat, lon: sub.lon, now: AURORA_ONLY ? now : null })
    : null;
  return { night, picks: topPicks(results, 5), events, reminders, key, aurora };
}

async function fetchSubscribers() {
  if (process.env.SUBSCRIBERS_JSON) return process.env.SUBSCRIBERS_JSON;
  const url = process.env.SUBSCRIBE_API_URL;
  const key = process.env.SUBSCRIBE_API_KEY;
  if (!url || !key) throw new Error('SUBSCRIBE_API_URL / SUBSCRIBE_API_KEY tanımlı değil. README\'deki kuruluma bak.');
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'list', key }) });
  const body = await res.text();
  let data;
  try {
    data = JSON.parse(body);
  } catch {
    throw new Error(`Abonelik sunucusu beklenmeyen bir yanıt verdi (HTTP ${res.status}).`);
  }
  if (!data.ok) throw new Error(`Abonelik sunucusu: ${data.error}`);
  return JSON.stringify(data.subscribers);
}

async function main() {
  const raw = await fetchSubscribers();
  const subscribers = raw.trim() === '[]' ? [] : parseSubscribers(raw);
  if (!subscribers.length) {
    console.log('Abone yok.');
    return;
  }
  const [catalog, planets, constellations, meteorShowers] = await Promise.all([
    readJson('data/catalog.json'), readJson('data/planets.json'), readJson('data/constellations.json'), readJson('data/meteor-showers.json'),
  ]);
  const base = { catalog, planets, constellations, meteorShowers };

  const byLang = new Map();
  const dataFor = async (lang) => {
    if (!byLang.has(lang)) {
      const data = lang === 'tr' ? base : localizeData(base, await readJson(`data/i18n/${lang}.json`));
      byLang.set(lang, { targets: buildTargets(data), meteorShowers: data.meteorShowers });
    }
    return byLang.get(lang);
  };

  let kpSeries = null;
  try {
    kpSeries = await fetchKpForecast();
  } catch (err) {
    console.warn(`! Kp tahmini alınamadı, kutup ışığı kontrolü atlanıyor: ${err.message}`);
    if (AURORA_ONLY) return;
  }
  const auroraState = await loadAuroraState();
  let stateChanged = false;

  const siteUrl = process.env.SITE_URL || defaultSiteUrl();
  // google shows the app password with spaces, but they are not part of it
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
  if (!DRY_RUN && !(smtpUser && smtpPass)) throw new Error('SMTP_USER / SMTP_PASS tanımlı değil; e-posta gönderilemez.');
  const mailer = DRY_RUN ? null : createMailer({ user: smtpUser, pass: smtpPass });

  console.log(`${subscribers.length} abone · ${AURORA_ONLY ? 'yalnızca kutup ışığı · ' : ''}${DRY_RUN ? 'DENEME (gönderim yok)' : 'gerçek gönderim'}${FORCE ? ' · eşik yok sayılıyor' : ''}`);
  let failures = 0;

  for (const sub of subscribers) {
    const label = sub.name || sub.place || `${sub.lat},${sub.lon}`;
    try {
      // old rows have no language, they were all turkish
      if (AURORA_ONLY && !FORCE && !auroraPossibleSoon(sub, kpSeries)) {
        console.log(`\n— ${label}: Kp düşük, kontrol gerekmiyor.`);
        continue;
      }
      const lang = setLang(normalizeLang(sub.lang, 'tr'));
      const { night, picks, events, reminders, key, aurora } = await evaluateSubscriber(sub, await dataFor(lang), kpSeries);
      const score = night.overall ? night.overall.score : 0;
      const threshold = sub.threshold ?? DEFAULT_THRESHOLD;
      const great = score >= threshold;
      const eventWorthy = events.length > 0 && score >= EVENT_MIN_SCORE;

      // only once per night and level
      const stateKey = `${subscriberId(sub)}|${key}`;
      const sent = auroraState[stateKey];
      const auroraHit = auroraAlertWorthy(aurora, sub.aurora ?? 'eye');
      const auroraNew = auroraHit && sent !== 'eye' && sent !== aurora.level;

      console.log(`\n— ${label}: skor ${score} (eşik ${threshold}), ${night.headline}`
        + `${events.length ? ` · olaylar: ${events.map((e) => e.title).join(', ')}` : ''}`
        + `${reminders.length ? ` · hatırlatıcılar: ${reminders.map((e) => e.title).join(', ')}` : ''}`
        + `${aurora ? ` · Kp en yüksek ${formatKp(aurora.maxKp)}${aurora.level ? ` (${aurora.level})` : ''}` : ''}`);

      const send = AURORA_ONLY
        ? auroraNew || (FORCE && Boolean(aurora))
        : FORCE || great || eventWorthy || reminders.length > 0 || auroraHit;
      if (!send) {
        console.log(auroraHit ? '  Kutup ışığı uyarısı bu gece zaten gönderildi.' : '  Bugün e-posta yok.');
        continue;
      }

      const link = siteLink(siteUrl, sub, key);
      const msg = buildMessage({
        sub, night, great, link, unsubscribe: unsubscribeLink(siteUrl, sub),
        picks: AURORA_ONLY ? [] : picks,
        events: AURORA_ONLY ? [] : events,
        reminders: AURORA_ONLY ? [] : reminders,
        aurora: auroraHit || (AURORA_ONLY && FORCE) ? aurora : null,
      });
      if (DRY_RUN) {
        console.log(`  [alıcı: ${maskEmail(sub.email)}] ${msg.subject}\n  ${msg.text.split('\n').join('\n  ')}`);
        continue;
      }
      await mailer.send({ to: sub.email, subject: msg.subject, text: msg.text, html: msg.html });
      console.log(`  Gönderildi: ${maskEmail(sub.email)}`);
      if (auroraHit) {
        auroraState[stateKey] = sent === 'eye' ? 'eye' : aurora.level;
        stateChanged = true;
      }
    } catch (err) {
      failures++;
      console.error(`  ✕ ${label}: ${err.message}`);
    }
  }

  if (mailer) mailer.close();
  if (stateChanged) await saveAuroraState(auroraState);
  // a failed job makes GitHub send a mail
  if (failures) process.exitCode = 1;
}

// not when a test imports this file
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  });
}
