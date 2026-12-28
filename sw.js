/* 우리 교회 PWA 서비스워커
   - 정적 껍데기(HTML·매니페스트·아이콘·firebase-config)만 캐시한다.
   - Firebase(Auth·Firestore)와 외부 CDN 요청은 건드리지 않고 네트워크로 바로 보낸다.
   - 교회 데이터는 캐시하지 않는다(로그인 후 Firestore 가 자체 오프라인 캐시를 맡는다).
   CACHE_VERSION 은 build_pwa.py 가 내용 해시로 바꿔 넣는다. */
const CACHE_PREFIX = 'church-pwa-';
const CACHE_VERSION = CACHE_PREFIX + '527b209841';
const SHELL = [
  './',
  './index.html',
  './manifest.json',
  './firebase-config.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_VERSION)
      .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.indexOf(CACHE_PREFIX) === 0 && k !== CACHE_VERSION).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // 외부(Firebase CDN·Auth API·Firestore API 등)는 서비스워커가 가로채지 않는다
  if (url.origin !== self.location.origin) return;
  if (url.pathname.indexOf('/__/') !== -1) return;

  // 페이지 이동은 네트워크 우선(새 배포를 빨리 받도록), 오프라인이면 캐시된 index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put('./index.html', copy)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match('./index.html').then((cached) => cached || caches.match('./')))
    );
    return;
  }

  // 정적 파일: 캐시 우선, 뒤에서 조용히 최신으로 갱신
  event.respondWith(
    caches.match(req).then((cached) => {
      const network = fetch(req).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_VERSION).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      }).catch(() => cached);
      return cached || network;
    })
  );
});
