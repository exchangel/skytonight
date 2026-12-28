/**
 * service worker: siteyi çevrimdışı da açılabilir yapar (PWA).
 *
 * strateji:
 *  - sitenin kendi dosyaları: önce ağ (her zaman güncel sürüm), ağ yoksa önbellek.
 *  - sürümü sabit CDN kütüphanesi (astronomy-engine@2.1.19): önce önbellek (hiç değişmez).
 *  - hava/konum API'leri: hiç önbelleğe alınmaz (eski tahmin yanıltıcı olur).
 *
 * dosya listesini değiştirdiğinde CACHE sürümünü artır ki eski önbellek temizlensin.
 */

const CACHE = 'skytonight-v5';
const CDN_ASSETS = ['https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/esm/astronomy.js'];
const APP_SHELL = [
  './',
  'index.html',
  'manifest.webmanifest',
  'css/fonts.css',
  'css/theme.css',
  'css/style.css',
  'css/fonts/dm-mono-latin-400.woff2',
  'css/fonts/dm-mono-latin-500.woff2',
  'css/fonts/dm-mono-latin-ext-400.woff2',
  'css/fonts/dm-mono-latin-ext-500.woff2',
  'css/fonts/familjen-latin-600.woff2',
  'css/fonts/familjen-latin-ext-600.woff2',
  'css/icons/icon.svg',
  'css/icons/icon-192.png',
  'js/app.js',
  'js/state.js',
  'js/pages.js',
  'js/data.js',
  'js/services/geo.js',
  'js/services/subscription.js',
  'js/ui/dom.js',
  'js/ui/icons.js',
  'js/ui/charts.js',
  'js/ui/sheet.js',
  'js/ui/tonight-card.js',
  'js/ui/timeline.js',
  'js/ui/week-strip.js',
  'js/ui/object-list.js',
  'js/ui/object-detail.js',
  'js/ui/events-list.js',
  'js/ui/location-sheet.js',
  'js/ui/settings-sheet.js',
  'core/i18n.js',
  'core/locales/tr.js',
  'core/locales/en.js',
  'core/locales/de.js',
  'core/format.js',
  'core/directions.js',
  'core/equipment.js',
  'core/astro.js',
  'core/weather.js',
  'core/scoring.js',
  'core/visibility.js',
  'core/night.js',
  'core/objects.js',
  'core/events.js',
  'core/aurora.js',
  'data/catalog.json',
  'data/planets.json',
  'data/constellations.json',
  'data/meteor-showers.json',
  'data/i18n/en.json',
  'data/i18n/de.json',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll([...APP_SHELL, ...CDN_ASSETS]))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (CDN_ASSETS.includes(request.url)) {
    event.respondWith(caches.match(request).then((hit) => hit || fetch(request)));
    return;
  }

  if (url.origin === self.location.origin) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request, { ignoreSearch: true })),
    );
  }
  // diğer istekler (hava, konum API'leri) tarayıcının normal akışına bırakılır.
});
