// scores a night from 0 to 100. two scores, because moonlight and city light ruin galaxies but not
// planets. every factor is between 0 and 1. clouds and rain can pull the score to zero, the others
// only lower it. the score asks how good this night is for this place, so city light, which never
// changes, counts little. limits fit a normal winter: a jet stream of 120 to 180 km/h and 70 to 85%
// humidity are usual and cost only a few points

import { t } from './i18n.js';

export const STATUS_THRESHOLDS = { good: 70, ok: 40 };

export function statusLabel(status) {
  return t(`status.${status}`);
}

export function statusFromScore(score) {
  if (score == null || !Number.isFinite(score)) return 'none';
  if (score >= STATUS_THRESHOLDS.good) return 'good';
  if (score >= STATUS_THRESHOLDS.ok) return 'ok';
  return 'bad';
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));

// 1 up to `good`, `floor` from `bad` on, a straight line between them
function lowerIsBetter(value, good, bad, floor = 0) {
  if (value == null || !Number.isFinite(value)) return 1;
  if (value <= good) return 1;
  if (value >= bad) return floor;
  return 1 - (1 - floor) * ((value - good) / (bad - good));
}

function higherIsBetter(value, bad, good, floor = 0) {
  if (value == null || !Number.isFinite(value)) return 1;
  if (value >= good) return 1;
  if (value <= bad) return floor;
  return floor + (1 - floor) * ((value - bad) / (good - bad));
}

// clouds that really block the view, in percent. the layers are treated as independent, thin high
// clouds count half
export function effectiveCloud(h) {
  const clear = (1 - h.low / 100) * (1 - h.mid / 100) * (1 - (0.5 * h.high) / 100);
  return Math.round(100 * (1 - clear));
}

// how clear the air is. humidity only matters above 75%, and part of the high clouds is already
// counted as cloud
function transparencyFactor(h) {
  const humidity = lowerIsBetter(h.rh, 75, 100, 0.55);
  const cirrus = 1 - 0.3 * (h.high / 100);
  const aerosol = h.aod == null ? 1 : lowerIsBetter(h.aod, 0.15, 0.7, 0.4);
  const visibility = h.visibility == null ? 1 : higherIsBetter(h.visibility, 5000, 15000, 0.5);
  return clamp01(humidity * cirrus * aerosol * visibility);
}

// weather of one hour as factors from 0 to 1
export function hourFactors(h) {
  const cloudPct = effectiveCloud(h);
  const dewSpread = h.temp - h.dew; // close to 0 the lenses fog up
  // gusts shake the telescope too. the forecast is for 10 m up, a sheltered place feels about 60% of
  // it
  const windEff = Math.max(h.wind, (h.gust ?? h.wind) * 0.6);
  return {
    cloudPct,
    dewSpread,
    windEff,
    // strict on purpose, clouds matter most and are forecast worst
    cloud: lowerIsBetter(cloudPct, 10, 70), // perfect up to 10%, over at 70%
    precip: lowerIsBetter(h.pop, 20, 70),
    // a strong jet stream makes stars flicker. small telescopes suffer less, so never below 35%
    seeing: lowerIsBetter(h.jet, 90, 200, 0.35),
    wind: lowerIsBetter(windEff, 15, 40, 0.3), // light mounts shake above 15 km/h
    windPhoto: lowerIsBetter(windEff, 8, 25, 0), // photos forgive less
    dew: higherIsBetter(dewSpread, 0, 3, 0.6), // dew bothers the telescope, not the sky
    transparency: transparencyFactor(h),
  };
}

// full from 18° below the horizon, nothing above 10°
export function darknessForDeepSky(sunAlt) {
  return higherIsBetter(-sunAlt, 10, 18);
}

// planets are bright, 8° is enough
export function darknessForPlanets(sunAlt) {
  return higherIsBetter(-sunAlt, 2, 8);
}

// a high full moon makes the sky about 3 magnitudes brighter
export function moonFactor(moonAlt, moonIllum) {
  if (moonAlt <= 0 || moonIllum < 0.03) return 1;
  const height = Math.min(1, 0.4 + moonAlt / 40);
  return clamp01(1 - 0.92 * Math.pow(moonIllum, 0.8) * height);
}

