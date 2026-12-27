/* F30 Camera service worker: cache the shell and icons so the camera page
 * opens and runs offline. The camera and all processing are local, so once
 * this shell is cached the page needs no network at all. */
'use strict';

const CACHE = 'f30-camera-v26';
const SHELL = [
  './f30-camera.html',
  './ls2-core.js',
  './cybershot-core.js',
  './compact-gpu.js',
  './encode-worker.js',
  './assets/camera-body/metal-top-plate.jpg',
  './assets/camera-body/leatherette.jpg',
  './assets/camera-body/rubber-grain.jpg',
  './manifest.webmanifest',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Page navigations: always serve the cached camera shell when offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put('./f30-camera.html', copy));
          return res;
        })
        .catch(() => caches.match('./f30-camera.html'))
    );
    return;
  }

  // Static assets: cache first, then network (and remember new same-origin files).
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => caches.match('./f30-camera.html'));
    })
  );
});
