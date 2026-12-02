/*
 * VeriDoc RAG — minimal service worker.
 *
 * Scope is deliberately narrow: this file exists only to satisfy the browser
 * PWA install criteria (a fetch-capable worker registered at a scope covering
 * start_url). It performs NO precaching and NO response interception, so every
 * `/api/` call always hits the live backend and answers are never stale.
 *
 * If offline support is ever needed, add explicit cache rules here and bump
 * CACHE_VERSION — do not blanket-cache navigations.
 */

const CACHE_VERSION = 'veridoc-v1';

self.addEventListener('install', () => {
  // Activate immediately; nothing is precached on purpose.
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      // Drop caches left behind by any earlier experimentation.
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name !== CACHE_VERSION).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Never touch API traffic, non-GET requests, or cross-origin calls.
  if (request.method !== 'GET') {
    return;
  }

  const url = new URL(request.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) {
    return;
  }

  // Let the network handle everything else untouched. No respondWith() means
  // the browser's default fetch path runs, so the worker adds zero latency.
});
