/**
 * events.js — Yaklaşan gökyüzü olayları.
 *
 *  • Ay evreleri (yeni ay, ilk dördün, dolunay)
 *  • Meteor yağmurlarının zirve geceleri (+ o gece Ay ne kadar rahatsız edecek?)
 *  • Ay ve Güneş tutulmaları (senin konumundan görünüp görünmeyeceği dahil)
 *  • Gezegenlerin karşı konumu (yılın en parlak/en büyük hâli)
 *  • Merkür ve Venüs'ün en büyük uzanımı (Güneş'ten en uzak, görmesi en kolay an)
 *  • Kavuşumlar: Ay ile gezegenlerin ya da gezegenlerin birbirine yaklaşması
 *
 * Hiçbiri internetten çekilmez: hepsi astronomy-engine ile bu cihazda hesaplanır.
 * Yalnızca meteor yağmurlarının tarihleri ve radyantları data/meteor-showers.json'dan gelir
 * (IMO takviminden alınmış sabit değerler).
 */

import { Astronomy, bodyName, makeObserver, bodyPosition, moonInfo, skyFrame, fixedPosition, separationAltAz } from './astro.js';
import { compassPoint } from './directions.js';
import { addDaysToKey, formatTime, nightNoon, parseDateKey, zonedTimeToUtc, formatNumber } from './format.js';
import { t } from './i18n.js';

const DAY = 86400e3;

/**
 * @typedef {object} SkyEvent
 * @property {string} id kalıcı kimlik (e-posta hatırlatıcıları bununla eşleşir)
 * @property {string} type 'moon' | 'meteor' | 'eclipse' | 'opposition' | 'elongation' | 'conjunction'
 * @property {Date} time
 * @property {string} title
 * @property {string} text
 * @property {1|2|3} importance 3 = kaçırma!
 * @property {string} icon arayüzdeki simge: 'moon' | 'meteor' | 'eclipse-lunar' | 'eclipse-solar' | 'planet' | 'conjunction'
 * @property {number} [phaseAngle] Ay evresi olaylarında simgeyi çizmek için
 * @property {boolean|null} visible senin konumundan görülebilir mi (bilinmiyorsa null)
 */

/**
 * @param {object} p
 * @param {{lat:number, lon:number, elevation?:number}} p.location
 * @param {string} p.timeZone
 * @param {string} p.startKey bugünün gece anahtarı
 * @param {number} [p.days=60] ayrıntılı olaylar için ufuk (gün)
 * @param {number} [p.horizonDays=400] tutulma/karşı konum gibi büyük olaylar için ufuk
 * @param {Array<object>} p.meteorShowers data/meteor-showers.json
 * @returns {SkyEvent[]} tarihe göre sıralı
 */
export function upcomingEvents({ location, timeZone, startKey, days = 60, horizonDays = 400, meteorShowers = [] }) {
  const observer = makeObserver(location);
  const start = nightNoon(startKey, timeZone);
  const end = new Date(start.getTime() + days * DAY);
  const horizon = new Date(start.getTime() + Math.max(days, horizonDays) * DAY);
  const ctx = { observer, timeZone, start, end, horizon, startKey, days };

  const events = [
    ...moonPhaseEvents(ctx),
    ...meteorEvents(ctx, meteorShowers),
    ...eclipseEvents(ctx),
    ...oppositionEvents(ctx),
    ...elongationEvents(ctx),
    ...conjunctionEvents(ctx),
  ];
  return events.sort((a, b) => a.time - b.time);
}

function moonPhaseEvents({ start, end }) {
  const out = [];
  const angles = { 0: 0, 1: 90, 2: 180 };
  let mq = Astronomy.SearchMoonQuarter(start);
  while (mq.time.date < end) {
    if (mq.quarter in angles) {
      out.push({
        id: `moon-${mq.quarter}-${mq.time.date.toISOString().slice(0, 10)}`,
        type: 'moon',
        time: mq.time.date,
        importance: 1,
        visible: null,
        icon: 'moon',
        phaseAngle: angles[mq.quarter],
        title: t(`ev.moon.${mq.quarter}.title`),
        text: t(`ev.moon.${mq.quarter}.text`),
      });
    }
    mq = Astronomy.NextMoonQuarter(mq);
  }
  return out;
}

