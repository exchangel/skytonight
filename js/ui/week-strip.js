/**
 * önümüzdeki 7 gece. bir geceye dokununca sayfa o geceyi gösterir.
 */

import { esc } from './dom.js';
import { moonPhaseIcon } from './icons.js';
import { formatWeekdayShort, formatDayMonth, formatPercent, formatTime, nightNoon } from '../../core/format.js';
import { t } from '../../core/i18n.js';

export function renderWeekStrip(el, { week, selectedKey, todayKey }) {
  if (!week.length) {
    el.innerHTML = '';
    return;
  }
  const tz = week[0].timeZone;

  // en iyi gece (yalnızca hava tahmini olanlar arasından).
  const scored = week.filter((n) => n.overall);
  const best = scored.length ? scored.reduce((a, b) => (b.overall.score > a.overall.score ? b : a)) : null;

  const days = week.map((n) => {
    const noon = nightNoon(n.key, tz);
    const label = n.key === todayKey ? t('week.tonight') : formatWeekdayShort(noon, tz);
    const score = n.overall ? n.overall.score : null;
    const hours = n.overall && n.status !== 'bad' ? `${formatTime(n.overall.start, tz)}–${formatTime(n.overall.end > n.window.sunrise ? n.window.sunrise : n.overall.end, tz)}` : '';
    return `<button class="night${n.key === selectedKey ? ' selected' : ''}${n.confidence === 'low' ? ' low-confidence' : ''}"
        data-action="select-night" data-key="${n.key}" aria-pressed="${n.key === selectedKey}">
        <span><span class="night-day">${esc(label)}</span><span class="night-date">${esc(formatDayMonth(noon, tz))}</span></span>
        <span title="${esc(t('week.moonTitle', { pct: formatPercent(n.moon.illumination) }))}">${moonPhaseIcon(n.moon.phaseAngle)}</span>
        <span class="night-text">${esc(n.summary ? n.summary.cloudText : t('status.none'))}<span class="night-hours">${esc(hours)}</span></span>
        <span class="night-score tone-${n.status}">${score ?? '—'}</span>
      </button>`;
  }).join('');

  const bestText = best && best.overall.score >= 40
    ? t('week.best', { day: esc(best.key === todayKey ? t('week.tonightLower') : formatWeekdayShort(nightNoon(best.key, tz), tz)), score: best.overall.score })
    : esc(t('week.noneGood'));

  el.innerHTML = `
    <div class="section-head">
      <h1>${esc(t('week.heading'))}</h1>
      <p class="section-note">${bestText}</p>
    </div>
    <div class="nights" role="group" aria-label="${esc(t('week.aria'))}">${days}</div>
    <p class="fineprint">${esc(t('week.lowConfidence'))}</p>`;
}
