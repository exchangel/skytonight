/**
 * object-detail.js — Bir cisme dokununca açılan panel.
 *   1) Nasıl gözlemlerim: ne zaman, hangi yöne, ne kadar yukarı; pusula/kubbe, irtifa grafiği,
 *      göz merceği, bulma tarifi, kundak ve fotoğraf ipuçları.
 *   2) Bilgi: ne olduğu, uzaklığı, boyutu ve (gezegenlerde) bu geceki canlı değerleri.
 */

import { esc } from './dom.js';
import { KIND_ICONS } from './icons.js';
import { skyDome, altitudeChart } from './charts.js';
import { displayName, preferNow } from './object-list.js';
import { kindLabel } from '../../core/objects.js';
import { bodyPosition } from '../../core/astro.js';
import { pointingInstruction, altitudeWords } from '../../core/directions.js';
import { formatTime, formatTimeAt, formatNumber, formatLightYears, formatPercent } from '../../core/format.js';
import { t } from '../../core/i18n.js';

function sizeText(target) {
  if (!target.size || !target.size[0]) return null;
  const [a, b] = target.size;
  const fmt = (v) => (v < 1 ? `${Math.round(v * 60)}″` : `${formatNumber(v, 1)}′`);
  const moonRatio = a / 31;
  const compare = moonRatio >= 0.3 ? ` ${t('detail.moonRatio', { n: formatNumber(moonRatio, 1) })}` : '';
  return `${fmt(a)}${b ? ` × ${fmt(b)}` : ''}${compare}`;
}

function liveFacts(details, target) {
  if (!details) return [];
  const facts = [
    [t('detail.magTonight'), t('unit.mag', { mag: formatNumber(details.mag, 1) })],
    [t('detail.distance'), target.body === 'Moon'
      ? `${formatNumber(details.distanceKm, 0)} km`
      : t('unit.millionKm', { n: formatNumber(details.distanceKm / 1e6, 0) })],
  ];
  if (details.angularDiameter) {
    facts.push([t('detail.apparentDiameter'), details.angularDiameter > 120
      ? `${formatNumber(details.angularDiameter / 60, 1)}′`
      : `${formatNumber(details.angularDiameter, 1)}″`]);
  }
  if (target.body !== 'Moon' && details.phaseFraction < 0.97) facts.push([t('detail.phase'), formatPercent(details.phaseFraction)]);
  if (details.ringTilt != null) facts.push([t('detail.ringTilt'), `${formatNumber(Math.abs(details.ringTilt), 1)}°`]);
  return facts;
}

/**
 * @param {object} r evaluateTargets() sonucu
 * @param {object} ctx
 * @param {object} ctx.night
 * @param {object} ctx.equipment
 * @param {Record<string,string>} ctx.conNames
 * @param {object|null} ctx.moonResult Ay'ın sonucu (eğrisi grafikte gösterilir)
 * @param {'how'|'info'} ctx.tab
 * @param {Date} ctx.now
 */
