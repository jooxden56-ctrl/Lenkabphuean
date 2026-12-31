// เก็บเฉพาะหน้าเปล่าไว้เปิดตอนเน็ตหลุด ไฟล์อื่นถามเซิร์ฟเวอร์เสมอ จึงไม่ค้างรุ่นเก่า
const SHELL = 'lkp-shell-1';
self.addEventListener('install', (e) => {
  self.skipWaiting();
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(['/offline.html', '/icon-192.png'])));
});
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== SHELL) await caches.delete(k);
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', (e) => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
});
self.addEventListener('push', (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* ข้อความอ่านไม่ได้ */ }
  e.waitUntil(self.registration.showNotification(m.title || 'Lenkabphuean', {
    body: m.body || '', tag: m.tag, icon: '/icon-192.png', badge: '/badge.png', data: { url: m.url || '/' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin);
  if (url.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (open[0]) { await open[0].focus(); return open[0].postMessage({ go: url.pathname }); }
    return self.clients.openWindow(url.href);
  })());
});
