/**
 * template.js — E-posta metnini (düz metin + HTML) üretir. Dil, çağırmadan önce
 * setLang() ile seçilmiş olmalı (run.mjs her abone için ayarlar).
 */

import { bodyName } from '../core/astro.js';
import { compassPoint } from '../core/directions.js';
import { formatDate, formatTime, formatPercent } from '../core/format.js';
import { statusLabel } from '../core/scoring.js';
import { t, getLang } from '../core/i18n.js';
import { formatKp, auroraText } from '../core/aurora.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Sitedeki pastel durum renkleri; e-posta açık zeminli olduğu için biraz koyulaştırılmış. */
const STATUS_COLOR = { good: '#5fa883', ok: '#c9a24b', bad: '#c97373', none: '#8d8b9c' };

function targetName(r) {
  return r.target.name || (r.target.body ? bodyName(r.target.body) : r.target.code);
}

function targetLine(r, tz) {
  const where = `${compassPoint(r.best.az).name} ${Math.round(r.best.alt)}°`;
  return `${targetName(r)} — ${formatTime(r.best.time, tz)}, ${where}${r.photo ? ` (${t('mail.photo')})` : ''}`;
}

/** Siteye derin bağlantı: e-postadaki düğme siteyi doğrudan o konum, gece ve dille açar. */
/** Tek tıkla abonelikten çıkma bağlantısı (site, sunucuya sorup sonucu gösterir). */
export function unsubscribeLink(siteUrl, sub) {
  return sub.token ? `${siteUrl.replace(/\/?$/, '/')}?unsubscribe=${encodeURIComponent(sub.token)}` : null;
}

export function siteLink(siteUrl, sub, key) {
  const q = new URLSearchParams({ lat: sub.lat, lon: sub.lon, name: sub.place || sub.name || '', bortle: sub.bortle ?? 6, date: key, lang: getLang() });
  return `${siteUrl.replace(/\/?$/, '/')}?${q}`;
}

/**
 * @param {object} p
 * @param {object} p.sub abone kaydı
 * @param {object} p.night evaluateNight() çıktısı
 * @param {Array<object>} p.picks topPicks() çıktısı
 * @param {Array<object>} p.events bu geceki önemli olaylar
 * @param {Array<object>} [p.reminders] abonenin hatırlatıcı kurduğu, bu geceki olaylar
 * @param {boolean} p.great skor eşiği aştı mı
 * @param {object|null} [p.aurora] auroraForNight() çıktısı; verilirse e-posta kutup ışığı uyarısıyla başlar
 * @param {string} p.link
 * @param {string|null} [p.unsubscribe] abonelikten çıkma bağlantısı
 * @returns {{subject:string, text:string, html:string}}
 */
