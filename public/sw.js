// xFactor.OS service worker. Cache names derive from the app version:
// the build stamps __XFACTOR_VERSION__ with the package version, so a
// new release always gets fresh caches and activate() purges the old.
const VERSION = '__XFACTOR_VERSION__';
const SHELL_CACHE = `xfactor-os-shell-v${VERSION}`;
const RUNTIME_CACHE = `xfactor-os-runtime-v${VERSION}`;
const CORE = ['/', '/manifest.webmanifest', '/favicon.svg', '/pwa-icon-192.png', '/pwa-icon-512.png', '/pwa-icon-maskable-512.png', '/pwa-icon-192.svg', '/pwa-icon-512.svg', '/pwa-icon-maskable-512.svg'];

self.addEventListener('install', (event) => {
  // No skipWaiting here: an updated worker waits until the user accepts
  // the in-app "New version ready — Reload" prompt (M5). A first-ever
  // install still activates immediately because nothing controls the page.
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(CORE)));
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith('xfactor-os-') && ![SHELL_CACHE, RUNTIME_CACHE].includes(key))
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

const cacheable = (request, url) =>
  request.method === 'GET' &&
  url.origin === self.location.origin &&
  !url.pathname.startsWith('/api/') &&
  url.pathname !== '/sw.js' &&
  !/\.(?:wasm|zip)$/i.test(url.pathname);

const cacheResponse = async (cacheName, request, response) => {
  if (!response.ok) return response;
  const cache = await caches.open(cacheName);
  await cache.put(request, response.clone());
  return response;
};

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (!cacheable(request, url)) return;

  if (request.mode === 'navigate') {
    // Offline shell: network-first for navigations, cached shell as the
    // fallback so the Floor renders with the network off.
    event.respondWith(
      fetch(request)
        .then((response) => cacheResponse(SHELL_CACHE, '/', response))
        .catch(async () => (await caches.match('/')) || Response.error())
    );
    return;
  }

  const runtimeAsset =
    url.pathname.startsWith('/assets/') ||
    ['style', 'script', 'font', 'image'].includes(request.destination);
  if (!runtimeAsset) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request)
        .then((response) => cacheResponse(RUNTIME_CACHE, request, response))
        .catch(() => Response.error());
    })
  );
});
