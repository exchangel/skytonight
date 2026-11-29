/**
 * settings-sheet.js — Ayarlar: dil, kayıtlı konumlar, ekipman, gözlem saatleri, e-posta.
 *
 * E-posta aboneliği abonelik sunucusunda (server/Code.gs) tutulur. Abone olurken o anki
 * konum, ekipman ve saat sunucuya gönderilir; onay bağlantısına tıklanınca bu cihaz bir
 * erişim anahtarı (token) alır ve sonraki güncellemeler (hatırlatıcılar dahil) onunla yapılır.
 */

import { esc, delegate, toast } from './dom.js';
import { ICONS } from './icons.js';
import { openSheet, updateSheet } from './sheet.js';
import { bortleOptions } from './location-sheet.js';
import { EQUIPMENT_PRESETS } from '../../core/equipment.js';
import { LANGUAGES, getLang, t } from '../../core/i18n.js';
import { formatDayMonth } from '../../core/format.js';
import { isConfigured } from '../services/subscription.js';
import { requiredKp, formatRequired } from '../../core/aurora.js';

const UNTIL_HOURS = [null, 22, 23, 0, 1, 2, 3, 4];
const AURORA_PREFS = ['eye', 'camera', 'off'];

/** Kutup ışığı tercihi + seçili konum için gereken Kp. */
function auroraField(app) {
  const pref = app.prefs.notify.aurora || 'eye';
  const options = AURORA_PREFS.map((v) => `<option value="${v}"${v === pref ? ' selected' : ''}>${esc(t(`settings.mail.aurora.${v}`))}</option>`).join('');
  const loc = app.location;
  const need = loc ? requiredKp(loc.lat, loc.lon) : null;
  const hint = need
    ? t('settings.mail.auroraHint', { place: loc.name, eye: formatRequired(need.eye), camera: formatRequired(need.camera) })
    : t('settings.mail.auroraHintNoLoc');
  return `<label class="field block"><span>${esc(t('settings.mail.aurora'))}</span><select data-input="notify-aurora">${options}</select></label>
    <p class="hint">${esc(hint)}</p>`;
}

/** Yalnızca henüz gerçekleşmemiş hatırlatıcılar. */
export function activeReminders(prefs, now = Date.now()) {
  return prefs.reminders.filter((r) => new Date(r.time).getTime() > now - 12 * 3600e3);
}

function mailSection(app, status) {
  const p = app.prefs;
  if (!isConfigured()) return `<p class="hint">${esc(t('settings.mail.notConfigured'))}</p>`;

  const threshold = `<label class="field block"><span>${t('settings.mail.threshold', { value: `<strong data-threshold-label>${p.notify.threshold}</strong>` })}</span>
      <input type="range" min="50" max="95" step="5" data-input="notify-threshold" value="${p.notify.threshold}"></label>
    <p class="hint">${esc(t('settings.mail.thresholdHint'))}</p>
    ${auroraField(app)}`;
  const statusLine = `<p class="status-line" aria-live="polite" data-mail-status>${esc(status)}</p>`;

  if (p.subscription.token) {
    return `
      <p>${esc(t('settings.mail.subscribedAs', { email: p.subscription.email }))}</p>
      <p class="hint">${esc(t('settings.mail.intro'))}</p>
      ${threshold}
      <div class="row-actions start">
        <button class="btn btn-primary" data-action="mail-update">${esc(t('settings.mail.save'))}</button>
        <button class="btn btn-ghost" data-action="mail-unsubscribe">${esc(t('settings.mail.unsubscribe'))}</button>
      </div>
      ${statusLine}`;
  }
  return `
    <p class="hint">${esc(t('settings.mail.intro'))}</p>
    <label class="field block"><span>${esc(t('settings.mail.name'))}</span><input type="text" data-input="notify-name" value="${esc(p.notify.name)}" maxlength="30" autocomplete="given-name"></label>
    <label class="field block"><span>${esc(t('settings.mail.email'))}</span><input type="email" data-input="notify-email" value="${esc(p.notify.email)}" autocomplete="email"></label>
    ${threshold}
    <div class="row-actions start"><button class="btn btn-primary" data-action="mail-subscribe">${ICONS.mail}<span>${esc(t('settings.mail.subscribe'))}</span></button></div>
    ${statusLine}`;
}

