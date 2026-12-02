/* NAKS SALES APP offline shell: precache the production bundle and serve cached assets offline. */
const CACHE_NAME = 'naks-sales-app-shell-v6';
const APP_SCOPE = self.registration.scope;
const asset = (file) => new URL(file, APP_SCOPE).toString();
const SHELL = [asset('./'), asset('index.html'), asset('manifest.webmanifest'), asset('favicon.png'), asset('naks-icon-192.png'), asset('naks-icon-512.png')];

async function precacheProductionAssets(cache) {
  try {
    const response = await fetch(asset('.vite/manifest.json'), { cache: 'no-store' });
    if (!response.ok) return;
    const manifest = await response.json();
    const files = new Set();
    for (const entry of Object.values(manifest)) {
      if (entry.file) files.add(entry.file);
      for (const file of entry.css || []) files.add(file);
      for (const file of entry.assets || []) files.add(file);
    }
    if (files.size) await cache.addAll([...files].map(asset));
  } catch (error) {
    // The app can still install its HTML shell; the first online load will cache assets on demand.
    console.warn('NAKS production asset precache was skipped:', error);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE_NAME)
    .then(async cache => { await cache.addAll(SHELL); await precacheProductionAssets(cache); })
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(key => key.startsWith('naks-sales-app-shell-') && key !== CACHE_NAME).map(key => caches.delete(key))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(response => {
      if (response.ok) {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then(cache => cache.put(asset('index.html'), copy));
      }
      return response;
    }).catch(async () => (await caches.match(request)) || caches.match(asset('index.html'))));
    return;
  }

  event.respondWith(caches.match(request).then(cached => cached || fetch(request).then(response => {
    if (response.ok && ['script','style','image','font'].includes(request.destination)) {
      const copy = response.clone();
      void caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
    }
    return response;
  })));
});
