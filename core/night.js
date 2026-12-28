// everything about one night. the site and the emails both use this, so they show the same score

import { Astronomy, makeObserver, nightWindow, moonInfo, bodyPosition, sunAltitude } from './astro.js';
import { weatherAt } from './weather.js';
import { hourScores, summarizeNight } from './scoring.js';
import { addDaysToKey, daysBetweenKeys, parseDateKey, zonedTimeToUtc } from './format.js';

// without mercury, it is always low
const BRIGHT_PLANETS = ['Venus', 'Mars', 'Jupiter', 'Saturn'];

const HOUR = 3600e3;

// "i go to bed at": 0 to 11 is the next day, 12 to 23 the same evening, null means until morning
export function untilCutoff(key, untilHour, timeZone) {
  if (untilHour == null || untilHour === '') return null;
  const h = Number(untilHour);
  const day = h < 12 ? addDaysToKey(key, 1) : key;
  return zonedTimeToUtc({ ...parseDateKey(day), hour: h }, timeZone);
}

export function evaluateNight({ key, location, timeZone, weather, bortle, untilHour = null, todayKey = null }) {
  const observer = makeObserver(location);
  const window = nightWindow(key, observer, timeZone);

  // from sunset to bedtime or sunrise
  const cutoff = untilCutoff(key, untilHour, timeZone);
  const minEnd = new Date(window.darkStart.getTime() + HOUR);
  const evalEnd = cutoff && cutoff < window.sunrise ? new Date(Math.max(cutoff, minEnd)) : window.sunrise;

  const midDark = new Date((window.darkStart.getTime() + window.darkEnd.getTime()) / 2);
  const moon = moonInfo(midDark);

  // the forecast has one value per hour
  const hours = [];
  for (let t = Math.ceil(window.sunset.getTime() / HOUR) * HOUR; t <= evalEnd.getTime(); t += HOUR) {
    const time = new Date(t);
    const sunAlt = sunAltitude(time, observer);
    const moonAlt = bodyPosition('Moon', time, observer).alt;
    const brightTargetUp = moonAlt > 10 || BRIGHT_PLANETS.some((b) => bodyPosition(b, time, observer).alt > 10);
    const w = weatherAt(weather, time);
    const scores = hourScores({ weather: w, sunAlt, moonAlt, moonIllum: moon.illumination, bortle, brightTargetUp });
    hours.push({ time, sunAlt, moonAlt, brightTargetUp, weather: w, scores });
  }

  const summary = summarizeNight(hours, { bortle, moonIllum: moon.illumination, hasAstroDark: window.hasAstroDark });

  const nightDays = (window.sunrise - window.sunset) / 86400e3;
  const moonUpAtSunset = bodyPosition('Moon', window.sunset, observer).alt > 0;
  const moonRise = Astronomy.SearchRiseSet('Moon', observer, +1, window.sunset, nightDays);
  const moonSet = Astronomy.SearchRiseSet('Moon', observer, -1, window.sunset, nightDays);

  const daysAhead = todayKey ? daysBetweenKeys(todayKey, key) : 0;

  return {
    key,
    timeZone,
    location,
    observer,
    bortle,
    window,
    cutoff,
    evalEnd,
    moon: {
      ...moon,
      upAtSunset: moonUpAtSunset,
      rise: moonRise ? moonRise.date : null,
      set: moonSet ? moonSet.date : null,
    },
    hours,
    hasWeather: hours.some((h) => h.weather),
    confidence: daysAhead >= 3 ? 'low' : daysAhead >= 1 ? 'medium' : 'high',
    ...summary,
  };
}

// for the double stars
export function averageSeeing(night) {
  const values = night.hours.filter((h) => h.scores && h.sunAlt < -6).map((h) => h.scores.factors.seeing);
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : 0.7;
}

// the seven nights of the week page
export function evaluateWeek({ startKey, days = 7, ...rest }) {
  const out = [];
  for (let i = 0; i < days; i++) {
    out.push(evaluateNight({ ...rest, key: addDaysToKey(startKey, i), todayKey: rest.todayKey ?? startKey }));
  }
  return out;
}