function view(app, status = '') {
  const p = app.prefs;
  const c = p.customEquipment;
  const tz = app.timeZone;

  const languages = Object.entries(LANGUAGES)
    .map(([code, l]) => `<option value="${code}"${code === getLang() ? ' selected' : ''}>${esc(l.label)}</option>`).join('');

  const locations = p.locations.length
    ? p.locations.map((l) => `
      <li class="setting-location">
        <div><strong>${esc(l.name)}</strong><small>${l.lat.toFixed(3)}, ${l.lon.toFixed(3)}</small></div>
        <select data-input="loc-bortle" data-id="${esc(l.id)}" aria-label="${esc(t('settings.locBortleAria', { name: l.name }))}">${bortleOptions(l.bortle)}</select>
        <button class="icon-btn" data-action="delete-location" data-id="${esc(l.id)}" aria-label="${esc(t('settings.locDeleteAria', { name: l.name }))}">${ICONS.trash}</button>
      </li>`).join('')
    : `<li class="empty small">${esc(t('settings.noLocations'))}</li>`;

  const equipment = [...EQUIPMENT_PRESETS, { id: 'custom', name: t('eq.custom') }]
    .map((e) => `<option value="${e.id}"${e.id === p.equipmentId ? ' selected' : ''}>${esc(e.name)}</option>`).join('');

  const until = UNTIL_HOURS.map((v) => `<option value="${v ?? ''}"${v === p.untilHour ? ' selected' : ''}>${v == null ? esc(t('settings.untilMorning')) : `${String(v).padStart(2, '0')}:00`}</option>`).join('');

  const reminders = activeReminders(p);
  const reminderList = reminders.length
    ? `<ul class="reminder-list">${reminders.map((r) => `<li><span>${esc(formatDayMonth(new Date(r.time), tz))}</span> ${esc(r.title)}
        <button class="icon-btn small" data-action="remove-reminder" data-id="${esc(r.id)}" aria-label="${esc(t('settings.reminderRemove'))}">${ICONS.close}</button></li>`).join('')}</ul>`
    : `<p class="hint">${esc(t('settings.noReminders'))}</p>`;

  return `
    <h2 id="sheet-title">${esc(t('settings.title'))}</h2>

    <section class="setting">
      <h3>${esc(t('settings.language'))}</h3>
      <label class="field block"><span class="sr-only">${esc(t('settings.language'))}</span><select data-input="lang">${languages}</select></label>
    </section>

    <section class="setting">
      <h3>${esc(t('settings.locations'))}</h3>
      <ul class="setting-locations">${locations}</ul>
    </section>

    <section class="setting">
      <h3>${esc(t('settings.equipment'))}</h3>
      <label class="field block"><span>${esc(t('settings.defaultEquipment'))}</span><select data-input="equipment">${equipment}</select></label>
      <div class="custom-eq${p.equipmentId === 'custom' ? '' : ' hidden'}">
        <label class="field"><span>${esc(t('settings.aperture'))}</span><input type="number" min="20" max="600" data-input="custom-aperture" value="${c.aperture}"></label>
        <label class="field"><span>${esc(t('settings.focal'))}</span><input type="number" min="100" max="5000" data-input="custom-focal" value="${c.focalLength}"></label>
        <label class="field"><span>${esc(t('settings.eyepieces'))}</span><input type="text" data-input="custom-eyepieces" value="${esc(c.eyepieces.join(', '))}"></label>
      </div>
    </section>

    <section class="setting">
      <h3>${esc(t('settings.hours'))}</h3>
      <label class="field block"><span>${esc(t('settings.until'))}</span><select data-input="until">${until}</select></label>
      <p class="hint">${esc(t('settings.untilHint'))}</p>
    </section>

    <section class="setting">
      <h3>${ICONS.mail} ${esc(t('settings.mail.title'))}</h3>
      ${mailSection(app, status)}
      <h4 class="setting-sub">${esc(t('settings.reminders'))}</h4>
      ${reminderList}
    </section>

    <section class="setting about">
      <h3>${esc(t('settings.about'))}</h3>
      <p>${t('settings.aboutSources')}</p>
      <p class="muted small">${esc(t('settings.privacy'))}</p>
    </section>`;
}