export function buildMessage({ sub, night, picks, events, reminders = [], great, aurora = null, link, unsubscribe = null }) {
  const tz = night.timeZone;
  const score = night.overall ? night.overall.score : 0;
  const s = night.summary;
  const w = night.window;

  // Hatırlatılan olaylar "önemli olaylar" listesinde iki kez görünmesin.
  const reminded = new Set(reminders.map((e) => e.id));
  const otherEvents = events.filter((e) => !reminded.has(e.id));

  const auroraInfo = aurora ? auroraText(aurora, night) : null;

  let subject;
  if (auroraInfo) subject = t('mail.subjectAurora', { kp: formatKp(aurora.maxKp), level: auroraInfo.level });
  else if (reminders.length) subject = t('mail.subjectReminder', { event: reminders[0].title, score });
  else if (great) subject = t('mail.subjectGreat', { score });
  else subject = t('mail.subjectEvent', { event: otherEvents[0] ? otherEvents[0].title : '', score });

  const conditions = s
    ? [s.cloudText, `${Math.round(s.temp)}°C`, t('tonight.wind', { wind: Math.round(s.wind) }), t('tonight.moonPct', { pct: formatPercent(night.moon.illumination) })].join(' · ')
    : t('tonight.noWeather');
  const best = night.overall
    ? t('mail.bestHours', {
      from: formatTime(night.overall.start, tz),
      to: formatTime(night.overall.end > w.sunrise ? w.sunrise : night.overall.end, tz),
      darkFrom: formatTime(w.darkStart, tz),
      darkTo: formatTime(w.darkEnd, tz),
    })
    : '';
  const place = sub.place || t('mail.yourPlace');

  // --- Düz metin -------------------------------------------------------------------
  const lines = [];
  if (auroraInfo) lines.push(`${t('aurora.title')}: ${auroraInfo.level}`, ...auroraInfo.lines, '');
  for (const e of reminders) lines.push(`${t('mail.reminder')}: ${e.title}`, e.text, '');
  lines.push(`${place} · ${formatDate(w.sunset, tz)}`, `${statusLabel(night.status)} — ${score}/100`, night.headline, conditions, best);
  if (picks.length) {
    lines.push('', `${t('mail.lookTonight')}:`);
    for (const r of picks) lines.push(`- ${targetLine(r, tz)}`);
  }
  if (otherEvents.length) {
    lines.push('', `${t('mail.events')}:`);
    for (const e of otherEvents) lines.push(`- ${e.title}`);
  }
  lines.push('', link);
  if (unsubscribe) lines.push('', `${t('mail.unsubscribe')}: ${unsubscribe}`);
  const text = lines.filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');

  // --- HTML ----------------------------------------------------------------------
  const color = STATUS_COLOR[night.status];
  const muted = 'color:#6b6879';
  const section = (title, body) => `<h3 style="font-size:14px;font-weight:600;margin:20px 0 8px;color:#2b2a35">${esc(title)}</h3>${body}`;
  const list = (items) => `<ul style="padding-left:18px;margin:0;font-size:14px;line-height:1.7;color:#2b2a35">${items.join('')}</ul>`;

  const auroraHtml = auroraInfo ? `
      <div style="background:#eef6f1;border-left:3px solid #5fa883;border-radius:12px;padding:14px 16px;margin:0 0 18px">
        <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;${muted}">${esc(t('aurora.title'))}</div>
        <div style="font-size:17px;font-weight:600;margin:4px 0 6px;color:#2b2a35">Kp ${esc(formatKp(aurora.maxKp))} · ${esc(auroraInfo.level)}</div>
        ${auroraInfo.lines.map((l) => `<div style="font-size:14px;line-height:1.55;color:#45434f;margin-top:4px">${esc(l)}</div>`).join('')}
      </div>` : '';

  const reminderHtml = reminders.map((e) => `
      <div style="background:#f1f0fb;border-radius:12px;padding:14px 16px;margin:0 0 18px">
        <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;${muted}">${esc(t('mail.reminder'))}</div>
        <div style="font-size:17px;font-weight:600;margin:4px 0 6px;color:#2b2a35">${esc(e.title)}</div>
        <div style="font-size:14px;line-height:1.55;color:#45434f">${esc(e.text)}</div>
      </div>`).join('');

  const html = `<!doctype html><html lang="${getLang()}"><body style="margin:0;background:#f6f5fa;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#2b2a35">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#ffffff;border:1px solid #e6e4ef;border-radius:16px;padding:22px">
      ${auroraHtml}${reminderHtml}
      <div style="font-size:12px;letter-spacing:.06em;text-transform:uppercase;${muted}">${esc(place)} · ${esc(formatDate(w.sunset, tz))}</div>
      <table role="presentation" style="margin:12px 0;border-collapse:collapse"><tr>
        <td style="width:58px;height:58px;border-radius:50%;border:3px solid ${color};font-size:22px;font-weight:600;text-align:center;vertical-align:middle">${score}</td>
        <td style="padding-left:14px">
          <div style="font-size:20px;font-weight:600;color:${color}">${esc(statusLabel(night.status))}</div>
          <div style="font-size:15px">${esc(night.headline)}</div>
        </td>
      </tr></table>
      <p style="${muted};font-size:14px;margin:0 0 6px">${esc(conditions)}</p>
      ${best ? `<p style="${muted};font-size:14px;margin:0">${esc(best)}</p>` : ''}
      ${picks.length ? section(t('mail.lookTonight'), list(picks.map((r) => `<li>${esc(targetLine(r, tz))}</li>`))) : ''}
      ${otherEvents.length ? section(t('mail.events'), list(otherEvents.map((e) => `<li><strong>${esc(e.title)}</strong> — ${esc(e.text)}</li>`))) : ''}
      <p style="margin:22px 0 0"><a href="${esc(link)}" style="display:inline-block;background:#b8bdf2;color:#1c1d2a;text-decoration:none;padding:11px 20px;border-radius:999px;font-weight:600">${esc(t('mail.cta'))}</a></p>
    </div>
    <p style="${muted};font-size:12px;text-align:center;margin-top:14px">${esc(t('mail.footer', { threshold: sub.threshold ?? 75 }))}${unsubscribe ? ` · <a href="${esc(unsubscribe)}" style="color:#6b6879">${esc(t('mail.unsubscribe'))}</a>` : ''}</p>
  </div></body></html>`;

  return { subject, text, html };
}
