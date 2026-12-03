const CACHE_NAME = "cashflow-20261203-erub-platform-converter-colors-v2";
const APP_SHELL = [
  '/',
  '/index.html',
  '/style.css?v=20261203-erub-platform-converter-colors-v2',
  '/app.js?v=20261203-erub-platform-converter-colors-v2',
  '/app-install.js?v=20261203-reinstall-button-v3',
  '/manifest.webmanifest?v=20261203-cf-brand-v1',
  '/icons/icon-192.png?v=20261203-cf-brand-v1',
  '/icons/icon-512.png?v=20261203-cf-brand-v1',
  '/icons/icon-512-maskable.png?v=20261203-cf-brand-v1',
  '/apple-touch-icon.png?v=20261203-cf-brand-v1',
  '/favicon.ico?v=20261203-cf-brand-v1'
];
self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (event.request.mode === 'navigate') {
    event.respondWith(fetch(event.request).then(response => {
      const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put('/index.html', copy)); return response;
    }).catch(() => caches.match('/index.html')));
    return;
  }
  if (url.pathname === '/manifest.webmanifest') {
    event.respondWith(fetch(event.request, { cache: 'no-store' }).then(response => {
      if (response.ok) {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy));
      }
      return response;
    }).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(caches.match(event.request).then(cached => cached || fetch(event.request).then(response => {
    if (response.ok) { const copy = response.clone(); caches.open(CACHE_NAME).then(cache => cache.put(event.request, copy)); }
    return response;
  })));
});
