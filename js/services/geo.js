// finding places. positions are rounded to about 100 m, that is enough for the sky and better for
// privacy. names come from BigDataCloud, the search from open-meteo

import { t, getLang } from '../../core/i18n.js';

const round = (x, digits = 3) => Math.round(x * 10 ** digits) / 10 ** digits;

export function getCurrentPosition() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error(t('geo.unsupported')));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({
        lat: round(pos.coords.latitude),
        lon: round(pos.coords.longitude),
        elevation: pos.coords.altitude != null ? Math.round(pos.coords.altitude) : null,
      }),
      (err) => {
        const key = { 1: 'geo.denied', 2: 'geo.unavailable', 3: 'geo.timeout' }[err.code] || 'geo.failed';
        reject(new Error(t(key)));
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 10 * 60 * 1000 },
    );
  });
}

// shows the coordinates if there is no name
export async function reverseGeocode(lat, lon) {
  try {
    const url = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lon}&localityLanguage=${getLang()}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error();
    const j = await res.json();
    const name = j.locality || j.city || j.principalSubdivision;
    if (name) return j.city && j.city !== name ? `${name}, ${j.city}` : name;
  } catch {
    // no name, go on
  }
  return `${lat.toFixed(2)}, ${lon.toFixed(2)}`;
}

export async function searchPlaces(query) {
  const q = query.trim();
  if (q.length < 2) return [];
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=8&language=${getLang()}&format=json`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(t('geo.searchFailed'));
  const j = await res.json();
  return (j.results || []).map((r) => ({
    name: r.name,
    detail: [r.admin2, r.admin1, r.country].filter(Boolean).filter((v, i, a) => a.indexOf(v) === i && v !== r.name).join(', '),
    lat: round(r.latitude),
    lon: round(r.longitude),
    elevation: r.elevation ?? null,
    timezone: r.timezone,
    population: r.population || 0,
  }));
}

// a rough guess from the population, can be changed afterwards. big cities are 8 or 9, small towns 5
// or 6
export function guessBortle(population) {
  if (population > 1_000_000) return 8;
  if (population > 200_000) return 7;
  if (population > 30_000) return 6;
  if (population > 3_000) return 5;
  return 4;
}

export function lightPollutionMapUrl(lat, lon) {
  return `https://www.lightpollutionmap.info/#zoom=10.00&lat=${lat}&lon=${lon}`;
}