function meteorEvents({ observer, timeZone, start, end }, showers) {
  const out = [];
  const years = new Set([start.getUTCFullYear(), end.getUTCFullYear()]);
  for (const shower of showers) {
    for (const year of years) {
      const [month, day] = shower.peakNight.split('-').map(Number);
      // Zirve gecesi saat 22:00 (yerel) — olay listesinde bu ana yerleştirilir.
      const time = zonedTimeToUtc({ year, month, day, hour: 22 }, timeZone);
      if (time < start || time > end) continue;

      // Meteorlar en çok sabaha karşı görülür (radyant yükselir, Dünya'nın "ön yüzü").
      const nightKey = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const dawnish = zonedTimeToUtc({ ...parseDateKey(addDaysToKey(nightKey, 1)), hour: 4 }, timeZone);
      const radiant = fixedPosition(skyFrame(dawnish, observer), shower.ra, shower.dec);
      const moonPct = Math.round(moonInfo(dawnish).illumination * 100);
      const moonKey = moonPct < 30 ? 'ev.meteor.moonLow' : moonPct < 70 ? 'ev.meteor.moonMid' : 'ev.meteor.moonHigh';

      out.push({
        id: `meteor-${shower.id}-${year}`,
        type: 'meteor',
        time,
        icon: 'meteor',
        importance: shower.zhr >= 50 ? 3 : shower.zhr >= 15 ? 2 : 1,
        visible: radiant.alt > 10,
        title: t('ev.meteor.title', { name: shower.name }),
        text: [
          t('ev.meteor.rate', { zhr: shower.zhr }),
          t(moonKey, { pct: moonPct }),
          radiant.alt > 10
            ? t('ev.meteor.radiant', { dir: compassPoint(radiant.az).name })
            : t('ev.meteor.radiantLow'),
          t('ev.meteor.howto'),
        ].join(' '),
      });
    }
  }
  return out;
}

const LUNAR_KIND = { penumbral: 'ev.lunar.penumbral', partial: 'ev.lunar.partial', total: 'ev.lunar.total' };
const SOLAR_KIND = { partial: 'ev.solar.partial', annular: 'ev.solar.annular', total: 'ev.solar.total' };

function eclipseEvents({ observer, timeZone, start, horizon }) {
  const out = [];

  // Ay tutulmaları: ufuk içindekilerin hepsi. Ay ufkun üstündeyse herkes görür, filtre gerekmez.
  for (let lunar = Astronomy.SearchLunarEclipse(start); lunar.peak.date < horizon; lunar = Astronomy.NextLunarEclipse(lunar.peak)) {
    const alt = bodyPosition('Moon', lunar.peak.date, observer).alt;
    const visible = alt > 0;
    const parts = [t('ev.lunar.peak', { time: formatTime(lunar.peak.date, timeZone) }), t(visible ? 'ev.lunar.visible' : 'ev.lunar.notVisible')];
    if (lunar.kind === 'total') parts.push(t('ev.lunar.totality', { min: Math.round(lunar.sd_total * 2) }));
    if (lunar.kind === 'penumbral') parts.push(t('ev.lunar.penumbralNote'));
    parts.push(t('ev.lunar.safe'));
    out.push({
      id: `lunar-${lunar.peak.date.toISOString().slice(0, 10)}`,
      type: 'eclipse',
      time: lunar.peak.date,
      icon: 'eclipse-lunar',
      // Yarı gölge tutulmaları gözle zor fark edilir; "önemli" sayılmaz.
      importance: lunar.kind === 'total' ? 3 : lunar.kind === 'partial' ? 2 : 1,
      visible,
      title: t(LUNAR_KIND[lunar.kind]),
      text: parts.join(' '),
    });
  }

  // Güneş tutulması: yalnızca bu konumda Güneş'i örtecek olan (sıradaki) aranır.
  const solar = Astronomy.SearchLocalSolarEclipse(start, observer);
  if (solar.peak.time.date - start < 3 * 365 * DAY) {
    const visible = solar.peak.altitude > 0;
    const parts = [
      t('ev.solar.coverage', { pct: Math.round(solar.obscuration * 100) }),
      t('ev.solar.times', {
        begin: formatTime(solar.partial_begin.time.date, timeZone),
        peak: formatTime(solar.peak.time.date, timeZone),
        end: formatTime(solar.partial_end.time.date, timeZone),
      }),
    ];
    if (!visible) parts.push(t('ev.solar.belowHorizon'));
    parts.push(t('ev.solar.safety'));
    out.push({
      id: `solar-${solar.peak.time.date.toISOString().slice(0, 10)}`,
      type: 'eclipse',
      time: solar.peak.time.date,
      icon: 'eclipse-solar',
      importance: solar.obscuration > 0.3 ? 3 : 2,
      visible,
      title: t(SOLAR_KIND[solar.kind]),
      text: parts.join(' '),
    });
  }
  return out;
}

function oppositionEvents({ start, horizon }) {
  const out = [];
  const importance = { Mars: 3, Jupiter: 2, Saturn: 2, Uranus: 1, Neptune: 1 };
  for (const body of Object.keys(importance)) {
    // 30 gün geriden başla: yeni geçmiş bir karşı konum hâlâ "en iyi dönem" demektir.
    const time = Astronomy.SearchRelativeLongitude(body, 0, new Date(start.getTime() - 30 * DAY)).date;
    if (time > horizon) continue;
    const past = time < start;
    if (past && importance[body] < 2) continue; // Uranüs/Neptün için geçmiş karşı konum listeyi kalabalıklaştırmasın
    const name = bodyName(body);
    out.push({
      id: `opp-${body}-${time.toISOString().slice(0, 10)}`,
      type: 'opposition',
      time,
      icon: 'planet',
      importance: importance[body],
      visible: true,
      title: t(past ? 'ev.opp.pastTitle' : 'ev.opp.title', { name }),
      text: t(past ? 'ev.opp.pastText' : 'ev.opp.text', { name }),
    });
  }
  return out;
}

