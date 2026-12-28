// dates are UTC inside the program and are only turned into the time of the place when shown. the
// emails are written on a server in UTC, so this matters. a night key is the date of the evening,
// 02:00 on 21 october still belongs to "2026-10-20"

import { getLang, getLocale, t } from './i18n.js';

// Intl objects are slow to create
const formatterCache = new Map();

function getFormatter(locale, timeZone, options) {
  const key = `${locale}|${timeZone}|${JSON.stringify(options)}`;
  let formatter = formatterCache.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, { timeZone, ...options });
    formatterCache.set(key, formatter);
  }
  return formatter;
}

export function localParts(date, timeZone) {
  const parts = getFormatter('en-US', timeZone, {
    hourCycle: 'h23',
    year: 'numeric', month: 'numeric', day: 'numeric',
    hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(date);
  const out = {};
  for (const p of parts) {
    if (p.type !== 'literal') out[p.type] = Number(p.value);
  }
  return {
    year: out.year, month: out.month, day: out.day,
    hour: out.hour, minute: out.minute, second: out.second,
  };
}

// minutes ahead of UTC at that date, so daylight saving time is included
export function tzOffsetMinutes(timeZone, date) {
  const p = localParts(date, timeZone);
  const asIfUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return Math.round((asIfUtc - date.getTime()) / 60000);
}

// local time to UTC. corrected twice, because the offset can change on that day
export function zonedTimeToUtc({ year, month, day, hour = 0, minute = 0 }, timeZone) {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const offset1 = tzOffsetMinutes(timeZone, new Date(guess));
  let utc = guess - offset1 * 60000;
  const offset2 = tzOffsetMinutes(timeZone, new Date(utc));
  if (offset2 !== offset1) utc = guess - offset2 * 60000;
  return new Date(utc);
}

const pad2 = (n) => String(n).padStart(2, '0');

export function dateKey(date, timeZone) {
  const p = localParts(date, timeZone);
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
}

export function parseDateKey(key) {
  const [year, month, day] = key.split('-').map(Number);
  return { year, month, day };
}

export function addDaysToKey(key, days) {
  const { year, month, day } = parseDateKey(key);
  const d = new Date(Date.UTC(year, month - 1, day + days));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

export function daysBetweenKeys(a, b) {
  const pa = parseDateKey(a);
  const pb = parseDateKey(b);
  return Math.round((Date.UTC(pb.year, pb.month - 1, pb.day) - Date.UTC(pa.year, pa.month - 1, pa.day)) / 86400000);
}

// before noon it is still last night
export function currentNightKey(now, timeZone) {
  const p = localParts(now, timeZone);
  const today = `${p.year}-${pad2(p.month)}-${pad2(p.day)}`;
  return p.hour < 12 ? addDaysToKey(today, -1) : today;
}

// searches start at noon before the night
export function nightNoon(key, timeZone) {
  return zonedTimeToUtc({ ...parseDateKey(key), hour: 12 }, timeZone);
}

export function formatTime(date, timeZone) {
  if (!date) return '—';
  return getFormatter(getLocale(), timeZone, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
}

// turkish endings follow the last word of the number: 22:30'da, 21:40'ta, 23:00'te
const UNIT_LOCATIVE = ['da', 'de', 'de', 'te', 'te', 'te', 'da', 'de', 'de', 'da'];
const TENS_LOCATIVE = { 1: 'da', 2: 'de', 3: 'da', 4: 'ta', 5: 'de' };

function locativeSuffix(n) {
  if (n % 10 !== 0) return UNIT_LOCATIVE[n % 10];
  if (n === 0) return 'da';
  return TENS_LOCATIVE[n / 10];
}

// "at 22:30,", in turkish the ending depends on the number
export function formatTimeAt(date, timeZone) {
  const text = formatTime(date, timeZone);
  if (getLang() !== 'tr') return t('time.at', { time: text });
  const [h, m] = text.split(':').map(Number);
  return `${text}'${locativeSuffix(m === 0 ? h : m)}`;
}

export function formatDate(date, timeZone) {
  return getFormatter(getLocale(), timeZone, { day: 'numeric', month: 'long', weekday: 'long' }).format(date);
}

export function formatDateLong(date, timeZone) {
  return getFormatter(getLocale(), timeZone, { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

export function formatDayMonth(date, timeZone) {
  return getFormatter(getLocale(), timeZone, { day: 'numeric', month: 'short' }).format(date);
}

export function dayMonthParts(date, timeZone) {
  const parts = getFormatter(getLocale(), timeZone, { day: 'numeric', month: 'short' }).formatToParts(date);
  const get = (type) => (parts.find((p) => p.type === type) || {}).value || '';
  return { day: get('day'), month: get('month').replace(/\.$/, '') };
}

export function formatWeekdayShort(date, timeZone) {
  return getFormatter(getLocale(), timeZone, { weekday: 'short' }).format(date);
}

export function formatNightKey(key, timeZone) {
  return formatDate(nightNoon(key, timeZone), timeZone);
}

export function formatDuration(minutes) {
  if (minutes == null || !Number.isFinite(minutes)) return '—';
  const m = Math.max(0, Math.round(minutes));
  return t('duration', { h: Math.floor(m / 60), m: m % 60 });
}

export function formatNumber(value, maximumFractionDigits = 1) {
  if (value == null || !Number.isFinite(value)) return '—';
  return new Intl.NumberFormat(getLocale(), { maximumFractionDigits }).format(value);
}

// 42%, in turkish %42
export function formatPercent(fraction) {
  if (fraction == null || !Number.isFinite(fraction)) return '—';
  return t('percent', { n: Math.round(fraction * 100) });
}

export function formatLightYears(ly) {
  if (!ly) return null;
  if (ly >= 1e9) return t('ly.billion', { n: formatNumber(ly / 1e9, 1) });
  if (ly >= 1e6) return t('ly.million', { n: formatNumber(ly / 1e6, 1) });
  return t('ly', { n: formatNumber(ly, 0) });
}
