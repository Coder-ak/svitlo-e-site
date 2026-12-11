import { openCacheDb } from './cache';

const STORE = 'notifications';
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface NotificationRecord {
  id: string;
  eventId?: string;
  title: string;
  body: string;
  receivedAt: number;
}

/** Store only notifications the service worker successfully asked the browser to display. */
export async function saveNotification(record: NotificationRecord): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.put(record);
    const cutoff = Date.now() - MAX_AGE_MS;
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      if ((cursor.value as NotificationRecord).receivedAt < cutoff) cursor.delete();
      cursor.continue();
    };
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

/** Return newest first and prune entries that have passed the 24-hour window. */
export async function getNotifications(): Promise<NotificationRecord[]> {
  const db = await openCacheDb();
  if (!db) return [];
  return new Promise((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    const records: NotificationRecord[] = [];
    const cutoff = Date.now() - MAX_AGE_MS;
    const request = store.openCursor();
    request.onsuccess = () => {
      const cursor = request.result;
      if (!cursor) return;
      const item = cursor.value as NotificationRecord;
      if (item.receivedAt < cutoff) cursor.delete();
      else records.push(item);
      cursor.continue();
    };
    tx.oncomplete = () => resolve(records.sort((a, b) => b.receivedAt - a.receivedAt));
    tx.onerror = () => resolve([]);
  });
}

export async function clearNotifications(): Promise<void> {
  const db = await openCacheDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}
