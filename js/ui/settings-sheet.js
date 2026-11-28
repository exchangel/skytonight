/**
 * settings-sheet.js — Ayarlar: dil, kayıtlı konumlar, ekipman, gözlem saatleri, e-posta.
 *
 * E-posta hakkında: Site bir sunucu kullanmadığı için e-posta ayarları tarayıcıda değil,
 * GitHub deposundaki gizli bir değişkende (Secret) tutulur. Bu panel o değişkene
 * yapıştırılacak satırı hazırlar; olaylarda işaretlenen hatırlatıcılar da bu satıra girer.
 */

import { esc, delegate, toast } from './dom.js';
import { ICONS } from './icons.js';
import { openSheet, updateSheet } from './sheet.js';
import { bortleOptions } from './location-sheet.js';
import { EQUIPMENT_PRESETS } from '../../core/equipment.js';
import { LANGUAGES, getLang, t } from '../../core/i18n.js';
import { formatDayMonth } from '../../core/format.js';

const UNTIL_HOURS = [null, 22, 23, 0, 1, 2, 3, 4];

/** Yalnızca henüz gerçekleşmemiş hatırlatıcılar satıra girer. */
export function activeReminders(prefs, now = Date.now()) {
  return prefs.reminders.filter((r) => new Date(r.time).getTime() > now - 12 * 3600e3);
}

/** GitHub Secret'a (NOTIFY_SUBSCRIBERS) yapıştırılacak abone satırı. */
export function subscriberEntry(app) {
  const p = app.prefs;
  const loc = app.location;
  const n = p.notify;
  const entry = {
    name: n.name || t('settings.mail.defaultName'),
    place: loc ? loc.name : '',
    lat: loc ? loc.lat : 0,
    lon: loc ? loc.lon : 0,
    bortle: loc ? loc.bortle : 5,
    equipment: p.equipmentId === 'custom' ? 'omegon130' : p.equipmentId,
    threshold: Number(n.threshold),
    until: p.untilHour,
    lang: getLang(),
    email: n.email || '',
  };
  const remind = activeReminders(p).map((r) => r.id);
  if (remind.length) entry.remind = remind;
  return JSON.stringify(entry);
}

function view(app) {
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
      <p class="hint">${esc(t('settings.mail.intro'))}</p>
      <label class="field block"><span>${esc(t('settings.mail.name'))}</span><input type="text" data-input="notify-name" value="${esc(p.notify.name)}" maxlength="30"></label>
      <label class="field block"><span>${esc(t('settings.mail.email'))}</span><input type="email" data-input="notify-email" value="${esc(p.notify.email)}" autocomplete="email"></label>
      <label class="field block"><span>${t('settings.mail.threshold', { value: `<strong data-threshold-label>${p.notify.threshold}</strong>` })}</span>
        <input type="range" min="50" max="95" step="5" data-input="notify-threshold" value="${p.notify.threshold}"></label>
      <p class="hint">${esc(t('settings.mail.thresholdHint'))}</p>

      <h4 class="setting-sub">${esc(t('settings.reminders'))}</h4>
      ${reminderList}

      <h4 class="setting-sub">${esc(t('settings.mail.lineTitle'))}</h4>
      <ol class="steps">
        <li>${esc(t('settings.mail.step1'))}</li>
        <li>${t('settings.mail.step2')}</li>
        <li>${esc(t('settings.mail.step3'))}</li>
      </ol>
      <pre class="code" data-subscriber>${esc(subscriberEntry(app))}</pre>
      <button class="btn btn-primary" data-action="copy-subscriber">${ICONS.copy}<span>${esc(t('settings.mail.copy'))}</span></button>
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
  if (focus === 'email') {
    const input = sheet.querySelector('[data-input="notify-email"]');
    input.scrollIntoView({ block: 'center' });
    input.focus({ preventScroll: true });
  }
  const rerender = () => updateSheet(view(app));
  const refreshSubscriber = () => {
    const pre = sheet.querySelector('[data-subscriber]');
    if (pre) pre.textContent = subscriberEntry(app);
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
    'copy-subscriber': async () => {
      if (!app.prefs.notify.email) {
        toast(t('settings.mail.needEmail'));
        sheet.querySelector('[data-input="notify-email"]')?.focus();
        return;
      }
      try {
        await navigator.clipboard.writeText(subscriberEntry(app));
        toast(t('settings.mail.copied'));
      } catch {
        toast(t('settings.mail.copyFailed'));
      }
    },
  });

  sheet.addEventListener('change', (event) => {
    const input = event.target.dataset.input;
    const value = event.target.value;
    if (input === 'lang') {
      app.setLanguage(value).then(rerender);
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
    refreshSubscriber();
  });

  sheet.addEventListener('input', (event) => {
    const input = event.target.dataset.input;
    if (!input || !input.startsWith('notify-')) return;
    const notify = { ...app.prefs.notify };
    if (input === 'notify-name') notify.name = event.target.value;
    if (input === 'notify-email') notify.email = event.target.value.trim();
    if (input === 'notify-threshold') {
      notify.threshold = Number(event.target.value);
      sheet.querySelector('[data-threshold-label]').textContent = notify.threshold;
    }
    app.updatePrefs({ notify }, { recompute: false });
    refreshSubscriber();
  });
}