// small on purpose. visibility.js already decides which galaxies the city hides
const BORTLE_FACTOR = [1.0, 1.0, 0.98, 0.95, 0.92, 0.88, 0.84, 0.8, 0.75];

export function bortleFactor(bortle) {
  const b = Math.min(9, Math.max(1, Math.round(bortle || 5)));
  return BORTLE_FACTOR[b - 1];
}

// brightTargetUp: is the moon or a bright planet above 10°? without one there is no planet score
export function hourScores({ weather, sunAlt, moonAlt, moonIllum, bortle, brightTargetUp }) {
  if (!weather) return null;
  const f = hourFactors(weather);
  const sky = f.cloud * f.precip;

  const moon = moonFactor(moonAlt, moonIllum);
  const deepSkyQuality = 0.7 * f.transparency + 0.15 * f.wind + 0.15 * f.dew;
  const deepSky = 100 * sky * darknessForDeepSky(sunAlt) * Math.pow(moon, 0.7) * bortleFactor(bortle) * deepSkyQuality;

  let planet = null;
  let photo = null;
  if (brightTargetUp) {
    const dark = darknessForPlanets(sunAlt);
    planet = 100 * sky * dark * (0.4 * f.seeing + 0.35 * f.wind + 0.25 * f.dew);
    photo = 100 * sky * dark * Math.pow(f.seeing, 1.3) * (0.3 + 0.7 * f.windPhoto);
  }

  return { planet, deepSky, photo, factors: f, moon };
}

// best hours in a row, 3 by default. one cloudy hour before dawn should not spoil a good evening
export function bestBlock(hours, kind, blockLength = 3) {
  // null cuts a block
  const segments = [];
  let current = [];
  for (const h of hours) {
    const v = h.scores ? h.scores[kind] : null;
    if (v == null) {
      if (current.length) segments.push(current);
      current = [];
    } else {
      current.push({ time: h.time, value: v });
    }
  }
  if (current.length) segments.push(current);

  let best = null;
  for (const seg of segments) {
    const len = Math.min(blockLength, seg.length);
    for (let i = 0; i + len <= seg.length; i++) {
      const slice = seg.slice(i, i + len);
      const mean = slice.reduce((s, x) => s + x.value, 0) / len;
      if (!best || mean > best.mean) best = { mean, seg, from: i, to: i + len - 1 };
    }
  }
  if (!best) return null;

  // add the hours next to it while they are still good
  const keep = Math.min(STATUS_THRESHOLDS.good, best.mean * 0.85);
  let { from, to } = best;
  while (from > 0 && best.seg[from - 1].value >= keep) from--;
  while (to < best.seg.length - 1 && best.seg[to + 1].value >= keep) to++;

  return {
    score: Math.round(best.mean),
    start: best.seg[from].time,
    end: new Date(best.seg[to].time.getTime() + 3600e3),
  };
}

const mean = (arr) => (arr.length ? arr.reduce((s, x) => s + x, 0) / arr.length : null);

export function cloudText(pct) {
  if (pct == null) return t('cloud.none');
  if (pct < 10) return t('cloud.clear');
  if (pct < 30) return t('cloud.few');
  if (pct < 60) return t('cloud.partly');
  if (pct < 85) return t('cloud.mostly');
  return t('cloud.overcast');
}

