/* 무인도 생존 시뮬레이터 — 오프라인 캐시 (island/ 범위, 한/영 공용) */
const CACHE = 'island-survival-v7';
const V = '20261203j';
const ASSETS = [
  './', './index.html',
  './styles.css?v=' + V,
  './data.js?v=' + V,
  './core.js?v=' + V,
  './ui.js?v=' + V,
  './lang/ko.js?v=' + V,
  './lang/en.js?v=' + V,
  './en/', './en/index.html', './en/manifest.webmanifest',
  './privacy.html', './en/privacy.html',
  './manifest.webmanifest',
  './icon.svg', './icon-192.png', './icon-512.png',
  './og.png', './en/og.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k.startsWith('island-survival')).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  let url;
  try { url = new URL(e.request.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res && res.ok && res.type !== 'opaque') {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(e.request, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(e.request).then((r) => {
        if (r) return r;
        return caches.match(url.pathname.indexOf('/island/en/') >= 0 ? './en/index.html' : './index.html');
      }))
  );
});
