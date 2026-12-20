/* AI娘图鉴 Service Worker：代码网络优先、图片缓存优先，避免旧缓存导致页面功能失效 */
const VERSION = 'v1.5.4';
const CACHE = `ai-musume-${VERSION}`;

const CORE = [
  './',
  './index.html',
  './assets/styles.css?v=1.5.4',
  './assets/app.js?v=1.5.4',
  './assets/review-core.js?v=1.5.4',
  './assets/vendor-icons.js?v=1.5.4',
  './assets/icon.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './manifest.webmanifest',
  './data/manifest.json'
];

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE).then(cache => cache.addAll(CORE)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/** 网络优先：成功就更新缓存，离线时才回退到缓存 */
function networkFirst(req, cacheKey = req) {
  return fetch(req)
    .then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(cache => cache.put(cacheKey, copy));
      }
      return res;
    })
    .catch(() => caches.match(cacheKey));
}

/** 缓存优先 + 后台更新：适合图片等不常变化的资源 */
function cacheFirst(req) {
  return caches.match(req).then(cached => {
    const network = fetch(req)
      .then(res => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return res;
      })
      .catch(() => cached);
    return cached || network;
  });
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 页面导航：网络优先，离线回退到缓存的首页
  if (req.mode === 'navigate') {
    event.respondWith(networkFirst(req, './index.html'));
    return;
  }

  // 页面代码（JS / CSS / 清单 / webmanifest）：网络优先，保证刷新后拿到最新版本
  const path = url.pathname;
  if (path.endsWith('.js') || path.endsWith('.css') || path.endsWith('.json') ||
      path.endsWith('.html') || path.endsWith('.webmanifest')) {
    event.respondWith(networkFirst(req));
    return;
  }

  // 图片与图标：缓存优先，同时后台更新
  event.respondWith(cacheFirst(req));
});