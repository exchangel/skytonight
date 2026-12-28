/**
 * uygulamanın giriş noktası ve kontrol merkezi.
 *
 * akış:
 *   açılış → tercihler + veri dosyaları yüklenir → konum belirlenir (URL > kayıtlı > yok)
 *   → hava tahmini çekilir → compute(): gece, hafta, hedefler, olaylar hesaplanır
 *   → render(): ekran çizilir.
 * kullanıcı bir şey değiştirdiğinde (gece, ekipman, filtre...) yalnızca gereken kısım
 * yeniden hesaplanır ve ekran tekrar çizilir. 5 dakikada bir "şimdi" konumları tazelenir,
 * 30 dakikada bir hava tahmini yeniden çekilir.
 *
 * dil: önce kayıtlı tercih, yoksa tarayıcının dili (tr/de/en, diğerleri için ingilizce).
 */

import { loadPrefs, savePrefs, makeId } from './state.js';
import { loadData } from './data.js';
import { pageOf } from './pages.js';
import { $, esc, delegate, toast } from './ui/dom.js';
import { ICONS } from './ui/icons.js';
import { renderTonightCard } from './ui/tonight-card.js';
import { renderTimeline } from './ui/timeline.js';
import { renderWeekStrip } from './ui/week-strip.js';
import { renderPicks, renderObjectList, PAGE_SIZE } from './ui/object-list.js';
import { renderObjectDetail } from './ui/object-detail.js';
import { renderEvents, EVENTS_SHOWN } from './ui/events-list.js';
import { openSheet, updateSheet } from './ui/sheet.js';
import { openLocationSheet } from './ui/location-sheet.js';
import { openSettingsSheet } from './ui/settings-sheet.js';
import { setLang, getLang, detectLang, normalizeLang, t } from '../core/i18n.js';
import * as subscription from './services/subscription.js';
import { activeReminders } from './ui/settings-sheet.js';
import { fetchWeather } from '../core/weather.js';
import { evaluateWeek, evaluateNight } from '../core/night.js';
import { buildTargets, evaluateTargets } from '../core/objects.js';
import { upcomingEvents } from '../core/events.js';
import { resolveEquipment } from '../core/equipment.js';
import { currentNightKey, addDaysToKey, daysBetweenKeys } from '../core/format.js';
import { fetchKpForecast, auroraForNight } from '../core/aurora.js';

const WEATHER_MAX_AGE = 30 * 60e3;
const TICK_INTERVAL = 5 * 60e3;

const els = {
  banner: $('#banner'),
  tonight: $('#tonight'),
  timeline: $('#timeline'),
  week: $('#week'),
  picks: $('#picks'),
  objects: $('#objects'),
  events: $('#events'),
  locationLabel: $('#location-label'),
};

/** uygulamanın bütün çalışma durumu tek nesnede. */
const state = {
  prefs: loadPrefs(),
  data: null,
  targets: [],
  location: null, // { id?, name, lat, lon, elevation, bortle, timezone }
  weather: null,
  weatherKey: null,
  weatherAt: 0,
  weatherError: null,
  kp: null, // NOAA kp tahmini; alınamazsa kutup ışığı satırı gösterilmez
  kpAt: 0,
  aurora: null,
  timeZone: null,
  todayKey: null,
  selectedKey: null,
  week: [],
  night: null,
  equipment: null,
  results: [],
  events: [],
  eventsKey: null,
  listLimit: PAGE_SIZE,
  eventLimit: EVENTS_SHOWN,
  openObjectId: null,
  detailTab: 'how',
};

// ---------------------------------------------------------------------------
// tercihler ve konum yönetimi (panellere "app" nesnesi olarak açılır)
// ---------------------------------------------------------------------------

