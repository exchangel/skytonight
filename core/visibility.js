// can this telescope show this object under this sky? the sky gets brighter with city light, the
// moon and twilight, and that decides the faintest star. a telescope adds 5·log10(D/7mm) magnitudes.
// galaxies and nebulae also need enough surface brightness, a large faint one drowns in a bright
// sky. things low down or close to the moon lose some light. `margin` is how many magnitudes are
// left over, below zero it cannot be seen

import { limitingMagnitudeGain, resolutionLimitArcsec } from './equipment.js';
import { t } from './i18n.js';

const D2R = Math.PI / 180;

// nelm is the faintest star for the eye, sqm the brightness of the sky overhead (larger is darker)
const BORTLE_VALUES = [
  { nelm: 7.8, sqm: 21.95 },
  { nelm: 7.3, sqm: 21.7 },
  { nelm: 6.8, sqm: 21.4 },
  { nelm: 6.3, sqm: 20.9 },
  { nelm: 5.8, sqm: 20.1 },
  { nelm: 5.3, sqm: 19.3 },
  { nelm: 4.8, sqm: 18.7 },
  { nelm: 4.3, sqm: 18.2 },
  { nelm: 3.8, sqm: 17.8 },
];

export function bortleInfo(bortle) {
  const b = Math.min(9, Math.max(1, Math.round(bortle || 5)));
  return { level: b, ...BORTLE_VALUES[b - 1], name: t(`bortle.${b}.name`), hint: t(`bortle.${b}.hint`) };
}

export const BORTLE_LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

export const LEVEL_RANK = { easy: 3, moderate: 2, hard: 1, invisible: 0 };

export function levelLabel(level) {
  return t(`level.${level}`);
}

const flux = (mag) => Math.pow(10, -0.4 * mag);

// light adds up as flux and is then turned back into magnitudes
export function skyBrightness({ bortle, sunAlt = -90, moonAlt = -90, moonIllum = 0 }) {
  let total = flux(bortleInfo(bortle).sqm);
  if (moonAlt > 0 && moonIllum > 0.02) {
    // a high full moon gives about 18.3, a crescent far less
    const moonSqm = 18.3 - 2.5 * Math.log10(Math.pow(moonIllum, 1.5) * Math.max(0.1, Math.sin(moonAlt * D2R)));
    total += flux(moonSqm);
  }
  if (sunAlt > -18) {
    // twilight ends at 18° below the horizon
    total += flux(24 - (sunAlt + 18));
  }
  return -2.5 * Math.log10(total);
}

export function nakedEyeLimit(bortle, skySqm) {
  const base = bortleInfo(bortle);
  return base.nelm - 0.8 * Math.max(0, base.sqm - skySqm);
}

// kasten and young 1989: 1 overhead, about 38 at the horizon
export function airmass(altitude) {
  const h = Math.max(0.5, altitude);
  return 1 / (Math.sin(h * D2R) + 0.50572 * Math.pow(h + 6.07995, -1.6364));
}

// about 0.28 magnitudes per air mass
export function extinction(altitude) {
  return 0.28 * (airmass(altitude) - 1);
}

// total brightness spread over the area, size is in arc minutes
export function surfaceBrightness(mag, size) {
  const a = size[0];
  const b = size[1] || a;
  const areaArcsec2 = (Math.PI / 4) * a * b * 3600;
  return mag + 2.5 * Math.log10(areaArcsec2);
}

// the core is much brighter than the average, and the eye finds it first. for big galaxies like M31
// the average is far too dark
function coreBoost(kind, majorAxis) {
  switch (kind) {
    case 'galaxy': return 1.0 + 0.5 * Math.log2(Math.max(1, majorAxis / 10));
    case 'globular': return 1.5;
    case 'nebula': return 0.5;
    case 'planetary':
    case 'snr': return 0.3;
    default: return 0;
  }
}

function levelFromMargin(margin, thresholds = [2.0, 1.0, 0]) {
  if (margin >= thresholds[0]) return 'easy';
  if (margin >= thresholds[1]) return 'moderate';
  if (margin >= thresholds[2]) return 'hard';
  return 'invisible';
}

const EXTENDED_KINDS = new Set(['galaxy', 'globular', 'planetary', 'nebula', 'snr']);
const CLUSTER_KINDS = new Set(['open', 'asterism']);

