/**
 * aurora.js — Kutup ışığı (aurora): NOAA Kp tahmini + konuma göre "görülebilir mi?" hesabı.
 *
 * Kp nedir? Dünya'nın manyetik alanındaki çalkantının 0–9 arası ölçüsü (3 saatlik
 * dilimler). Güneş'ten gelen bir patlama (CME) çarpınca Kp yükselir ve kutup ışığı
 * halkası (aurora ovali) kutuptan ekvatora doğru genişler.
 *
 * Neden coğrafi değil JEOMANYETİK enlem? Oval, manyetik kutbun etrafında durur; manyetik
 * kuzey kutbu Kanada tarafına kaymış olduğu için aynı enlemdeki Kanada, Avrupa'dan çok daha
 * şanslıdır. İstanbul coğrafi 41° ama jeomanyetik ~38,6°.
 *
 * Model: Kp → "bu enleme kadar görülür" çizgileri (jeomanyetik enlem, ufukta).
 * NOAA'nın Kp–enlem ilişkisi ve gerçek gözlemlerle ayarlanmış bir tablo:
 *   - Oslo (~60°) Kp 3, Berlin (~52°) Kp 6 civarında çıplak gözle kuzey ufkunda görür.
 *   - Kp 8+ (Ekim 2024): Türkiye'nin kuzeyinde telefon fotoğraflarında kızıl aurora.
 *   - Kp 9 (Mayıs 2024): Trakya'da karanlık yerlerden soluk çıplak göz gözlemleri.
 * Kp 9'a doğru çizgi hızla güneye iner, çünkü büyük fırtınalar ölçeğin sonuna yığılır.
 *
 * Kp ölçeği 9'da biter; bu yüzden "Kp 9" hem orta hem tarihî fırtınaları kapsar ve
 * düşük enlemlerde sonuç hiçbir zaman kesin değildir — bildirim bunu açıkça söyler.
 */

import { formatNumber, formatTime } from './format.js';
import { t } from './i18n.js';

/** Jeomanyetik kuzey kutbu (IGRF-14 dipolü, 2025). Yılda ~0,05° kayar; on yıl yeterli. */
export const MAG_POLE = { lat: 80.8, lon: -72.6 };

/** "10 km yakınımda": o kadar kuzeye gidersen eşik ne olur? */
export const NEAR_KM = 10;

/**
 * Kp 0…9 için ufukta görülebilirlik sınırı (jeomanyetik enlem, °).
 * eye: çıplak gözle soluk parıltı / perdeler; camera: yalnızca telefon gece modu ya da uzun pozlama.
 */
export const VIEW_LINES = {
  eye: [64.5, 63, 61.5, 59.5, 57.5, 55, 52.5, 50, 46.5, 39.5],
  camera: [62, 60.5, 58.5, 56.5, 54, 51.5, 49, 46, 42.5, 36.5],
};

export const KP_MAX = 9;

const DEG = Math.PI / 180;
const KM_PER_DEG = 111.2;
const KP_URL = 'https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json';

/** Coğrafi konumun jeomanyetik enlemi (eğik dipol modeli). Güney yarımkürede negatif. */
export function geomagneticLatitude(lat, lon) {
  const s = Math.sin(lat * DEG) * Math.sin(MAG_POLE.lat * DEG)
    + Math.cos(lat * DEG) * Math.cos(MAG_POLE.lat * DEG) * Math.cos((lon - MAG_POLE.lon) * DEG);
  return Math.asin(Math.max(-1, Math.min(1, s))) / DEG;
}

/** Çizgiyi tersine çevir: bu enlem için gereken Kp. 9'un ötesi son eğimle uzatılır (>9 = "Kp 9 bile yetmeyebilir"). */
function kpForLatitude(gm, level) {
  const line = VIEW_LINES[level];
  if (gm >= line[0]) return 0;
  for (let i = 0; i < KP_MAX; i++) {
    if (gm >= line[i + 1]) return i + (line[i] - gm) / (line[i] - line[i + 1]);
  }
  return KP_MAX + (line[KP_MAX] - gm) / (line[KP_MAX - 1] - line[KP_MAX]);
}

/**
 * Bu konumdan aurora görmek için gereken en düşük Kp.
 * @param {number} lat
 * @param {number} lon
 * @param {number} [nearKm] bu kadar kutba doğru gidilebilir (varsayılan 10 km)
 * @returns {{gmLat:number, eye:number, camera:number}} Kp eşikleri; 9'dan büyükse
 *   Kp ölçeğinde bile garanti değil demektir.
 */
