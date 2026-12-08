const prefix = `pickleassist:${self.registration.scope}:`;
const cacheName = `${prefix}${'dev-v3'}`;
const assets = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/views.js', './js/core.js', './js/storage.js', './js/rules.js',
  './assets/icons/icon.svg', './assets/icons/icon-192.png', './assets/icons/icon-512.png',
  './assets/icons/maskable-512.png', './data/sample-tournament.json',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache => cache.addAll(assets.map(url => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'cache-status' && event.ports[0]) {
    event.waitUntil((async () => {
      let ready = false;
      try {
        const cache = await caches.open(cacheName);
        ready = (await Promise.all(assets.map(url => cache.match(url)))).every(Boolean);
      } finally {
        event.ports[0].postMessage(ready);
      }
    })());
  }
  if (event.data === 'apply-update') event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const path = request.mode === 'navigate' ? './index.html' : request;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return (await cache.match(path)) || fetch(request);
  })());
});
