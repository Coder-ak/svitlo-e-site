// @ts-nocheck
/* Service worker: Web Push display + click handling (WEB_API.md §4). No fetch caching. */
const API = '/api/v1';
const DB_NAME = 'svitlo';
const DB_VERSION = 2;

function saveNotification(payload) {
  return new Promise((resolve) => {
    let request;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (e) {
      resolve();
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains('kv')) db.createObjectStore('kv');
      if (!db.objectStoreNames.contains('notifications')) db.createObjectStore('notifications', { keyPath: 'id' });
    };
    request.onerror = () => resolve();
    request.onsuccess = () => {
      const db = request.result;
      try {
        const tx = db.transaction('notifications', 'readwrite');
        const store = tx.objectStore('notifications');
        const now = Date.now();
        store.put({
          id: payload.eventId || `received:${now}:${Math.random()}`,
          eventId: payload.eventId,
          title: payload.title,
          body: payload.body,
          receivedAt: now,
        });
        const cutoff = now - 24 * 60 * 60 * 1000;
        const cursorRequest = store.openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          if ((cursor.value.receivedAt || 0) < cutoff) cursor.delete();
          cursor.continue();
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (e) {
        resolve();
      }
    };
  });
}

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

function ack(payload, kind) {
  if (!payload || !payload.ackId) return Promise.resolve();
  return fetch(API + '/push/ack', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ackId: payload.ackId, kind }),
    keepalive: true,
  }).catch(() => undefined);
}

function parse(event) {
  try {
    const p = event.data && event.data.json();
    if (p && typeof p.title === 'string' && typeof p.body === 'string') return p;
  } catch (e) {
    /* ignore */
  }
  return null;
}

self.addEventListener('push', (event) => {
  const payload = parse(event);
  if (!payload) return;
  event.waitUntil(
    (async () => {
      await self.registration.showNotification(payload.title, {
        body: payload.body,
        tag: payload.tag,
        data: payload,
        icon: '/assets/android-chrome-192x192.png',
        badge: '/assets/notification-badge-96x96.png',
        lang: 'uk',
      });
      await saveNotification(payload);
      // let an open page reconcile immediately
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      wins.forEach((w) => w.postMessage({ type: 'push', payload }));
      await ack(payload, 'received');
    })(),
  );
});

self.addEventListener('notificationclick', (event) => {
  const payload = event.notification.data || {};
  event.notification.close();
  event.waitUntil(
    (async () => {
      const url = new URL('/?refresh=' + encodeURIComponent(payload.eventId || Date.now()), self.location.origin).href;
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const existing = wins.find((w) => 'focus' in w);
      if (existing) {
        await existing.focus();
        existing.postMessage({ type: 'notification-click', payload });
        if ('navigate' in existing) {
          try {
            await existing.navigate(url);
          } catch (e) {
            /* ignore */
          }
        }
      } else {
        await self.clients.openWindow(url);
      }
      await ack(payload, 'clicked');
    })(),
  );
});