export function summarizeNight(hours, ctx) {
  const planet = bestBlock(hours, 'planet');
  const deepSky = bestBlock(hours, 'deepSky');
  const photo = bestBlock(hours, 'photo');

  // the better of the two scores, and which one it was
  let overall = null;
  if (planet && (!deepSky || planet.score > deepSky.score)) overall = { ...planet, kind: 'planet' };
  else if (deepSky) overall = { ...deepSky, kind: 'deepSky' };

  const status = statusFromScore(overall ? overall.score : null);

  // only the hours with the sun 6° below the horizon
  const darkHours = hours.filter((h) => h.sunAlt < -6 && h.weather);
  const focus = overall
    ? darkHours.filter((h) => h.time >= overall.start && h.time < overall.end)
    : darkHours;
  const sample = focus.length ? focus : darkHours;

  const factors = sample.map((h) => h.scores.factors);
  const summary = sample.length
    ? {
      cloudPct: Math.round(mean(factors.map((f) => f.cloudPct))),
      temp: mean(sample.map((h) => h.weather.temp)),
      wind: mean(factors.map((f) => f.windEff)),
      jet: mean(sample.map((h) => h.weather.jet)),
      dewSpread: Math.min(...factors.map((f) => f.dewSpread)),
      rh: mean(sample.map((h) => h.weather.rh)),
      pop: Math.max(...sample.map((h) => h.weather.pop)),
      transparency: mean(factors.map((f) => f.transparency)),
      aod: mean(sample.map((h) => h.weather.aod).filter((v) => v != null)),
      dust: Math.max(0, ...sample.map((h) => h.weather.dust ?? 0)),
      moonIllum: ctx.moonIllum,
    }
    : null;

  if (summary) summary.cloudText = cloudText(summary.cloudPct);

  return {
    planet,
    deepSky,
    photo,
    overall,
    status,
    summary,
    headline: buildHeadline(status, planet, deepSky, summary),
    reasons: summary ? buildReasons(summary, darkHours, ctx) : [{ tone: 'info', text: t('reason.noForecast') }],
  };
}

function buildHeadline(status, planet, deepSky, summary) {
  if (status === 'none') return t('headline.none');
  const p = planet ? planet.score : 0;
  const d = deepSky ? deepSky.score : 0;
  if (summary && summary.cloudPct >= 70) return t('headline.cloudy');
  if (status === 'good') {
    if (p >= 70 && d >= 70) return t('headline.both');
    if (p >= 70) {
      const great = p >= 85;
      return d < 40 ? t('headline.planetsMoonBright', { great }) : t('headline.planets', { great });
    }
    return t('headline.deepSky');
  }
  if (status === 'ok') return t('headline.ok');
  return t('headline.bad');
}

// the short notes under the score
function buildReasons(s, darkHours, ctx) {
  const out = [];
  const add = (tone, key, params) => out.push({ tone, text: t(key, params) });
  const pct = (v) => Math.round(v);

  if (s.cloudPct < 15) add('good', 'reason.clear');
  else if (s.cloudPct < 40) add('info', 'reason.partly', { pct: s.cloudPct });
  else add('bad', 'reason.cloudy', { pct: s.cloudPct });

  if (s.pop >= 40) add('bad', 'reason.rain', { pct: pct(s.pop) });

  const moonUpShare = darkHours.length ? darkHours.filter((h) => h.moonAlt > 5).length / darkHours.length : 0;
  const moonPct = pct(ctx.moonIllum * 100);
  if (ctx.moonIllum >= 0.5 && moonUpShare >= 0.5) add('bad', 'reason.moonBright', { pct: moonPct });
  else if (ctx.moonIllum < 0.25 || moonUpShare < 0.25) add('good', 'reason.moonDark');
  else add('info', 'reason.moonPart', { pct: moonPct });

  if (s.jet != null) {
    if (s.jet < 90) add('good', 'reason.seeingGood');
    else if (s.jet >= 160) add('bad', 'reason.seeingBad', { jet: pct(s.jet) });
    else add('info', 'reason.seeingFair', { jet: pct(s.jet) });
  }

  if (s.wind >= 25) add('bad', 'reason.windy', { wind: pct(s.wind) });
  else if (s.wind < 12) add('good', 'reason.calm');

  if (s.dewSpread < 1.5) add('bad', 'reason.dewHigh');
  else if (s.dewSpread < 3) add('info', 'reason.dewMaybe');

  if (s.dust > 50 || (s.aod != null && s.aod > 0.4)) add('bad', 'reason.dust');
  else if (s.rh > 90) add('info', 'reason.humid', { pct: pct(s.rh) });
  else if (s.transparency > 0.85) add('good', 'reason.transparent');

  if (!ctx.hasAstroDark) add('info', 'reason.noAstroDark');
  if (ctx.bortle >= 7) add('info', 'reason.lightPollution', { bortle: ctx.bortle });

  if (s.temp != null && s.temp < 5) add('info', 'reason.cold', { temp: pct(s.temp) });

  const order = { bad: 0, good: 1, info: 2 };
  return out.sort((a, b) => order[a.tone] - order[b.tone]);
}