const app = {
  get prefs() { return state.prefs; },
  get location() { return state.location; },
  get timeZone() { return state.timeZone || undefined; },

  /** dili değiştirir: veri çevirisini yükler, her şeyi yeniden hesaplar ve çizer. */
  async setLanguage(lang) {
    state.prefs.lang = normalizeLang(lang);
    savePrefs(state.prefs);
    await applyLanguage();
  },

  /** olay için e-posta hatırlatıcısını açar/kapatır. `on` verilmezse tersine çevirir. */
  toggleReminder(id, on) {
    const list = state.prefs.reminders;
    const has = list.some((r) => r.id === id);
    const want = on ?? !has;
    if (want && !has) {
      const e = state.events.find((x) => x.id === id);
      if (!e) return false;
      state.prefs.reminders = [...list, { id, time: e.time.toISOString(), title: e.title }];
    } else if (!want && has) {
      state.prefs.reminders = list.filter((r) => r.id !== id);
    }
    savePrefs(state.prefs);
    if (state.location && state.week.length) renderEventsSection();
    // aboneysen hatırlatıcı listesi sunucuya da gider; hata olursa sessizce kalır, sonra yeniden denenir.
    if (state.prefs.subscription.token) app.syncSubscription().catch((err) => console.warn('Reminder sync failed:', err));
    return want;
  },

  /** abonelik sunucusuna gönderilecek ayarlar: o anki konum, ekipman, saat, dil ve hatırlatıcılar. */
  currentMailSettings() {
    const p = state.prefs;
    const loc = state.location;
    return {
      name: p.notify.name,
      place: loc.name,
      lat: loc.lat,
      lon: loc.lon,
      bortle: loc.bortle,
      equipment: p.equipmentId === 'custom' ? 'omegon130' : p.equipmentId,
      threshold: Number(p.notify.threshold),
      until: p.untilHour,
      lang: getLang(),
      remind: activeReminders(p).map((r) => r.id),
      aurora: p.notify.aurora,
    };
  },

  async subscribeEmail(email) {
    await subscription.subscribe(email, app.currentMailSettings());
  },

  /**
   * sunucudaki ayarları günceller. varsayılan olarak abone olunan konum korunur ve yalnızca
   * eşik, dil ve hatırlatıcılar yenilenir; `fromCurrent` ile şu an seçili olan her şey gönderilir.
   */
  async syncSubscription({ fromCurrent = false } = {}) {
    const sub = state.prefs.subscription;
    if (!sub.token) return;
    const settings = fromCurrent && state.location
      ? app.currentMailSettings()
      : { ...sub.settings, threshold: Number(state.prefs.notify.threshold), aurora: state.prefs.notify.aurora, lang: getLang(), remind: activeReminders(state.prefs).map((r) => r.id) };
    await subscription.update(sub.token, settings);
    state.prefs.subscription = { ...sub, settings };
    savePrefs(state.prefs);
  },

  async unsubscribeEmail() {
    const { token } = state.prefs.subscription;
    if (token) await subscription.unsubscribe(token);
    state.prefs.subscription = { token: '', email: '', settings: null };
    savePrefs(state.prefs);
  },

  updatePrefs(patch, { recompute = true } = {}) {
    state.prefs = { ...state.prefs, ...patch };
    savePrefs(state.prefs);
    if ('theme' in patch) applyTheme();
    if (recompute && state.location) {
      computeAll();
      render();
    }
  },

  /** yeni bir konumu kullan (ve istenirse kaydet). */
  useLocation(loc, { save }) {
    let location = { ...loc };
    if (save) {
      location = { id: makeId(), ...loc };
      state.prefs.locations = [...state.prefs.locations, location];
      state.prefs.activeLocationId = location.id;
      savePrefs(state.prefs);
      toast(t('app.saved', { name: loc.name }));
    }
    setLocation(location);
  },

  selectSavedLocation(id) {
    const loc = state.prefs.locations.find((l) => l.id === id);
    if (!loc) return;
    state.prefs.activeLocationId = id;
    savePrefs(state.prefs);
    setLocation(loc);
  },

  updateLocation(id, patch) {
    state.prefs.locations = state.prefs.locations.map((l) => (l.id === id ? { ...l, ...patch } : l));
    savePrefs(state.prefs);
    if (state.location && state.location.id === id) setLocation({ ...state.location, ...patch });
  },

  deleteLocation(id) {
    state.prefs.locations = state.prefs.locations.filter((l) => l.id !== id);
    if (state.prefs.activeLocationId === id) state.prefs.activeLocationId = null;
    savePrefs(state.prefs);
    renderLocationLabel();
  },
};

