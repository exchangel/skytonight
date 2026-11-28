/**
 * events-list.js — Yaklaşan gökyüzü olayları listesi.
 * Her olayda bir "E-postayla hatırlat" düğmesi var: işaretlenen olaylar abone satırına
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

/**
 * @param {HTMLElement} el
 * @param {object} p
 * @param {Array<object>} p.events
 * @param {string} p.tz
 * @param {string} p.todayKey
 * @param {Set<string>} p.reminders hatırlatıcı kurulmuş olay kimlikleri
 */
export function renderEvents(el, { events, tz, todayKey, reminders = new Set(), limit = 14 }) {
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
    // Ay evresi, karşı konum ve uzanım "an" değil dönem bildirir; saat göstermek yanıltır.
    if (!['moon', 'opposition', 'elongation'].includes(e.type)) when.push(formatTime(e.time, tz));
    return `<li class="event imp-${e.importance}${e.visible === false ? ' not-visible' : ''}">
        <div class="event-date"><span class="event-day">${esc(day)}</span><span class="event-month">${esc(month)}</span></div>
        <div class="event-body">
          <h3><span class="event-icon" aria-hidden="true">${eventIcon(e)}</span>${esc(e.title)}</h3>
          <p class="event-when">${esc(when.join(' · '))}${e.visible === false ? ` · <span class="tag">${esc(t('events.notVisible'))}</span>` : ''}</p>
          <p class="event-text">${esc(e.text)}</p>
          ${upcoming ? `<button class="remind-btn${on ? ' on' : ''}" data-action="toggle-reminder" data-id="${esc(e.id)}" aria-pressed="${on}">
            ${on ? ICONS.check : ICONS.mail}<span>${esc(t(on ? 'events.reminderOn' : 'events.reminderAdd'))}</span></button>` : ''}
        </div>
      </li>`;
  }).join('');

  el.innerHTML = `
    <div class="section-head">
      <h2>${esc(t('events.heading'))}</h2>
      <span class="section-note">${esc(t('events.note'))}</span>
    </div>
    <ol class="events">${items}</ol>`;
}