export function rateTarget(target, ctx) {
  const reasons = [];
  const result = (level, margin) => ({ level, label: levelLabel(level), margin, reasons });

  if (ctx.alt <= 0) {
    reasons.push(t('vis.belowHorizon'));
    return result('invisible', -99);
  }

  const { equipment: eq, bortle } = ctx;
  const sky = skyBrightness(ctx);
  const nelm = nakedEyeLimit(bortle, sky);
  const limit = nelm + limitingMagnitudeGain(eq);
  const ext = extinction(ctx.alt);
  const magEff = (target.mag ?? 99) + ext;

  // the moon is always easy
  if (target.kind === 'moon') {
    reasons.push(t('vis.moon'));
    return result('easy', 10);
  }

  // constellations: can the eye make out the shape?
  if (target.kind === 'constellation') {
    const margin = nelm - ext - (target.patternMag ?? 4);
    if (margin < 0.5) reasons.push(t('vis.patternFaint'));
    return result(levelFromMargin(margin, [1.5, 0.5, 0]), margin);
  }

  // double stars: how close they are and how bright the second one is
  if (target.kind === 'double') {
    const seeingLimit = eq.kind === 'eye' ? 0 : 1.0 + 2.5 * (1 - (ctx.seeing ?? 0.7));
    const resLimit = Math.max(resolutionLimitArcsec(eq), seeingLimit);
    const companion = (target.magB ?? target.mag) + ext;
    if (companion > limit) {
      reasons.push(t('vis.companionFaint'));
      return result('invisible', limit - companion);
    }
    const dm = Math.max(0, (target.magB ?? target.mag) - target.mag);
    const glare = dm > 2 && target.sep < 10 ? 1 + (dm - 2) * 0.4 : 1; // glare of the brighter star
    const ratio = target.sep / resLimit / glare;
    if (ratio < 1) {
      reasons.push(eq.kind === 'eye' ? t('vis.doubleEye') : t('vis.doubleTight', { sep: target.sep }));
      return result('invisible', ratio - 1);
    }
    if (ratio < 1.8) reasons.push(t('vis.doubleHard'));
    return result(levelFromMargin(ratio, [3, 1.8, 1]), ratio);
  }

  // planets and bright stars
  let margin;
  if (target.kind === 'planet' || target.kind === 'star') {
    margin = limit - magEff;
    if (ctx.sunAlt > -4 && (target.mag ?? 0) > -2) {
      margin = Math.min(margin, 0.5);
      reasons.push(t('vis.twilight'));
    }
    if (target.kind === 'planet' && target.mag > 5) {
      // easy to see but hard to tell from a star
      margin = Math.min(margin, 1.9);
      reasons.push(t('vis.iceGiant'));
    }
  } else if (CLUSTER_KINDS.has(target.kind)) {
    // open clusters are single stars, the brightest ones decide
    margin = limit - 1.0 - magEff;
  } else if (EXTENDED_KINDS.has(target.kind)) {
    const size = target.size && target.size[0] ? target.size : [1, 1];
    const sbEff = surfaceBrightness(target.mag, size) - coreBoost(target.kind, size[0]) + ext;
    const apertureBonus = eq.kind === 'eye' ? 0 : 0.5 * Math.log10(eq.aperture / 7);
    const magMargin = limit - 1.0 - magEff;
    const sbMargin = sky + 1.0 + apertureBonus - sbEff;
    margin = Math.min(magMargin, sbMargin);
    if (sbMargin < magMargin && sbMargin < 1) {
      reasons.push(ctx.moonAlt > 0 && ctx.moonIllum > 0.3 ? t('vis.lowSbMoon') : t('vis.lowSbCity'));
    } else if (magMargin < 1) {
      reasons.push(t('vis.faintForEq'));
    }
  } else {
    margin = limit - magEff;
  }

  if (ctx.moonSep != null && ctx.moonAlt > 0 && ctx.moonIllum > 0.3 && ctx.moonSep < 20 && target.kind !== 'planet') {
    margin -= ((20 - ctx.moonSep) / 10) * ctx.moonIllum;
    reasons.push(t('vis.nearMoon', { sep: Math.round(ctx.moonSep) }));
  }

  // houses, trees and thick air
  if (ctx.alt < 10) {
    margin -= 0.7;
    reasons.push(t('vis.nearHorizon'));
  }

  if (margin < 0 && !reasons.length) reasons.push(t('vis.tooFaint'));
  return result(levelFromMargin(margin), margin);
}
