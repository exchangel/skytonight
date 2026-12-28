// positions of the sun, moon and planets, on top of astronomy-engine. right ascension is in hours,
// everything else in degrees. altitudes include refraction, near the horizon things look about half
// a degree higher than they are

import * as Astronomy from 'astronomy-engine';
import { nightNoon } from './format.js';
import { t } from './i18n.js';

// without pluto, it is too faint for small telescopes
export const PLANET_BODIES = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune'];

export function bodyName(body) {
  return t(`body.${body}`);
}

// diameter at the equator in km
const BODY_DIAMETERS_KM = {
  Moon: 3474.8,
  Mercury: 4879,
  Venus: 12104,
  Mars: 6779,
  Jupiter: 139820,
  Saturn: 116460, // without the rings
  Uranus: 50724,
  Neptune: 49244,
};

const AU_KM = 149597870.7;
const RAD_TO_ARCSEC = 206264.806;
const SYNODIC_MONTH_DAYS = 29.530588;

export function makeObserver({ lat, lon, elevation = 0 }) {
  return new Astronomy.Observer(lat, lon, elevation || 0);
}

const toDate = (t) => (t ? t.date : null);

// where the sun, the moon or a planet is right now
export function bodyPosition(body, date, observer) {
  const eq = Astronomy.Equator(body, date, observer, true, true);
  const hor = Astronomy.Horizon(date, observer, eq.ra, eq.dec, 'normal');
  return { alt: hor.altitude, az: hor.azimuth, ra: eq.ra, dec: eq.dec };
}

// J2000, to find the constellation a planet is in
export function bodyJ2000(body, date, observer) {
  const eq = Astronomy.Equator(body, date, observer, false, true);
  return { ra: eq.ra, dec: eq.dec };
}

export function sunAltitude(date, observer) {
  return bodyPosition('Sun', date, observer).alt;
}

// the rotation is worked out once and then used for hundreds of fixed objects
export function skyFrame(date, observer) {
  const time = Astronomy.MakeTime(date);
  return { time, rot: Astronomy.Rotation_EQJ_HOR(time, observer) };
}

// J2000 position to altitude and azimuth
export function fixedPosition(frame, raHours, decDeg) {
  const vec = Astronomy.VectorFromSphere(new Astronomy.Spherical(decDeg, raHours * 15, 1), frame.time);
  const hor = Astronomy.HorizonFromVector(Astronomy.RotateVector(frame.rot, vec), 'normal');
  return { alt: hor.lat, az: hor.lon };
}

// sunset, sunrise and the three twilights: the sun 6, 12 and 18 degrees below the horizon. in a
// northern summer it may never get that low, then astroDusk is null
export function nightWindow(key, observer, timeZone) {
  const noon = nightNoon(key, timeZone);
  const search = (dir, start, altitude) => toDate(Astronomy.SearchAltitude('Sun', observer, dir, start, 1, altitude));

  let sunset = toDate(Astronomy.SearchRiseSet('Sun', observer, -1, noon, 1));
  const civilDusk = search(-1, noon, -6);
  const nauticalDusk = search(-1, noon, -12);
  const astroDusk = search(-1, noon, -18);

  // only happens close to the poles
  if (!sunset) sunset = new Date(noon.getTime() + 6 * 3600e3);

  let sunrise = toDate(Astronomy.SearchRiseSet('Sun', observer, +1, sunset, 1));
  if (!sunrise) sunrise = new Date(noon.getTime() + 18 * 3600e3);

  // there is only a dawn if there was a dusk
  const civilDawn = civilDusk ? search(+1, sunset, -6) : null;
  const nauticalDawn = nauticalDusk ? search(+1, sunset, -12) : null;
  const astroDawn = astroDusk ? search(+1, sunset, -18) : null;

  const darkStart = astroDusk || nauticalDusk || civilDusk || sunset;
  const darkEnd = astroDawn || nauticalDawn || civilDawn || sunrise;

  return {
    key,
    sunset, civilDusk, nauticalDusk, astroDusk,
    astroDawn, nauticalDawn, civilDawn, sunrise,
    darkStart, darkEnd,
    hasAstroDark: Boolean(astroDusk && astroDawn),
    darkMinutes: Math.max(0, (darkEnd - darkStart) / 60000),
  };
}

