// AgriMarket Progressive Web App Service Worker
// Version: 1.3.0 - Network-First HTML, No Next Chunk Interception, Offline Resilience

const STATIC_CACHE_NAME = 'agrimarket-static-v3';
const OFFLINE_URL = '/offline';

// Static public assets safe to pre-cache (never pre-cache root HTML or _next/static chunks)
const PRECACHE_ASSETS = [
  '/offline',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-192.png',
  '/icons/icon-maskable-512.png',
  '/icons/apple-touch-icon.png',
  '/images/hero_farm_bg.jpg',
];

const PRIVATE_ROUTE_PREFIXES = [
  '/dashboard',
  '/onboarding',
  '/admin',
  '/orders',
  '/profile',
  '/messages',
  '/settings',
  '/worker',
  '/farmer',
  '/buyer',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(STATIC_CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((cacheNames) =>
        Promise.all(
          cacheNames.map((cacheName) => {
            if (cacheName !== STATIC_CACHE_NAME) {
              return caches.delete(cacheName);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Never intercept localhost dev traffic, cross-origin requests, API calls, WebSockets, or Next.js build chunks.
  // Caching /_next/static/* across builds causes stale HTML chunk hash 404s.
  if (
    self.location.hostname === 'localhost' ||
    self.location.hostname === '127.0.0.1' ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/_next/') ||
    url.pathname.startsWith('/workers/') ||
    request.method !== 'GET' ||
    url.protocol.startsWith('ws') ||
    request.headers.get('upgrade') === 'websocket'
  ) {
    return;
  }

  // Next.js App Router RSC payload requests: network-only with offline fallback
  if (url.searchParams.has('_rsc') || request.headers.get('RSC') === '1') {
    event.respondWith(
      fetch(request).catch(
        () =>
          new Response('Offline', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: { 'Content-Type': 'text/plain' },
          })
      )
    );
    return;
  }

  // HTML Navigation: Network-first with offline fallback (never serve stale HTML chunks over network)
  if (request.mode === 'navigate') {
    const isPrivate = PRIVATE_ROUTE_PREFIXES.some((prefix) => url.pathname.startsWith(prefix));
    event.respondWith(
      fetch(request, isPrivate ? { cache: 'no-store' } : undefined).catch(async () => {
        const offlineFallback = await caches.match(OFFLINE_URL);
        if (offlineFallback) return offlineFallback;
        return new Response('You are currently offline.', {
          status: 503,
          headers: { 'Content-Type': 'text/plain' },
        });
      })
    );
    return;
  }

  // Immutable public brand images/icons/manifest only
  if (
    url.pathname === '/manifest.webmanifest' ||
    url.pathname.startsWith('/icons/') ||
    url.pathname.startsWith('/images/') ||
    url.pathname.startsWith('/fonts/')
  ) {
    event.respondWith(
      caches.match(request).then((cachedResponse) => {
        const fetchPromise = fetch(request)
          .then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200) {
              const clone = networkResponse.clone();
              caches.open(STATIC_CACHE_NAME).then((cache) => cache.put(request, clone));
            }
            return networkResponse;
          })
          .catch(() => cachedResponse || new Response('', { status: 503, statusText: 'Offline' }));

        return cachedResponse || fetchPromise;
      })
    );
  }
});