function setLocation(location) {
  const moved = !state.location || state.location.lat !== location.lat || state.location.lon !== location.lon;
  state.location = location;
  if (moved) {
    state.selectedKey = null;
    state.eventsKey = null;
  }
  refresh();
}

/** E-postadaki bağlantı gibi URL'lerden gelen konum: ?lat=..&lon=..&name=..&bortle=..&date=.. */
function locationFromUrl() {
  const q = new URLSearchParams(window.location.search);
  const lat = Number(q.get('lat'));
  const lon = Number(q.get('lon'));
  if (!q.has('lat') || !q.has('lon') || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const saved = state.prefs.locations.find((l) => Math.abs(l.lat - lat) < 0.01 && Math.abs(l.lon - lon) < 0.01);
  if (saved) return saved;
  const bortle = Math.min(9, Math.max(1, Number(q.get('bortle')) || 6));
  return { name: (q.get('name') || `${lat.toFixed(2)}, ${lon.toFixed(2)}`).slice(0, 40), lat, lon, elevation: 0, bortle, timezone: null };
}

// ---------------------------------------------------------------------------
// hesaplama
// ---------------------------------------------------------------------------

async function refresh({ force = false } = {}) {
  if (!state.location) {
    renderWelcome();
    return;
  }
  renderLocationLabel();
  const key = `${state.location.lat},${state.location.lon}`;
  const stale = Date.now() - state.weatherAt > WEATHER_MAX_AGE;
  // kp konumdan bağımsız: tek istek, hava ile paralel; hata siteyi bozmaz.
  const kpRequest = force || Date.now() - state.kpAt > WEATHER_MAX_AGE
    ? fetchKpForecast()
      .then((series) => { state.kp = series; state.kpAt = Date.now(); })
      .catch((err) => console.warn('Kp tahmini alınamadı:', err))
    : null;
  if (force || state.weatherKey !== key || stale) {
    document.body.classList.add('loading');
    try {
      state.weather = await fetchWeather(state.location.lat, state.location.lon);
      state.weatherKey = key;
      state.weatherAt = Date.now();
      state.weatherError = null;
    } catch (err) {
      console.warn('Hava tahmini alınamadı:', err);
      state.weatherError = err;
      if (state.weatherKey !== key) state.weather = null;
    } finally {
      document.body.classList.remove('loading');
    }
  }
  await kpRequest;
  computeAll();
  render();
}

function computeAll() {
  const loc = state.location;
  const tz = (state.weather && state.weather.timezone) || loc.timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
  state.timeZone = tz;
  state.todayKey = currentNightKey(new Date(), tz);

  // seçili gece bugün ile 6 gün sonrası arasında olmalı.
  const lastKey = addDaysToKey(state.todayKey, 6);
  if (!state.selectedKey || daysBetweenKeys(state.todayKey, state.selectedKey) < 0 || daysBetweenKeys(state.selectedKey, lastKey) < 0) {
    state.selectedKey = state.todayKey;
  }

  const common = {
    location: loc,
    timeZone: tz,
    weather: state.weather,
    bortle: loc.bortle,
    untilHour: state.prefs.untilHour,
    todayKey: state.todayKey,
  };
  state.week = evaluateWeek({ startKey: state.todayKey, days: 7, ...common });
  state.night = state.week.find((n) => n.key === state.selectedKey) || evaluateNight({ key: state.selectedKey, ...common });
  computeTargets();

  // bu gece için yalnızca kalan saatler; ileriki geceler için bütün gece (veri 3 gün ileriyi kapsar).
  state.aurora = auroraForNight({
    series: state.kp, window: state.night.window, lat: loc.lat, lon: loc.lon,
    now: state.night.key === state.todayKey ? new Date() : null,
  });

  const eventsKey = `${loc.lat},${loc.lon},${state.todayKey}`;
  if (state.eventsKey !== eventsKey) {
    state.events = upcomingEvents({ location: loc, timeZone: tz, startKey: state.todayKey, meteorShowers: state.data.meteorShowers });
    state.eventsKey = eventsKey;
  }
}

function computeTargets() {
  state.equipment = resolveEquipment(state.prefs.equipmentId, state.prefs.customEquipment);
  state.results = evaluateTargets({ night: state.night, targets: state.targets, equipment: state.equipment, now: new Date() });
}

// ---------------------------------------------------------------------------
// çizim
// ---------------------------------------------------------------------------

const conNames = () => state.data.constellations.names;

function render() {
  document.body.classList.remove('welcome');
  renderBanner();
  renderTonightCard(els.tonight, { night: state.night, todayKey: state.todayKey, aurora: state.aurora });
  renderTimeline(els.timeline, state.night);
  renderWeekStrip(els.week, { week: state.week, selectedKey: state.selectedKey, todayKey: state.todayKey });
  renderPicks(els.picks, { results: state.results, tz: state.timeZone, conNames: conNames(), equipmentName: state.equipment.name });
  renderList();
  renderEventsSection();
  if (state.openObjectId) updateSheet(detailHtml());
}

function renderEventsSection() {
  renderEvents(els.events, {
    events: state.events,
    tz: state.timeZone,
    todayKey: state.todayKey,
    reminders: new Set(state.prefs.reminders.map((r) => r.id)),
    limit: state.eventLimit,
  });
}

function renderList() {
  renderObjectList(els.objects, {
    results: state.results,
    filters: state.prefs.list,
    equipmentId: state.prefs.equipmentId,
    limit: state.listLimit,
    tz: state.timeZone,
    conNames: conNames(),
  });
}

function renderLocationLabel() {
  const loc = state.location;
  els.locationLabel.innerHTML = loc
    ? `<span class="loc-name">${esc(loc.name)}</span>${ICONS.chevron}`
    : `${ICONS.pin}<span class="loc-name">${esc(t('loc.choose'))}</span>`;
}

function renderBanner() {
  const parts = [];
  if (state.weatherError) {
    parts.push(`<div class="banner warn">${ICONS.info}<span>${esc(t('app.weatherError'))}</span>
      <button class="btn ghost small" data-action="retry">${esc(t('common.retry'))}</button></div>`);
  }
  if (state.location && !state.location.id) {
    parts.push(`<div class="banner">${ICONS.pin}<span>${esc(t('app.notSaved', { name: state.location.name }))}</span>
      <button class="btn ghost small" data-action="save-temp-location">${esc(t('common.save'))}</button></div>`);
  }
  els.banner.innerHTML = parts.join('');
}

function renderWelcome() {
  document.body.classList.add('welcome');
  renderLocationLabel();
  els.banner.innerHTML = '';
  for (const key of ['timeline', 'week', 'picks', 'objects', 'events']) els[key].innerHTML = '';
  els.tonight.innerHTML = `
    <article class="card welcome-card">
      <h1>${esc(t('welcome.title'))}</h1>
      <p>${t('welcome.text')}</p>
      <div class="row-actions">
        <button class="btn" data-action="open-location">${ICONS.locate}<span>${esc(t('loc.choose'))}</span></button>
      </div>
      <p class="muted small">${esc(t('welcome.privacy'))}</p>
    </article>`;
}

// ---------------------------------------------------------------------------
// cisim detayı
// ---------------------------------------------------------------------------

function detailHtml() {
  const r = state.results.find((x) => x.target.id === state.openObjectId);
  if (!r) return `<p class="empty">${esc(t('app.objectNotFound'))}</p>`;
  return renderObjectDetail(r, {
    night: state.night,
    equipment: state.equipment,
    conNames: conNames(),
    moonResult: state.results.find((x) => x.target.id === 'moon'),
    tab: state.detailTab,
    now: new Date(),
  });
}

function openObject(id) {
  state.openObjectId = id;
  state.detailTab = 'how';
  openSheet(detailHtml(), { className: 'detail-sheet', onClose: () => { state.openObjectId = null; } });
}

// ---------------------------------------------------------------------------
// olaylar (tıklama / değişiklik)
// ---------------------------------------------------------------------------

function bindHandlers() {
  delegate(document.body, 'click', {
    'open-location': () => openLocationSheet(app),
    'open-settings': () => openSettingsSheet(app),
    'toggle-red': () => app.updatePrefs({ theme: state.prefs.theme === 'red' ? 'dark' : 'red' }, { recompute: false }),
    'select-night': (el) => {
      state.selectedKey = el.dataset.key;
      state.night = state.week.find((n) => n.key === state.selectedKey);
      computeTargets();
      render();
      openPage('tonight');
    },
    'open-object': (el) => openObject(el.dataset.id),
    'toggle-reminder': (el) => {
      const on = app.toggleReminder(el.dataset.id);
      if (on && !state.prefs.subscription.token) {
        toast(t('app.reminderNeedsSub'));
        openSettingsSheet(app, { focus: 'email' });
      } else {
        toast(t(on ? 'app.reminderAdded' : 'app.reminderRemoved'));
      }
    },
    'detail-tab': (el) => {
      state.detailTab = el.dataset.tab;
      updateSheet(detailHtml());
    },
    'filter-category': (el) => {
      state.prefs.list = { ...state.prefs.list, category: el.dataset.category };
      state.listLimit = PAGE_SIZE;
      savePrefs(state.prefs);
      renderList();
    },
    'show-more': () => {
      state.listLimit += PAGE_SIZE;
      renderList();
    },
    'more-events': () => {
      state.eventLimit = Infinity;
      renderEventsSection();
    },
    retry: () => refresh({ force: true }),
    'save-temp-location': () => {
      const { name, lat, lon, elevation, bortle, timezone } = state.location;
      app.useLocation({ name, lat, lon, elevation, bortle, timezone }, { save: true });
    },
  });

  delegate(document.body, 'change', {
    'set-equipment': (el) => {
      state.prefs.equipmentId = el.value;
      savePrefs(state.prefs);
      computeTargets();
      render();
    },
    'set-sort': (el) => {
      state.prefs.list = { ...state.prefs.list, sort: el.value };
      savePrefs(state.prefs);
      renderList();
    },
    'toggle-visible': (el) => {
      state.prefs.list = { ...state.prefs.list, onlyVisible: el.checked };
      savePrefs(state.prefs);
      renderList();
    },
  });

  // sayfa uzun süre arka planda kaldıysa geri gelince tazele.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && state.location) tick();
  });
}

