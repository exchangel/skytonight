// can the aurora be seen from here? needs the kp forecast of NOAA and the distance to the magnetic
// pole. the pole leans towards canada, so istanbul (41° north) is only at 38.6° magnetic. VIEW_LINES
// says how far south each kp can be seen, adjusted to real sightings: oslo sees kp 3, berlin kp 6,
// and in may 2024 a kp 9 was faintly visible from thrace. kp ends at 9, so far south it is never
// certain

import { formatNumber, formatTime } from './format.js';
import { t } from './i18n.js';

// magnetic north pole in 2025, moves about 0.05° a year
export const MAG_POLE = { lat: 80.8, lon: -72.6 };

// how much does driving 10 km north help?
export const NEAR_KM = 10;

// magnetic latitude where each kp from 0 to 9 can still be seen low in the north. eye is without
// help, camera needs a long exposure
export const VIEW_LINES = {
  eye: [64.5, 63, 61.5, 59.5, 57.5, 55, 52.5, 50, 46.5, 39.5],
  camera: [62, 60.5, 58.5, 56.5, 54, 51.5, 49, 46, 42.5, 36.5],
};

export const KP_MAX = 9;

const DEG = Math.PI / 180;
const KM_PER_DEG = 111.2;
const KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';

// negative in the south
export function geomagneticLatitude(lat, lon) {
  const s = Math.sin(lat * DEG) * Math.sin(MAG_POLE.lat * DEG)
    + Math.cos(lat * DEG) * Math.cos(MAG_POLE.lat * DEG) * Math.cos((lon - MAG_POLE.lon) * DEG);
  return Math.asin(Math.max(-1, Math.min(1, s))) / DEG;
}

// the other way round: which kp does this latitude need. above 9 means not even kp 9 may be enough
function kpForLatitude(gm, level) {
  const line = VIEW_LINES[level];
  if (gm >= line[0]) return 0;
  for (let i = 0; i < KP_MAX; i++) {
    if (gm >= line[i + 1]) return i + (line[i] - gm) / (line[i] - line[i + 1]);
  }
  return KP_MAX + (line[KP_MAX] - gm) / (line[KP_MAX - 1] - line[KP_MAX]);
}

// lowest kp for this place, for the eye and for the camera
export function requiredKp(lat, lon, nearKm = NEAR_KM) {
  const gmLat = geomagneticLatitude(lat, lon);
  const effective = Math.abs(gmLat) + nearKm / KM_PER_DEG;
  return { gmLat, eye: kpForLatitude(effective, 'eye'), camera: kpForLatitude(effective, 'camera') };
}

export function visibilityLevel(kp, required) {
  if (kp == null) return null;
  if (kp >= required.eye - 1e-9) return 'eye';
  if (kp >= required.camera - 1e-9) return 'camera';
  return null;
}

// NOAA times are UTC but do not say so
function parseUtc(tag) {
  const iso = String(tag).trim().replace(' ', 'T');
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

// NOAA has an old format (rows with a header) and a new one (objects), this reads both
export function parseKpForecast(json) {
  if (!Array.isArray(json)) return [];
  let rows = json;
  if (Array.isArray(json[0])) {
    const [head, ...rest] = json;
    rows = rest.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i]])));
  }
  return rows
    .map((r) => {
      const start = parseUtc(r.time_tag);
      return { start, end: new Date(start.getTime() + 3 * 3600e3), kp: Number(r.kp), kind: r.observed || 'predicted' };
    })
    .filter((r) => Number.isFinite(r.kp) && !Number.isNaN(r.start.getTime()))
    .sort((a, b) => a.start - b.start);
}

export async function fetchKpForecast({ fetchImpl = fetch } = {}) {
  const res = await fetchImpl(KP_URL);
  if (!res.ok) throw new Error(`NOAA Kp HTTP ${res.status}`);
  const series = parseKpForecast(await res.json());
  if (!series.length) throw new Error('NOAA Kp: empty response');
  return series;
}

// null when the forecast does not reach this night. slots that ended before `now` do not count
export function auroraForNight({ series, window, lat, lon, now = null }) {
  if (!series || !series.length) return null;
  // the sun has to be 12° down for an aurora
  const from = new Date(Math.max(window.darkStart.getTime(), now ? now.getTime() : 0));
  const to = window.darkEnd;
  if (from >= to) return null;
  const bins = series.filter((b) => b.end > from && b.start < to);
  if (!bins.length) return null;

  const peak = bins.reduce((best, b) => (b.kp > best.kp ? b : best), bins[0]);
  const required = requiredKp(lat, lon);
  return {
    maxKp: peak.kp,
    peak,
    level: visibilityLevel(peak.kp, required),
    required,
    direction: required.gmLat >= 0 ? 'north' : 'south', // where to look
    // the last nights of the 3 day forecast are only half covered
    covered: series[series.length - 1].end >= to,
  };
}

export function auroraAlertWorthy(aurora, preference = 'eye') {
  if (!aurora || !aurora.level || preference === 'off') return false;
  return preference === 'camera' || aurora.level === 'eye';
}

// highest kp between two times, null without data
export function maxKpBetween(series, from, to) {
  const bins = (series || []).filter((b) => b.end > from && b.start < to);
  return bins.length ? Math.max(...bins.map((b) => b.kp)) : null;
}

export function formatKp(kp) {
  return formatNumber(kp, 1);
}

export function formatRequired(kp) {
  if (kp > KP_MAX) return t('aurora.needImpossible');
  if (kp <= 0) return t('aurora.needAny');
  return t('aurora.need', { kp: formatKp(Math.ceil(kp * 3) / 3) });
}

// G1 to G5, null below kp 5
export function stormScale(kp) {
  if (kp < 5) return null;
  return `G${Math.min(5, Math.floor(kp) - 4)}`;
}

// the site and the email use the same sentences
export function auroraText(aurora, night) {
  const tz = night.timeZone;
  const w = night.window;
  const p = aurora.peak;
  const from = p.start > w.darkStart ? p.start : w.darkStart;
  const to = p.end < w.darkEnd ? p.end : w.darkEnd;
  const g = stormScale(aurora.maxKp);
  const dir = aurora.direction;

  const clouds = night.hours.filter((h) => h.weather && h.time >= from && h.time < to).map((h) => h.weather.cloud);
  const cloud = clouds.length ? Math.round(clouds.reduce((a, b) => a + b, 0) / clouds.length) : null;

  const level = aurora.level || 'none';
  const lines = [
    t('aurora.when', {
      kp: formatKp(aurora.maxKp), observed: p.kind !== 'predicted', scale: g ? t('aurora.scale', { g }) : '',
      from: formatTime(from, tz), to: formatTime(to, tz),
    }),
    t(`aurora.how.${level}`, { dir }),
    t('aurora.needLine', { eye: formatRequired(aurora.required.eye), camera: formatRequired(aurora.required.camera) }),
  ];
  if (aurora.level) lines.push(`${t('aurora.goDark', { dir, cloud })} ${t('aurora.changes')}`);
  return { level: t(`aurora.level.${level}`), lines };
}
