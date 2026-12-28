/**
 * "bu gece neler görebilirim?" bölümü.
 *  - üstte "bu gece bak" önerileri (en iyi 6 hedef)
 *  - altta filtrelenebilir tam liste: kategori, ekipman, sadece görünenler, sıralama
 */

import { esc } from './dom.js';
import { KIND_ICONS, ICONS } from './icons.js';
import { miniCompass } from './charts.js';
import { kindLabel, CATEGORY_IDS, sortResults, topPicks } from '../../core/objects.js';
import { EQUIPMENT_PRESETS } from '../../core/equipment.js';
import { shortPosition } from '../../core/directions.js';
import { formatTime, formatNumber } from '../../core/format.js';
import { t } from '../../core/i18n.js';

const PAGE_SIZE = 20;

export function displayName(target) {
  return target.name || target.code || target.id;
}

/**
 * "şimdi"yi mi yoksa "en iyi an"ı mı gösterelim? cisim şu an ufkun üstündeyse şimdiki
 * konum daha kullanışlıdır; ama yeni doğmuş ve ileride çok daha yükseğe çıkacaksa
 * (ör. şimdi 2°, gece 60°'ye çıkacak) en iyi anı önermek daha doğrudur.
 */
export function preferNow(r) {
  if (!r.now || r.now.alt <= 0) return false;
  if (r.now.alt >= 15) return true;
  return !r.best || r.best.alt - r.now.alt < 10;
}

/** kartlardaki konum satırı: gece sürüyorsa "şimdi", değilse "en iyi an". */
function positionLine(r, tz) {
  if (preferNow(r)) {
    return `${miniCompass(r.now.az)}<span>${esc(t('list.now', { pos: shortPosition(r.now.az, r.now.alt) }))}</span>`;
  }
  if (r.best && r.level !== 'invisible') {
    return `${miniCompass(r.best.az)}<span>${esc(t('list.best'))} <time>${formatTime(r.best.time, tz)}</time> · ${esc(shortPosition(r.best.az, r.best.alt))}</span>`;
  }
  return `<span class="muted">${esc(r.reasons[0] || t('list.notTonight'))}</span>`;
}

function metaLine(r, conNames) {
  const tg = r.target;
  const parts = [];
  if (tg.name && tg.code) parts.push(tg.code);
  parts.push(kindLabel(tg.kind));
  if (r.constellation && conNames[r.constellation] && tg.kind !== 'constellation') parts.push(conNames[r.constellation]);
  if (tg.mag != null && tg.kind !== 'constellation') parts.push(t('unit.mag', { mag: formatNumber(tg.mag, 1) }));
  return parts.map(esc).join(' · ');
}

function card(r, ctx) {
  const tg = r.target;
  return `<button class="obj-card${r.level === 'invisible' ? ' is-invisible' : ''}" data-action="open-object" data-id="${esc(tg.id)}">
      <span class="obj-icon">${KIND_ICONS[tg.kind] || ''}</span>
      <span class="obj-main">
        <span class="obj-name">${esc(displayName(tg))}</span>
        <span class="obj-meta">${metaLine(r, ctx.conNames)}</span>
        <span class="obj-pos">${positionLine(r, ctx.tz)}</span>
      </span>
      <span class="obj-side">
        <span class="level level-${r.level}">${esc(r.levelLabel)}</span>
        ${r.photo ? `<span class="photo-badge" title="${esc(t('list.photo'))}">${ICONS.camera}</span>` : ''}
      </span>
    </button>`;
}

/** "bu gece bak" önerileri. */
export function renderPicks(el, { results, tz, conNames, equipmentName }) {
  const picks = topPicks(results, 6);
  if (!picks.length) {
    el.innerHTML = `<div class="section-head"><h2>${esc(t('picks.heading'))}</h2></div>
      <p class="empty">${esc(t('picks.empty', { eq: equipmentName }))}</p>`;
    return;
  }
  el.innerHTML = `
    <div class="section-head">
      <h2>${esc(t('picks.heading'))}</h2>
      <p class="section-note">${esc(t('picks.note', { eq: equipmentName }))}</p>
    </div>
    <div class="picks">${picks.map((r) => card(r, { tz, conNames })).join('')}</div>`;
}

/**
 * tam liste.
 * @param {object} p
 * @param {Array<object>} p.results evaluateTargets() çıktısı
 * @param {{category:string, onlyVisible:boolean, sort:string}} p.filters
 * @param {string} p.equipmentId
 * @param {number} p.limit kaç kart gösterilecek (sayfalama)
 */
export function renderObjectList(el, { results, filters, equipmentId, limit = PAGE_SIZE, tz, conNames }) {
  const inCategory = results.filter((r) => filters.category === 'all' || r.target.category === filters.category);
  const visible = filters.onlyVisible ? inCategory.filter((r) => r.level !== 'invisible') : inCategory;
  const sorted = sortResults(visible, filters.sort);
  const shown = sorted.slice(0, limit);

  const counts = Object.fromEntries(CATEGORY_IDS.map((id) => [id, 0]));
  for (const r of results) {
    if (filters.onlyVisible && r.level === 'invisible') continue;
    counts.all++;
    counts[r.target.category] = (counts[r.target.category] || 0) + 1;
  }

  const chips = CATEGORY_IDS.map((id) => `<button class="chip${filters.category === id ? ' active' : ''}" data-action="filter-category" data-category="${id}" aria-pressed="${filters.category === id}">
      ${esc(t(`cat.${id}`))} <span class="chip-count">${counts[id] || 0}</span></button>`).join('');

  const equipmentOptions = [...EQUIPMENT_PRESETS, { id: 'custom', name: t('eq.customFromSettings') }]
    .map((e) => `<option value="${e.id}"${e.id === equipmentId ? ' selected' : ''}>${esc(e.name)}</option>`).join('');

  el.innerHTML = `
    <div class="section-head">
      <h1>${esc(t('list.heading'))}</h1>
      <p class="section-note">${esc(t('list.count', { n: visible.length }))}</p>
    </div>
    <div class="list-controls">
      <label class="field">
        <span>${esc(t('list.equipment'))}</span>
        <select data-action="set-equipment">${equipmentOptions}</select>
      </label>
      <label class="field">
        <span>${esc(t('list.sort'))}</span>
        <select data-action="set-sort">
          <option value="best"${filters.sort === 'best' ? ' selected' : ''}>${esc(t('list.sortBest'))}</option>
          <option value="time"${filters.sort === 'time' ? ' selected' : ''}>${esc(t('list.sortTime'))}</option>
          <option value="mag"${filters.sort === 'mag' ? ' selected' : ''}>${esc(t('list.sortMag'))}</option>
        </select>
      </label>
      <label class="toggle">
        <input type="checkbox" data-action="toggle-visible"${filters.onlyVisible ? ' checked' : ''}>
        <span>${esc(t('list.onlyVisible'))}</span>
      </label>
    </div>
    <div class="chips" role="group" aria-label="${esc(t('list.categoryAria'))}">${chips}</div>
    ${shown.length ? `<div class="obj-grid">${shown.map((r) => card(r, { tz, conNames })).join('')}</div>` : `<p class="empty">${esc(t('list.empty'))}</p>`}
    ${sorted.length > limit ? `<button class="btn ghost more" data-action="show-more">${esc(t('list.more', { n: sorted.length - limit }))}</button>` : ''}`;
}

export { PAGE_SIZE };
