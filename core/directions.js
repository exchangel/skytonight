// turns azimuth and altitude into words. a fist at arm's length covers about 10°, "3.5 fists up" is
// easier outside than "35°"

import { formatNumber } from './format.js';
import { t } from './i18n.js';

export function normalizeAzimuth(az) {
  return ((az % 360) + 360) % 360;
}

// nearest of the 8 compass directions
export function compassPoint(azimuth) {
  const index = Math.round(normalizeAzimuth(azimuth) / 45) % 8;
  return t('compass')[index];
}

export function describeDirection(azimuth) {
  const p = compassPoint(azimuth);
  return `${p.name} (${Math.round(normalizeAzimuth(azimuth))}°)`;
}

// rounded to half a fist
export function fistsFromAltitude(altitude) {
  return Math.round(Math.max(0, altitude) / 5) / 2;
}

export function altitudeWords(altitude) {
  if (altitude < 0) return t('alt.below');
  if (altitude < 10) return t('alt.veryLow');
  if (altitude < 30) return t('alt.low');
  if (altitude < 60) return t('alt.mid');
  if (altitude < 80) return t('alt.high');
  return t('alt.zenith');
}

// "turn to the south-east (135°), look 35° up (about 3.5 fists)"
export function pointingInstruction(azimuth, altitude) {
  const p = compassPoint(azimuth);
  const az = Math.round(normalizeAzimuth(azimuth));
  const alt = Math.round(altitude);
  if (alt >= 80) return t('point.overhead', { alt, toward: p.toward });
  return t('point.instruction', { toward: p.toward, az, alt, fists: formatNumber(fistsFromAltitude(altitude), 1) });
}

// "SE · 35°" on the cards
export function shortPosition(azimuth, altitude) {
  return `${compassPoint(azimuth).short} · ${Math.round(altitude)}°`;
}