export function requiredKp(lat, lon, nearKm = NEAR_KM) {
  const gmLat = geomagneticLatitude(lat, lon);
  const effective = Math.abs(gmLat) + nearKm / KM_PER_DEG;
  return { gmLat, eye: kpForLatitude(effective, 'eye'), camera: kpForLatitude(effective, 'camera') };
}

/** Kp değerinde bu konumda ne görülür: 'eye' | 'camera' | null */
export function visibilityLevel(kp, required) {
  if (kp == null) return null;
  if (kp >= required.eye - 1e-9) return 'eye';
  if (kp >= required.camera - 1e-9) return 'camera';
  return null;
}

/** NOAA'nın "time_tag" alanı UTC'dir ama "Z" taşımaz. */
function parseUtc(tag) {
  const iso = String(tag).trim().replace(' ', 'T');
  return new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
}

/**
 * NOAA yanıtını 3 saatlik dilimlere çevirir. Hem yeni (nesne dizisi) hem eski
 * (ilk satırı başlık olan dizi dizisi) biçimi okur.
 * @returns {Array<{start:Date, end:Date, kp:number, kind:'observed'|'estimated'|'predicted'}>}
 */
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

/** NOAA SWPC 3 günlük Kp tahmini (ücretsiz, anahtarsız, CORS açık). */
export async function fetchKpForecast({ fetchImpl = fetch } = {}) {
  const res = await fetchImpl(KP_URL);
  if (!res.ok) throw new Error(`NOAA Kp HTTP ${res.status}`);
  const series = parseKpForecast(await res.json());
  if (!series.length) throw new Error('NOAA Kp: empty response');
  return series;
}

/**
 * Bir gece için kutup ışığı değerlendirmesi.
 * @param {object} p
 * @param {Array<object>} p.series parseKpForecast() çıktısı
 * @param {{sunset:Date, sunrise:Date, darkStart:Date, darkEnd:Date}} p.window nightWindow()
 * @param {number} p.lat
 * @param {number} p.lon
 * @param {Date} [p.now] bundan önce biten dilimler yok sayılır (akşam boyunca tekrar kontrol için)
 * @returns {null | {maxKp:number, peak:object, level:'eye'|'camera'|null, required:object,
 *                   direction:string, covered:boolean}}
 *   null: Kp verisi bu geceyi kapsamıyor.
 */
export function auroraForNight({ series, window, lat, lon, now = null }) {
  if (!series || !series.length) return null;
  // Aurora gökyüzü yeterince karardığında görünür: nautik alacakaranlık yeterli.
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
    direction: required.gmLat >= 0 ? 'north' : 'south', // aurora o yöndeki ufukta görünür
    // Gecenin sonuna kadar veri var mı? (3 günlük tahminin ucundaki geceler yarım kalır)
    covered: series[series.length - 1].end >= to,
  };
}

/** Kullanıcının seçtiği bildirim seviyesi bu gece karşılanıyor mu? */
export function auroraAlertWorthy(aurora, preference = 'eye') {
  if (!aurora || !aurora.level || preference === 'off') return false;
  return preference === 'camera' || aurora.level === 'eye';
}

/** [from, to) aralığına değen dilimlerin en yüksek Kp'si; veri yoksa null. */
export function maxKpBetween(series, from, to) {
  const bins = (series || []).filter((b) => b.end > from && b.start < to);
  return bins.length ? Math.max(...bins.map((b) => b.kp)) : null;
}

/** Kp'yi seçili dilin ondalığıyla yazar: 6.67 → "6,7" / "6.7". */
export function formatKp(kp) {
  return formatNumber(kp, 1);
}

/** Gereken Kp'yi okunur yaz: 9'u aşıyorsa "Kp 9'da bile zor". */
export function formatRequired(kp) {
  if (kp > KP_MAX) return t('aurora.needImpossible');
  if (kp <= 0) return t('aurora.needAny');
  return t('aurora.need', { kp: formatKp(Math.ceil(kp * 3) / 3) });
}

/** NOAA fırtına sınıfı: 'G1'…'G5' ya da null (Kp < 5). */
export function stormScale(kp) {
  if (kp < 5) return null;
  return `G${Math.min(5, Math.floor(kp) - 4)}`;
}

/**
 * Kutup ışığı paragrafı. Saat aralığı Kp zirvesinin karanlığa denk gelen kısmı; bulut oranı
 * o saatlerin ortalaması. Site kartı ve e-posta aynı metinleri kullanır.
 * @returns {{level:string, lines:string[]}}
 */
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