/**
 * @param {object} app
 * @param {{focus?:'email'}} [options] 'email': panel e-posta alanına kaydırılır (hatırlatıcıdan gelindiğinde)
 */
export function openSettingsSheet(app, { focus = null } = {}) {
  const body = openSheet(view(app), { className: 'settings-sheet' });
  const sheet = body.parentElement;
  const rerender = (status = '') => updateSheet(view(app, status));
  const setStatus = (text) => {
    const el = sheet.querySelector('[data-mail-status]');
    if (el) el.textContent = text;
  };
  if (focus === 'email') {
    const target = sheet.querySelector('[data-input="notify-email"]') || sheet.querySelector('[data-mail-status]');
    if (target) {
      target.scrollIntoView({ block: 'center' });
      if (target.focus) target.focus({ preventScroll: true });
    }
  }

  // Ağ isteği sürerken düğmeye tekrar basılmasın.
  const busy = async (el, fn) => {
    if (el.disabled) return;
    el.disabled = true;
    try {
      await fn();
    } catch (err) {
      setStatus(t('settings.mail.error', { error: err.message }));
    } finally {
      el.disabled = false;
    }
  };

  delegate(sheet, 'click', {
    'delete-location': (el) => {
      const loc = app.prefs.locations.find((l) => l.id === el.dataset.id);
      if (loc && confirm(t('settings.locDeleteConfirm', { name: loc.name }))) {
        app.deleteLocation(loc.id);
        rerender();
      }
    },
    'remove-reminder': (el) => {
      app.toggleReminder(el.dataset.id, false);
      rerender();
    },
    'mail-subscribe': (el) => busy(el, async () => {
      const email = app.prefs.notify.email;
      if (!email) {
        setStatus(t('settings.mail.needEmail'));
        return;
      }
      if (!app.location) {
        setStatus(t('settings.mail.needLocation'));
        return;
      }
      await app.subscribeEmail(email);
      setStatus(t('settings.mail.sent'));
    }),
    'mail-update': (el) => busy(el, async () => {
      await app.syncSubscription({ fromCurrent: true });
      setStatus(t('settings.mail.saved'));
    }),
    'mail-unsubscribe': (el) => busy(el, async () => {
      await app.unsubscribeEmail();
      rerender(t('settings.mail.unsubscribed'));
    }),
  });

  sheet.addEventListener('change', (event) => {
    const input = event.target.dataset.input;
    const value = event.target.value;
    if (input === 'lang') {
      app.setLanguage(value).then(() => rerender());
      return;
    }
    if (input === 'loc-bortle') app.updateLocation(event.target.dataset.id, { bortle: Number(value) });
    if (input === 'equipment') {
      app.updatePrefs({ equipmentId: value });
      sheet.querySelector('.custom-eq').classList.toggle('hidden', value !== 'custom');
    }
    if (input === 'until') app.updatePrefs({ untilHour: value === '' ? null : Number(value) });
    if (input?.startsWith('custom-')) {
      const eyepieces = sheet.querySelector('[data-input="custom-eyepieces"]').value
        .split(/[,;\s]+/).map(Number).filter((v) => v > 0);
      app.updatePrefs({
        customEquipment: {
          aperture: Number(sheet.querySelector('[data-input="custom-aperture"]').value) || 150,
          focalLength: Number(sheet.querySelector('[data-input="custom-focal"]').value) || 750,
          eyepieces: eyepieces.length ? eyepieces : [25, 10],
        },
      });
    }
  });

  sheet.addEventListener('input', (event) => {
    const input = event.target.dataset.input;
    if (!input || !input.startsWith('notify-')) return;
    const notify = { ...app.prefs.notify };
    if (input === 'notify-name') notify.name = event.target.value;
    if (input === 'notify-email') notify.email = event.target.value.trim();
    if (input === 'notify-aurora') notify.aurora = event.target.value;
    if (input === 'notify-threshold') {
      notify.threshold = Number(event.target.value);
      sheet.querySelector('[data-threshold-label]').textContent = notify.threshold;
    }
    app.updatePrefs({ notify }, { recompute: false });
  });
}
