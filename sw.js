// Service worker — يجعل التطبيق يفتح ويعمل بدون إنترنت.
// عند رفع نسخة جديدة غيّر VERSION حتى تتحدث الملفات المخزنة على الأجهزة.
const VERSION = 'v1.21';
const CACHE = 'quote-app-' + VERSION;

const SHELL = [
  './', 'index.html', 'manifest.json',
  'assets/banner.jpg', 'assets/logo.png',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'
];
const CDN = [
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore-compat.js',
  'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js',
  'https://cdnjs.cloudflare.com/ajax/libs/qrcodejs/1.0.0/qrcode.min.js',
  'https://cdnjs.cloudflare.com/ajax/libs/html2canvas/1.4.1/html2canvas.min.js'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(SHELL.map(u => cache.add(u).catch(() => {})));
    await Promise.all(CDN.map(u => fetch(u, {mode: 'no-cors'}).then(r => cache.put(u, r)).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith('quote-app-') && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

// الصفحة نفسها: من الشبكة أولاً (لتصل التحديثات)، ومن المخزن عند انقطاع الإنترنت
async function networkFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(req),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 5000))
    ]);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    return (await cache.match(req, {ignoreSearch: true})) || (await cache.match('index.html')) || (await cache.match('./')) || Response.error();
  }
}
// الصور والملفات المحلية: من المخزن فوراً مع تحديثه في الخلفية
async function staleWhileRevalidate(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, {ignoreSearch: true});
  const net = fetch(req).then(res => { if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || Response.error();
}
// مكتبات CDN بإصدار ثابت: من المخزن أولاً
async function cacheFirst(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
  return res;
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // بيانات Firebase (قاعدة البيانات وتسجيل الدخول) لا نتدخل فيها؛ Firestore يدير وضع عدم الاتصال بنفسه
  if (/googleapis\.com$|firebaseio\.com$|firebaseapp\.com$/.test(url.hostname)) return;
  if (req.mode === 'navigate') { event.respondWith(networkFirst(req)); return; }
  if (url.origin === self.location.origin) { event.respondWith(staleWhileRevalidate(req)); return; }
  if (CDN.includes(req.url)) { event.respondWith(cacheFirst(req)); return; }
});
