/**
 * sayfanın kalbi: "bu gece gözlem yapmalı mıyım?" kartı.
 * büyük skor halkası, tek satırlık özet, karanlık penceresi, alt skorlar ve gerekçeler.
 */

import { esc, STATUS_SYMBOL } from './dom.js';
import { ICONS, moonPhaseIcon } from './icons.js';
import { statusLabel, statusFromScore } from '../../core/scoring.js';
import { formatTime, formatNightKey, formatPercent, formatDuration } from '../../core/format.js';
import { t } from '../../core/i18n.js';
import { formatKp, formatRequired, auroraText, KP_MAX } from '../../core/aurora.js';

/** kp satırı ve (görülebilirse) üstte bir uyarı kutusu. kp verisi yoksa ikisi de boş. */
function auroraBlocks(aurora, night) {
  if (!aurora) return { fact: '', notice: '' };
  const need = aurora.required;
  const needText = [t('tonight.auroraNeed', { need: formatRequired(need.eye) })];
  // çıplak göz kp ölçeğinde bile zorsa fotoğraf eşiğini de göster.
  if (need.eye > KP_MAX) needText.push(t('tonight.auroraPhoto', { need: formatRequired(need.camera) }));
  const fact = `<div><dt>${esc(t('aurora.title'))}</dt><dd>Kp ${esc(formatKp(aurora.maxKp))} <small>${esc(needText.join(' · '))}</small></dd></div>`;
  if (!aurora.level) return { fact, notice: '' };
  const text = auroraText(aurora, night);
  const notice = `<div class="notice notice-aurora">${ICONS.info}<span><strong>${esc(t('aurora.title'))}: ${esc(text.level)}.</strong> ${esc(text.lines[0])}. ${esc(text.lines[1])}</span></div>`;
  return { fact, notice };
}

function scoreBar(label, block, hint) {
  const value = block ? block.score : null;
  const status = statusFromScore(value);
  return `<div class="subscore">
      <div class="subscore-head"><span>${esc(label)}</span><strong class="tone-${status}">${value == null ? '—' : value}</strong></div>
      <div class="bar"><span class="bar-fill tone-bg-${status}" style="width:${value ?? 0}%"></span></div>
      <div class="subscore-hint">${esc(hint)}</div>
    </div>`;
}

/**
 * @param {HTMLElement} el
 * @param {object} p
 * @param {object} p.night evaluateNight() çıktısı
 * @param {string} p.todayKey bu gecenin anahtarı
 * @param {object|null} [p.aurora] auroraForNight() çıktısı (Kp verisi yoksa null)
 */
export function renderTonightCard(el, { night, todayKey, aurora = null }) {
  const isTonight = night.key === todayKey;
  const auroraHtml = auroraBlocks(aurora, night);
  const tz = night.timeZone;
  const status = night.status;
  const score = night.overall ? night.overall.score : null;
  const s = night.summary;
  const w = night.window;
  const moon = night.moon;

  const summaryLine = s
    ? [s.cloudText, `${Math.round(s.temp)}°C`, t('tonight.wind', { wind: Math.round(s.wind) }), t('tonight.moonPct', { pct: formatPercent(moon.illumination) })].join(' · ')
    : t('tonight.noWeather');

  const moonTimes = [];
  if (moon.upAtSunset) moonTimes.push(t('tonight.moonUpEvening'));
  if (moon.rise) moonTimes.push(t('tonight.moonRise', { time: formatTime(moon.rise, tz) }));
  if (moon.set) moonTimes.push(t('tonight.moonSet', { time: formatTime(moon.set, tz) }));
  if (!moon.upAtSunset && !moon.rise) moonTimes.push(t('tonight.moonDown'));

  const best = night.overall
    ? `${formatTime(night.overall.start, tz)}–${formatTime(night.overall.end > w.sunrise ? w.sunrise : night.overall.end, tz)}`
    : '—';

  const marks = { good: '✓', bad: '✕' };
  const reasonItem = (r) => {
    const tone = r.tone === 'good' || r.tone === 'bad' ? r.tone : 'info';
    return `<li class="reason tone-${tone}"><span class="reason-mark">${marks[tone] || '·'}</span>${esc(r.text)}</li>`;
  };
  // the ones that move the score show, the side notes fold away
  const main = night.reasons.filter((r) => r.tone === 'good' || r.tone === 'bad');
  const notes = night.reasons.filter((r) => !main.includes(r));

  el.innerHTML = `
    <article class="tonight card">
      <div class="tonight-top">
        <div class="orb tone-${status}" style="--score:${score ?? 0}" role="img" aria-label="${esc(t('tonight.scoreAria', { score: score ?? '—' }))}">
          <span class="orb-score">${score ?? '—'}</span>
          <span class="orb-symbol">${STATUS_SYMBOL[status]}</span>
        </div>
        <div class="tonight-headline">
          <div class="eyebrow">${isTonight ? esc(t('tonight.tonight')) : esc(t('tonight.nightOf', { date: formatNightKey(night.key, tz) }))}</div>
          <h1 class="status-title tone-${status}">${esc(statusLabel(status))}</h1>
          <p class="status-sub">${esc(night.headline)}</p>
          <p class="status-summary">${esc(summaryLine)}</p>
        </div>
      </div>

      ${isTonight ? '' : `<button class="btn ghost small back-to-tonight" data-action="select-night" data-key="${esc(todayKey)}">${esc(t('tonight.back'))}</button>`}
      ${auroraHtml.notice}
      ${night.confidence !== 'high' && night.hasWeather ? `<div class="notice">${ICONS.info}<span>${esc(t(`tonight.confidence.${night.confidence}`))}</span></div>` : ''}

      <dl class="facts">
        <div><dt>${esc(t('tonight.sunset'))}</dt><dd>${formatTime(w.sunset, tz)}</dd></div>
        <div><dt>${esc(t(w.hasAstroDark ? 'tonight.dark' : 'tonight.darkNautical'))}</dt><dd>${formatTime(w.darkStart, tz)}–${formatTime(w.darkEnd, tz)} <small>${esc(formatDuration(w.darkMinutes))}</small></dd></div>
        <div><dt>${esc(t('tonight.bestHours'))}</dt><dd>${best}</dd></div>
        ${auroraHtml.fact}
        <div><dt>${esc(t('tonight.moon'))} ${moonPhaseIcon(moon.phaseAngle, 'inline')}</dt><dd>${esc(moon.phaseName)} ${formatPercent(moon.illumination)} <small>${esc(moonTimes.join(', '))}</small></dd></div>
      </dl>

      <div class="subscores">
        ${scoreBar(t('tonight.sub.planet'), night.planet, t('tonight.sub.planetHint'))}
        ${scoreBar(t('tonight.sub.deepSky'), night.deepSky, t('tonight.sub.deepSkyHint'))}
        ${scoreBar(t('tonight.sub.photo'), night.photo, t('tonight.sub.photoHint'))}
      </div>

      ${main.length ? `<ul class="reasons">${main.map(reasonItem).join('')}</ul>` : ''}
      ${notes.length ? `<details><summary>${esc(t('tonight.moreReasons', { n: notes.length }))}</summary><ul class="reasons">${notes.map(reasonItem).join('')}</ul></details>` : ''}
    </article>`;
}