/** periyodik tazeleme: hava eskidiyse yeniden çek, değilse sadece "şimdi"ye göre yeniden hesapla. */
function tick() {
  if (!state.location || !state.data) return;
  if (Date.now() - state.weatherAt > WEATHER_MAX_AGE) {
    refresh();
  } else {
    computeAll();
    render();
  }
}

function openPage(page) {
  if (pageOf(window.location.hash) === page) window.scrollTo(0, 0);
  else window.location.hash = page;
}

function showPage() {
  const page = pageOf(window.location.hash);
  document.body.dataset.page = page;
  for (const el of document.querySelectorAll('[data-menu]')) {
    if (el.dataset.menu === page) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
}

function applyTheme() {
  const red = state.prefs.theme === 'red';
  document.documentElement.dataset.theme = red ? 'red' : 'dark';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = red ? '#000000' : '#161c18';
  const toggle = $('[data-action="toggle-red"]');
  if (toggle) toggle.setAttribute('aria-pressed', String(red));
}

/**
 * E-postalardaki bağlantılar: ?confirm=<token> aboneliği onaylar ve bu cihaza anahtarı kaydeder,
 * ?unsubscribe=<token> aboneliği bitirir. işlemden sonra parametre adres çubuğundan silinir.
 */
async function handleMailLinks() {
  const url = new URL(window.location.href);
  const confirmToken = url.searchParams.get('confirm');
  const unsubToken = url.searchParams.get('unsubscribe');
  if (!confirmToken && !unsubToken) return;
  url.searchParams.delete('confirm');
  url.searchParams.delete('unsubscribe');
  window.history.replaceState(null, '', url);
  try {
    if (confirmToken) {
      const res = await subscription.confirm(confirmToken);
      state.prefs.subscription = { token: res.token, email: res.email, settings: res.settings };
      state.prefs.notify = { ...state.prefs.notify, email: res.email };
      savePrefs(state.prefs);
      toast(t('app.confirmed'));
    } else {
      await subscription.unsubscribe(unsubToken);
      if (state.prefs.subscription.token === unsubToken) state.prefs.subscription = { token: '', email: '', settings: null };
      savePrefs(state.prefs);
      toast(t('settings.mail.unsubscribed'));
    }
  } catch (err) {
    toast(confirmToken ? t('app.confirmFailed') : t('settings.mail.error', { error: err.message }));
  }
}

/** index.html'deki sabit metinleri (data-i18n) seçili dile çevirir. */
function applyStaticTexts() {
  document.documentElement.lang = getLang();
  document.title = t('meta.title');
  const desc = document.querySelector('meta[name="description"]');
  if (desc) desc.content = t('meta.description');
  for (const el of document.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n);
  for (const el of document.querySelectorAll('[data-i18n-label]')) {
    const text = t(el.dataset.i18nLabel);
    el.setAttribute('aria-label', text);
    if (el.hasAttribute('title')) el.title = text;
  }
}

/** dil değişince: veri çevirisi yüklenir, hedefler ve olaylar yeniden üretilir. */
async function applyLanguage() {
  setLang(state.prefs.lang);
  applyStaticTexts();
  try {
    state.data = await loadData(getLang());
  } catch (err) {
    toast(err.message);
    return;
  }
  state.targets = buildTargets(state.data);
  state.eventsKey = null;
  // hatırlatıcı başlıkları da yeni dilde görünsün.
  if (state.location) {
    computeAll();
    const titles = new Map(state.events.map((e) => [e.id, e.title]));
    state.prefs.reminders = state.prefs.reminders.map((r) => ({ ...r, title: titles.get(r.id) || r.title }));
    savePrefs(state.prefs);
    render();
  } else {
    renderWelcome();
  }
}

function registerServiceWorker() {
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service worker kaydedilemedi:', err));
  }
}

