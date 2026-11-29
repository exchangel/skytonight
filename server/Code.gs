/**
 * SkyTonight subscription server — Google Apps Script bound to a Google Sheet.
 *
 * Free, no credit card, no domain. The sheet holds one row per subscriber; the site
 * talks to this script, and the daily GitHub Action reads the confirmed rows.
 *
 * Setup (see README):
 *   1. Create a Google Sheet, open Extensions → Apps Script, paste this file.
 *   2. Project Settings → Script properties:
 *        SITE_URL   public URL of the site, e.g. https://you.github.io/skytonight/
 *        ADMIN_KEY  long random string; the GitHub Action uses it to read the list
 *   3. Deploy → New deployment → Web app, execute as "Me", access "Anyone".
 *
 * All requests are POST with a JSON body sent as text/plain (no CORS preflight):
 *   { action: 'subscribe', email, settings }   → sends a confirmation email
 *   { action: 'confirm', token }               → activates, returns { token, settings }
 *   { action: 'update', token, settings }      → changes settings / reminders
 *   { action: 'unsubscribe', token }           → deletes the row
 *   { action: 'list', key }                    → confirmed subscribers (for the Action)
 */

const SHEET = 'subscribers';
const COLUMNS = ['email', 'token', 'confirmed', 'settings', 'pendingToken', 'pendingSettings', 'updated'];
const SETTING_KEYS = ['name', 'place', 'lat', 'lon', 'bortle', 'equipment', 'threshold', 'until', 'lang', 'remind', 'aurora'];

const MESSAGES = {
  en: { subject: 'Confirm your SkyTonight emails', body: 'Click the link below to start getting SkyTonight emails on good observing nights and for the events you set reminders for:', ignore: 'If you did not ask for this, just ignore this email.' },
  de: { subject: 'Bestätige deine SkyTonight-E-Mails', body: 'Klick auf den Link unten, um SkyTonight-E-Mails in guten Beobachtungsnächten und zu deinen Erinnerungen zu erhalten:', ignore: 'Wenn du das nicht angefordert hast, ignoriere diese E-Mail einfach.' },
  tr: { subject: 'SkyTonight e-postalarını onayla', body: 'İyi gözlem gecelerinde ve hatırlatıcı kurduğun olaylarda SkyTonight e-postası almak için aşağıdaki bağlantıya tıkla:', ignore: 'Bunu sen istemediysen bu e-postayı yok sayabilirsin.' },
};

function doPost(e) {
  let req;
  try {
    req = JSON.parse(e.postData.contents);
  } catch (err) {
    return reply({ ok: false, error: 'bad-json' });
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const handler = { subscribe, confirm, update, unsubscribe, list }[req.action];
    return reply(handler ? handler(req) : { ok: false, error: 'unknown-action' });
  } catch (err) {
    return reply({ ok: false, error: String(err.message || err) });
  } finally {
    lock.releaseLock();
  }
}

function doGet() {
  return ContentService.createTextOutput('SkyTonight subscription server is running.');
}

// --- Actions ---------------------------------------------------------------------

function subscribe(req) {
  const email = String(req.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ok: false, error: 'bad-email' };
  const settings = cleanSettings(req.settings);
  const rows = readRows();
  let row = rows.find((r) => r.email === email);
  if (!row) {
    row = { email, token: '', confirmed: false, settings: '{}' };
    rows.push(row);
  }
  // Changes only take effect after the owner of the address clicks the link,
  // so nobody can change or start emails for someone else's address.
  row.pendingToken = newToken();
  row.pendingSettings = JSON.stringify(settings);
  row.updated = new Date().toISOString();
  writeRows(rows);

  const lang = MESSAGES[settings.lang] ? settings.lang : 'en';
  const m = MESSAGES[lang];
  const link = siteUrl() + '?confirm=' + row.pendingToken;
  MailApp.sendEmail({ to: email, subject: m.subject, body: m.body + '\n\n' + link + '\n\n' + m.ignore, name: 'SkyTonight' });
  return { ok: true };
}

function confirm(req) {
  const rows = readRows();
  const row = rows.find((r) => r.pendingToken && r.pendingToken === req.token);
  if (!row) return { ok: false, error: 'invalid-token' };
  row.token = row.pendingToken;
  row.settings = row.pendingSettings;
  row.confirmed = true;
  row.pendingToken = '';
  row.pendingSettings = '';
  row.updated = new Date().toISOString();
  writeRows(rows);
  return { ok: true, token: row.token, email: row.email, settings: JSON.parse(row.settings) };
}

function update(req) {
  const rows = readRows();
  const row = rows.find((r) => r.confirmed && r.token === req.token);
  if (!row) return { ok: false, error: 'invalid-token' };
  row.settings = JSON.stringify(cleanSettings(req.settings));
  row.updated = new Date().toISOString();
  writeRows(rows);
  return { ok: true };
}

function unsubscribe(req) {
  const rows = readRows();
  const kept = rows.filter((r) => !(r.token && r.token === req.token));
  if (kept.length === rows.length) return { ok: false, error: 'invalid-token' };
  writeRows(kept);
  return { ok: true };
}

function list(req) {
  const key = PropertiesService.getScriptProperties().getProperty('ADMIN_KEY');
  if (!key || req.key !== key) return { ok: false, error: 'forbidden' };
  const subscribers = readRows()
    .filter((r) => r.confirmed)
    .map((r) => Object.assign({}, JSON.parse(r.settings || '{}'), { email: r.email, token: r.token }));
  return { ok: true, subscribers };
}

// --- Helpers ---------------------------------------------------------------------

function cleanSettings(s) {
  const out = {};
  s = s || {};
  for (const k of SETTING_KEYS) if (s[k] !== undefined) out[k] = s[k];
  out.lat = Number(out.lat);
  out.lon = Number(out.lon);
  if (!isFinite(out.lat) || !isFinite(out.lon) || Math.abs(out.lat) > 90 || Math.abs(out.lon) > 180) throw new Error('bad-location');
  out.name = String(out.name || '').slice(0, 40);
  out.place = String(out.place || '').slice(0, 60);
  out.remind = Array.isArray(out.remind) ? out.remind.map(String).slice(0, 50) : [];
  out.aurora = ['eye', 'camera', 'off'].indexOf(out.aurora) >= 0 ? out.aurora : 'eye';
  return out;
}

function siteUrl() {
  const url = PropertiesService.getScriptProperties().getProperty('SITE_URL');
  if (!url) throw new Error('SITE_URL script property is not set');
  return url.replace(/\/?$/, '/');
}

function newToken() {
  return Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
}

function sheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let sh = ss.getSheetByName(SHEET);
  if (!sh) {
    sh = ss.insertSheet(SHEET);
    sh.appendRow(COLUMNS);
  }
  return sh;
}

function readRows() {
  const values = sheet().getDataRange().getValues();
  return values.slice(1).map((v) => {
    const r = {};
    COLUMNS.forEach((c, i) => { r[c] = v[i]; });
    r.confirmed = r.confirmed === true || r.confirmed === 'TRUE';
    return r;
  });
}

function writeRows(rows) {
  const sh = sheet();
  sh.getRange(2, 1, Math.max(sh.getLastRow() - 1, 1), COLUMNS.length).clearContent();
  if (rows.length) sh.getRange(2, 1, rows.length, COLUMNS.length).setValues(rows.map((r) => COLUMNS.map((c) => (r[c] === undefined ? '' : r[c]))));
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