export function renderObjectDetail(r, { night, equipment, conNames, moonResult, tab = 'how', now = new Date() }) {
  const tg = r.target;
  const tz = night.timeZone;
  const name = displayName(tg);

  // Pusula için kullanılacak an: gece sürüyorsa ve cisim ufkun üstündeyse "şimdi", yoksa en iyi an.
  const useNow = preferNow(r);
  const moment = useNow ? { time: now, ...r.now } : r.best ? { ...r.best } : null;
  const moonThen = moment && tg.body !== 'Moon' ? bodyPosition('Moon', moment.time, night.observer) : null;

  let how = '';
  if (moment && r.level !== 'invisible') {
    const when = useNow ? t('detail.rightNow') : formatTimeAt(moment.time, tz);
    how = `<p class="instruction"><strong>${esc(when)}</strong> ${esc(pointingInstruction(moment.az, moment.alt))}</p>
      <p class="instruction-sub">${esc(t('detail.altitudeSentence', { name, words: altitudeWords(moment.alt) }))}</p>`;
  } else {
    how = `<p class="instruction muted">${esc(r.reasons[0] || t('detail.notTonight'))}</p>`;
  }

  const times = [];
  if (r.upAtStart) times.push([t('detail.atSunset'), t('detail.alreadyUp')]);
  if (r.rise) times.push([t('detail.rise'), formatTime(r.rise, tz)]);
  times.push([t('detail.highest'), `${formatTime(r.transit.time, tz)} · ${Math.round(r.transit.alt)}°`]);
  if (r.set) times.push([t('detail.set'), formatTime(r.set, tz)]);
  if (r.upAtEnd && !r.set) times.push([t('detail.atDawn'), t('detail.stillUp')]);
  if (r.visibleWindow) times.push([t('detail.visible'), `${formatTime(r.visibleWindow.start, tz)}–${formatTime(r.visibleWindow.end, tz)}`]);

  const tips = [];
  if (r.eyepiece) tips.push([t('detail.tip.eyepiece'), r.eyepiece.text]);
  if (tg.tip) tips.push([tg.body ? t('detail.tip.tip') : t('detail.tip.find'), tg.tip]);
  if (r.reasons.length && r.level !== 'easy' && r.level !== 'invisible') tips.push([t('detail.tip.caution'), r.reasons.join(' ')]);
  if (tg.see) tips.push([t('detail.tip.see'), tg.see]);
  if (equipment.mount === 'eq-manual' && r.level !== 'invisible' && tg.kind !== 'constellation') {
    const lat = night.location.lat;
    tips.push([t('detail.tip.mount'), t(lat >= 0 ? 'detail.mountNorth' : 'detail.mountSouth', { lat: Math.round(Math.abs(lat)) })]);
  }
  if (r.photo) tips.push([t('detail.tip.photo'), t('detail.phonePhoto')]);

  const howTab = `
    ${how}
    <div class="detail-visuals">
      <figure class="dome-wrap">
        ${skyDome(moment && r.level !== 'invisible' ? moment : null, { moon: moonThen, label: t('detail.domeAria', { name }) })}
        <figcaption>${esc(t(useNow ? 'detail.domeNow' : 'detail.domeBest'))}</figcaption>
      </figure>
      <figure class="chart-wrap">
        ${altitudeChart(r.curve, night, { best: r.best, moonCurve: tg.body !== 'Moon' && moonResult ? moonResult.curve : null, now })}
        <figcaption>${esc(t('detail.chartCaption'))}</figcaption>
      </figure>
    </div>
    <dl class="facts compact">${times.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    ${tips.map(([title, text]) => `<div class="tip"><h4>${esc(title)}</h4><p>${esc(text)}</p></div>`).join('')}`;

  const facts = [
    [t('detail.type'), kindLabel(tg.kind)],
    r.constellation && conNames[r.constellation] ? [t('detail.constellation'), conNames[r.constellation]] : null,
    tg.mag != null && tg.kind !== 'constellation' && !r.details ? [t('detail.brightness'), t('unit.mag', { mag: formatNumber(tg.mag, 1) })] : null,
    tg.kind === 'double' ? [t('detail.components'), t('detail.componentsValue', { a: formatNumber(tg.mag, 1), b: formatNumber(tg.magB, 1), sep: formatNumber(tg.sep, 1) })] : null,
    sizeText(tg) && !r.details ? [t('detail.size'), sizeText(tg)] : null,
    tg.distanceLy ? [t('detail.distanceLy'), formatLightYears(tg.distanceLy)] : null,
    tg.code && tg.name ? [t('detail.catalog'), [tg.code, tg.altCode].filter(Boolean).join(' · ')] : null,
    ...liveFacts(r.details, tg),
  ].filter(Boolean);

  const kindInfo = t(`kindInfo.${tg.kind}`);
  const hasKindInfo = kindInfo !== `kindInfo.${tg.kind}`;
  const infoTab = `
    <p class="info-text">${esc(tg.info || (hasKindInfo ? kindInfo : ''))}</p>
    ${tg.info && hasKindInfo && tg.kind !== 'planet' && tg.kind !== 'moon' ? `<p class="info-text muted">${esc(kindInfo)}</p>` : ''}
    <dl class="facts compact">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>
    <p class="fineprint">${esc(t('detail.magNote'))}</p>`;

  return `
    <header class="detail-head">
      <span class="obj-icon big kind-${tg.kind}">${KIND_ICONS[tg.kind] || ''}</span>
      <div>
        <h2 id="sheet-title">${esc(name)}</h2>
        <p class="obj-meta">${esc([tg.name ? tg.code : null, kindLabel(tg.kind)].filter(Boolean).join(' · '))}</p>
      </div>
      <span class="level level-${r.level}">${esc(r.levelLabel)}</span>
    </header>
    <div class="tabs" role="tablist">
      <button role="tab" class="tab${tab === 'how' ? ' active' : ''}" aria-selected="${tab === 'how'}" data-action="detail-tab" data-tab="how">${esc(t('detail.tabHow'))}</button>
      <button role="tab" class="tab${tab === 'info' ? ' active' : ''}" aria-selected="${tab === 'info'}" data-action="detail-tab" data-tab="info">${esc(t('detail.tabInfo'))}</button>
    </div>
    <div class="tab-body">${tab === 'how' ? howTab : infoTab}</div>`;
}