// 0 is new moon, 180 full moon. the four main phases count for 7 degrees around the exact moment,
// about 14 hours
export function moonPhaseName(angle) {
  const a = ((angle % 360) + 360) % 360;
  let i;
  if (a < 7 || a >= 353) i = 0;
  else if (a < 83) i = 1;
  else if (a < 97) i = 2;
  else if (a < 173) i = 3;
  else if (a < 187) i = 4;
  else if (a < 263) i = 5;
  else if (a < 277) i = 6;
  else i = 7;
  return t(`moon.phase.${i}`);
}

export function moonInfo(date) {
  const phaseAngle = Astronomy.MoonPhase(date);
  const illum = Astronomy.Illumination('Moon', date);
  return {
    phaseAngle,
    illumination: illum.phase_fraction,
    phaseName: moonPhaseName(phaseAngle),
    waxing: phaseAngle < 180,
    ageDays: (phaseAngle / 360) * SYNODIC_MONTH_DAYS,
  };
}

// size is in arc seconds, elongation is the distance from the sun in degrees
export function bodyDetails(body, date) {
  const illum = Astronomy.Illumination(body, date);
  const distanceKm = illum.geo_dist * AU_KM;
  const diameter = BODY_DIAMETERS_KM[body];
  return {
    mag: illum.mag,
    phaseFraction: illum.phase_fraction,
    distanceAu: illum.geo_dist,
    distanceKm,
    angularDiameter: diameter ? 2 * Math.atan(diameter / 2 / distanceKm) * RAD_TO_ARCSEC : null,
    ringTilt: illum.ring_tilt ?? null,
    elongation: Astronomy.AngleFromSun(body, date),
  };
}

export function constellationAt(raHours, decDeg) {
  return Astronomy.Constellation(raHours, decDeg).symbol;
}

// angle between two points in the sky, in degrees
export function separationAltAz(a, b) {
  const d2r = Math.PI / 180;
  const cos = Math.sin(a.alt * d2r) * Math.sin(b.alt * d2r)
    + Math.cos(a.alt * d2r) * Math.cos(b.alt * d2r) * Math.cos((a.az - b.az) * d2r);
  return Math.acos(Math.min(1, Math.max(-1, cos))) / d2r;
}

// the same for two planets seen from the centre of the earth
export function bodySeparation(bodyA, bodyB, date) {
  const time = Astronomy.MakeTime(date);
  return Astronomy.AngleBetween(Astronomy.GeoVector(bodyA, time, true), Astronomy.GeoVector(bodyB, time, true));
}

// times from start to end, both included
export function timeSteps(start, end, stepMinutes) {
  const out = [];
  const step = stepMinutes * 60000;
  for (let t = start.getTime(); t < end.getTime(); t += step) out.push(new Date(t));
  out.push(new Date(end.getTime()));
  return out;
}

// first rise and first set in a list of altitudes. straight line between two samples, about a minute
// off with 10 minute steps
export function findCrossings(times, alts, threshold = 0) {
  let rise = null;
  let set = null;
  for (let i = 1; i < alts.length; i++) {
    const a0 = alts[i - 1] - threshold;
    const a1 = alts[i] - threshold;
    if ((a0 < 0) === (a1 < 0)) continue;
    const frac = a0 / (a0 - a1);
    const t = new Date(times[i - 1].getTime() + frac * (times[i] - times[i - 1]));
    if (a1 > a0 && !rise) rise = t;
    if (a1 < a0 && !set) set = t;
  }
  return { rise, set };
}

export { Astronomy };