function elongationEvents({ start, end, horizon }) {
  const out = [];
  for (const body of ['Mercury', 'Venus']) {
    const limit = body === 'Venus' ? horizon : end;
    let e = Astronomy.SearchMaxElongation(body, start);
    while (e.time.date < limit) {
      const evening = e.visibility === 'evening';
      const params = { name: bodyName(body), deg: Math.round(e.elongation), evening };
      out.push({
        id: `elong-${body}-${e.time.date.toISOString().slice(0, 10)}`,
        type: 'elongation',
        time: e.time.date,
        icon: 'planet',
        importance: body === 'Venus' ? 2 : 1,
        visible: true,
        title: t('ev.elong.title', params),
        text: `${t('ev.elong.text', params)} ${t(body === 'Venus' ? 'ev.elong.venus' : 'ev.elong.mercury')}`,
      });
      if (body === 'Venus') break; // Venüs için yalnızca sıradaki yeterli
      e = Astronomy.SearchMaxElongation(body, new Date(e.time.date.getTime() + DAY));
    }
  }
  return out;
}

/**
 * Kavuşumlar: her akşam (gün batımı +1 sa) ve sabah (gün doğumu −1 sa) bakılır;
 * iki cisim de ufkun 5° üstündeyse ve yeterince yakınsa aday olur. Ardışık günlerdeki
 * adaylardan en yakın olanı olay olarak raporlanır.
 *
 * Açı, gözlemcinin yerinden görülen (topocentric) konumlardan ölçülür. Ay bize çok yakın
 * olduğu için Dünya merkezinden ölçülen açıyla arada 1°'ye varan fark olabilir (paralaks).
 */
function conjunctionEvents({ observer, timeZone, startKey, days }) {
  const MOON_PAIRS = ['Venus', 'Mars', 'Jupiter', 'Saturn'].map((p) => ['Moon', p, 5]);
  const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'];
  const PLANET_PAIRS = [];
  for (let i = 0; i < PLANETS.length; i++) {
    for (let j = i + 1; j < PLANETS.length; j++) PLANET_PAIRS.push([PLANETS[i], PLANETS[j], 3]);
  }
  const pairs = [...MOON_PAIRS, ...PLANET_PAIRS];
  const candidates = new Map();

  for (let d = 0; d < days; d++) {
    const key = addDaysToKey(startKey, d);
    const noon = nightNoon(key, timeZone);
    const sunset = Astronomy.SearchRiseSet('Sun', observer, -1, noon, 1);
    if (!sunset) continue;
    const sunrise = Astronomy.SearchRiseSet('Sun', observer, +1, sunset, 1);
    const moments = [{ time: new Date(sunset.date.getTime() + 3600e3), evening: true }];
    if (sunrise) moments.push({ time: new Date(sunrise.date.getTime() - 3600e3), evening: false });

    for (const { time, evening } of moments) {
      const pos = {};
      const at = (b) => (pos[b] ??= bodyPosition(b, time, observer));
      for (const [a, b, limit] of pairs) {
        if (at(a).alt < 5 || at(b).alt < 5) continue;
        const sep = separationAltAz(at(a), at(b));
        if (sep > limit) continue;
        const k = `${a}-${b}`;
        if (!candidates.has(k)) candidates.set(k, []);
        candidates.get(k).push({ a, b, time, sep, evening, az: midAzimuth(at(a).az, at(b).az) });
      }
    }
  }

  const out = [];
  for (const list of candidates.values()) {
    // Birbirine 3 günden yakın adayları grupla, her gruptan en yakın anı al.
    let group = [];
    const flush = () => {
      if (!group.length) return;
      const best = group.reduce((m, c) => (c.sep < m.sep ? c : m));
      out.push(conjunctionEvent(best, timeZone));
      group = [];
    };
    for (const c of list) {
      if (group.length && c.time - group[group.length - 1].time > 3 * DAY) flush();
      group.push(c);
    }
    flush();
  }
  return out;
}

/** İki azimutun ortası; 350° ile 10° gibi kuzeyden geçen çiftlerde 0° verir (180° değil). */
function midAzimuth(a, b) {
  const d = ((b - a + 540) % 360) - 180;
  return (a + d / 2 + 360) % 360;
}

function conjunctionEvent(c, timeZone) {
  const close = c.sep < 1;
  const params = {
    a: bodyName(c.a),
    b: bodyName(c.b),
    sep: formatNumber(c.sep, 1),
    evening: c.evening,
    time: formatTime(c.time, timeZone),
    dir: compassPoint(c.az).name,
  };
  return {
    id: `conj-${c.a}-${c.b}-${c.time.toISOString().slice(0, 10)}`,
    type: 'conjunction',
    time: c.time,
    icon: 'conjunction',
    importance: close ? 3 : c.sep < 2 ? 2 : 1,
    visible: true,
    title: t('ev.conj.title', params),
    text: `${t('ev.conj.text', params)} ${t(close && c.a !== 'Moon' ? 'ev.conj.sameField' : 'ev.conj.eye')}`,
  };
}
