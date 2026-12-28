// moon phases, meteor showers, eclipses, oppositions and planets that meet. all calculated here,
// only the dates of the meteor showers come from a file (IMO calendar)

import { Astronomy, bodyName, makeObserver, bodyPosition, moonInfo, skyFrame, fixedPosition, separationAltAz } from './astro.js';
import { compassPoint } from './directions.js';
import { addDaysToKey, formatTime, nightNoon, parseDateKey, zonedTimeToUtc, formatNumber } from './format.js';
import { t } from './i18n.js';

const DAY = 86400e3;

// importance goes from 1 to 3. visible is null when we do not know. the id has to stay the same,
// email reminders use it

// days is for small events, horizonDays for eclipses and oppositions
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
      // shown at 22:00 on the night of the peak
      const time = zonedTimeToUtc({ year, month, day, hour: 22 }, timeZone);
      if (time < start || time > end) continue;

      // most meteors fall before dawn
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

  // everyone who can see the moon sees a lunar eclipse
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
      // hardly visible without help
      importance: lunar.kind === 'total' ? 3 : lunar.kind === 'partial' ? 2 : 1,
      visible,
      title: t(LUNAR_KIND[lunar.kind]),
      text: parts.join(' '),
    });
  }

  // only the next one that covers the sun from here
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
    // start 30 days back, a planet is still at its best after its opposition
    const time = Astronomy.SearchRelativeLongitude(body, 0, new Date(start.getTime() - 30 * DAY)).date;
    if (time > horizon) continue;
    const past = time < start;
    if (past && importance[body] < 2) continue; // not worth a line for uranus and neptune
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
      if (body === 'Venus') break; // the next one is enough
      e = Astronomy.SearchMaxElongation(body, new Date(e.time.date.getTime() + DAY));
    }
  }
  return out;
}

// planets and the moon close together, an hour after sunset or before sunrise and at least 5° up.
// measured from the place and not from the centre of the earth, for the moon that makes up to 1°
// difference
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
    // one event per meeting: the closest moment of days in a row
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

// the middle of 350° and 10° is 0° and not 180°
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
