/**
 * gökyüzündeki konumu insanın anlayacağı tarife çevirir.
 *
 * azimut: kuzeyden saat yönünde ölçülen açı (0° kuzey, 90° doğu, 180° güney, 270° batı).
 * irtifa (yükseklik): ufuktan yukarı açı (0° ufuk, 90° tam tepe / zenit).
 *
 * pratik ipucu: kolunu tam uzatıp yumruğunu yaptığında, yumruğun gökyüzünde yaklaşık
 * 10° kaplar. "35° yukarı" yerine "≈3,5 yumruk" demek sahada çok daha kullanışlı.
 */

import { formatNumber } from './format.js';
import { t } from './i18n.js';

/** açıyı 0–360 aralığına getirir. */
export function normalizeAzimuth(az) {
  return ((az % 360) + 360) % 360;
}

/**
 * azimutu en yakın 8 ana yöne yuvarlar (her yön 45°'lik bir dilim).
 * @param {number} azimuth derece
 * @returns {{short:string, name:string, toward:string}} toward: "Güneydoğuya", "south-east"…
 */
export function compassPoint(azimuth) {
  const index = Math.round(normalizeAzimuth(azimuth) / 45) % 8;
  return t('compass')[index];
}

/** "güneydoğu (135°)" */
export function describeDirection(azimuth) {
  const p = compassPoint(azimuth);
  return `${p.name} (${Math.round(normalizeAzimuth(azimuth))}°)`;
}

/** kol boyu yumruk sayısı (1 yumruk ≈ 10°), yarım yumruk hassasiyetinde. */
export function fistsFromAltitude(altitude) {
  return Math.round(Math.max(0, altitude) / 5) / 2;
}

/** irtifayı sözle anlatır. */
export function altitudeWords(altitude) {
  if (altitude < 0) return t('alt.below');
  if (altitude < 10) return t('alt.veryLow');
  if (altitude < 30) return t('alt.low');
  if (altitude < 60) return t('alt.mid');
  if (altitude < 80) return t('alt.high');
  return t('alt.zenith');
}

/**
 * tam yön tarifi:
 * "güneydoğuya (135°) dön, ufkun 35° üstüne bak (≈3,5 yumruk)."
 */
export function pointingInstruction(azimuth, altitude) {
  const p = compassPoint(azimuth);
  const az = Math.round(normalizeAzimuth(azimuth));
  const alt = Math.round(altitude);
  if (alt >= 80) return t('point.overhead', { alt, toward: p.toward });
  return t('point.instruction', { toward: p.toward, az, alt, fists: formatNumber(fistsFromAltitude(altitude), 1) });
}

/** kartlarda kısa gösterim: "GD · 35°" */
export function shortPosition(azimuth, altitude) {
  return `${compassPoint(azimuth).short} · ${Math.round(altitude)}°`;
}