// ---------------------------------------------------------------------------
// başlangıç
// ---------------------------------------------------------------------------

async function init() {
  // tarihi geçmiş hatırlatıcılar listeyi doldurmasın.
  const cutoff = Date.now() - 2 * 86400e3;
  state.prefs.reminders = state.prefs.reminders.filter((r) => new Date(r.time).getTime() > cutoff);
  applyTheme();
  showPage();
  window.addEventListener('hashchange', showPage);
  bindHandlers();
  registerServiceWorker();
  renderLocationLabel();

  const urlLang = new URLSearchParams(window.location.search).get('lang');
  await subscription.loadConfig();
  setLang(state.prefs.lang || (urlLang && normalizeLang(urlLang, null)) || detectLang(navigator.languages || [navigator.language]));
  applyStaticTexts();

  try {
    state.data = await loadData(getLang());
  } catch (err) {
    els.tonight.innerHTML = `<article class="card"><h1>${esc(t('app.dataError'))}</h1><p>${esc(err.message)}</p></article>`;
    return;
  }
  state.targets = buildTargets(state.data);

  const fromUrl = locationFromUrl();
  const saved = state.prefs.locations.find((l) => l.id === state.prefs.activeLocationId);
  state.location = fromUrl || saved || null;
  const urlDate = new URLSearchParams(window.location.search).get('date');
  if (urlDate && /^\d{4}-\d{2}-\d{2}$/.test(urlDate)) state.selectedKey = urlDate;

  await refresh();
  handleMailLinks();
  setInterval(tick, TICK_INTERVAL);
}

init();
