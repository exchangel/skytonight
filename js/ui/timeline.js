/**
 * timeline.js — Gün batımından şafağa saat saat şerit.
 * Her hücre: saat, o saatin skoru (renkli), bulut yüzdesi ve Ay gökyüzündeyse küçük işaret.
 */

import { esc } from './dom.js';
import { statusFromScore } from '../../core/scoring.js';
import { formatTime, formatPercent } from '../../core/format.js';
import { t } from '../../core/i18n.js';

export function renderTimeline(el, night) {
  const tz = night.timeZone;
  if (!night.hours.length) {
    el.innerHTML = '';
    return;
  }

  const cells = night.hours.map((h) => {
    const sc = h.scores;
    const values = sc ? [sc.planet, sc.deepSky].filter((v) => v != null) : [];
    const score = values.length ? Math.round(Math.max(...values)) : null;
    const status = statusFromScore(score);
    const cloud = sc ? sc.factors.cloudPct : null;
    const twilight = h.sunAlt > -12;
    const time = formatTime(h.time, tz);
    const title = sc
      ? t('timeline.title', { time, score, cloud: formatPercent(cloud / 100), temp: Math.round(h.weather.temp), wind: Math.round(h.weather.wind) })
      : t('timeline.noData', { time });
    return `<li class="hour tone-bg-soft-${status}${twilight ? ' twilight' : ''}" title="${esc(title)}">
        <span class="hour-time">${time}</span>
        <span class="hour-score tone-${status}">${score ?? '—'}</span>
        <span class="hour-cloud">${cloud == null ? '' : esc(formatPercent(cloud / 100))}</span>
        <span class="hour-moon">${h.moonAlt > 0 ? '<span class="moon-dot" aria-hidden="true"></span>' : ''}</span>
      </li>`;
  }).join('');

  el.innerHTML = `
    <div class="section-head">
      <h2>${esc(t('timeline.heading'))}</h2>
      <span class="legend"><span class="dot tone-bg-good"></span>${esc(t('timeline.good'))} <span class="dot tone-bg-ok"></span>${esc(t('timeline.ok'))} <span class="dot tone-bg-bad"></span>${esc(t('timeline.bad'))} · ${esc(t('timeline.cloudLegend'))} · <span class="moon-dot" aria-hidden="true"></span>${esc(t('timeline.moonLegend'))}</span>
    </div>
    <ol class="hours" aria-label="${esc(t('timeline.aria'))}">${cells}</ol>`;
}
