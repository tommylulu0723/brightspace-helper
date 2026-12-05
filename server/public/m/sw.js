// 课程助手手机网页的 service worker：只管通知。
// 服务器的推送不带内容（只是"敲一下门"），被叫醒后回服务器取这台设备还没看过的消息再显示。
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let notes = [];
    let lang = 'zh';
    try {
      const sub = await self.registration.pushManager.getSubscription();
      if (sub) {
        const r = await fetch('/api/push/pull', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }), cache: 'no-store' });
        const j = await r.json();
        notes = j.notes || [];
        lang = j.lang || 'zh';
      }
    } catch { /* 取不到内容也要弹一条：iPhone 要求每次推送都显示通知，不然会停掉这个订阅 */ }
    if (!notes.length) notes = [{ id: 0, kind: 'misc', title: lang === 'en' ? 'Course Helper' : '课程助手', body: lang === 'en' ? 'Something new — tap to open.' : '有新消息，点开看看。', page: 'todo' }];
    for (const n of notes) {
      await self.registration.showNotification(n.title, { body: n.body || '', icon: '/icon-192.png', badge: '/icon-192.png', tag: `ch-${n.kind}-${n.id}`, data: { page: n.page || 'todo' } });
    }
  })());
});

self.addEventListener('notificationclick', (e) => {
  const page = e.notification.data?.page || 'todo';
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = all.find((c) => new URL(c.url).pathname.startsWith('/m'));
    if (open) { open.postMessage({ type: 'page', page }); return open.focus(); }
    return self.clients.openWindow(`/m/?page=${encodeURIComponent(page)}`);
  })());
});
