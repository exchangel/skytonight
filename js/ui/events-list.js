/**
 * yaklaşan gökyüzü olayları listesi.
 * her olayda bir "E-postayla hatırlat" düğmesi var: işaretlenen olaylar abone satırına
 * eklenir, günlük e-posta betiği olay günü olayı ve o gecenin skorunu gönderir.
 */

import { esc } from './dom.js';
import { ICONS, EVENT_ICONS, moonPhaseIcon } from './icons.js';
import { dateKey, dayMonthParts, daysBetweenKeys, formatTime } from '../../core/format.js';
import { t } from '../../core/i18n.js';

function relativeDay(days) {
  if (days < 0) return t('rel.past');
  if (days === 0) return t('rel.today');
  if (days === 1) return t('rel.tomorrow');
  if (days < 7) return t('rel.days', { n: days });
  if (days < 60) return t('rel.weeks', { n: Math.round(days / 7) });
  return t('rel.months', { n: Math.round(days / 30) });
}

function eventIcon(e) {
  if (e.icon === 'moon') return moonPhaseIcon(e.phaseAngle ?? 0);
  return EVENT_ICONS[e.icon] || EVENT_ICONS.planet;
}

export const EVENTS_SHOWN = 10;

/**
 * @param {HTMLElement} el
 * @param {object} p
 * @param {Array<object>} p.events
 * @param {string} p.tz
 * @param {string} p.todayKey
 * @param {Set<string>} p.reminders hatırlatıcı kurulmuş olay kimlikleri
 */
export function renderEvents(el, { events, tz, todayKey, reminders = new Set(), limit = EVENTS_SHOWN }) {
  if (!events.length) {
    el.innerHTML = '';
    return;
  }
  const items = events.slice(0, limit).map((e) => {
    const days = daysBetweenKeys(todayKey, dateKey(e.time, tz));
    const { day, month } = dayMonthParts(e.time, tz);
    const on = reminders.has(e.id);
    const upcoming = e.time > Date.now();
    const when = [relativeDay(days)];
    // ay evresi, karşı konum ve uzanım "an" değil dönem bildirir; saat göstermek yanıltır.
    if (!['moon', 'opposition', 'elongation'].includes(e.type)) when.push(formatTime(e.time, tz));
    return `<li><details class="event${e.visible === false ? ' not-visible' : ''}">
        <summary>
          <span class="event-date"><span class="event-day">${esc(day)}</span><span class="event-month">${esc(month)}</span></span>
          <span class="event-title"><h3>${esc(e.title)}</h3><span class="event-when">${esc(when.join(' · '))}${e.visible === false ? ` · ${esc(t('events.notVisible'))}` : ''}${on ? ` · ${esc(t('events.reminderOn'))}` : ''}</span></span>
          <span class="event-icon" aria-hidden="true">${eventIcon(e)}</span>
        </summary>
        <div class="event-body">
          <p>${esc(e.text)}</p>
          ${upcoming ? `<button class="btn small${on ? '' : ' ghost'} remind-btn" data-action="toggle-reminder" data-id="${esc(e.id)}" aria-pressed="${on}">
            ${on ? ICONS.check : ICONS.mail}<span>${esc(t(on ? 'events.reminderOn' : 'events.reminderAdd'))}</span></button>` : ''}
        </div>
      </details></li>`;
  }).join('');

  const open = new Set([...el.querySelectorAll('details[open] [data-id]')].map((b) => b.dataset.id));
  el.innerHTML = `
    <div class="section-head">
      <h1>${esc(t('events.heading'))}</h1>
      <p class="section-note">${esc(t('events.note'))}</p>
    </div>
    <ol class="events">${items}</ol>
    ${events.length > limit ? `<button class="btn ghost more" data-action="more-events">${esc(t('list.more', { n: events.length - limit }))}</button>` : ''}`;
  // drawn again every few minutes: keep open what the reader opened
  for (const b of el.querySelectorAll('[data-id]')) if (open.has(b.dataset.id)) b.closest('details').open = true;
}
