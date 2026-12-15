import { signal } from '@preact/signals';
import { ApiError, WIRE_AREA, getJson, postJson } from './client';
import { scope, state } from './store';
import { DEFAULT_REMINDER_LEAD, isLivePart } from './types';
import type { Preferences, ScopeQuery } from './types';
import { showToast } from '../components/Toast/toast';

const MESSAGES = {
  subscribe: 'Не вдалося підписатися на сповіщення. Спробуйте ще раз.',
  test: 'Не вдалося надіслати тестове сповіщення.',
  save: 'Не вдалося зберегти. Спробуйте ще раз.',
  denied: 'Сповіщення заблоковані в браузері.',
  dismissed: 'Ви закрили запит. Натисніть кнопку ще раз і оберіть «Дозволити».',
} as const;

const PREFS_KEY = 'svitlo-prefs';
const ACTUAL_BEFORE_KEY = 'svitlo-actual-before';

export type Permission = 'default' | 'granted' | 'denied' | 'unsupported';

export interface PushState {
  permission: Permission;
  /** a server-side subscription is known to exist for this browser */
  subscribed: boolean;
  /** push configured on the server */
  enabled: boolean;
  prefs: Preferences;
  busy: boolean;
  error: null | 'subscribe' | 'test' | 'save' | 'denied' | 'dismissed';
  testSent: boolean;
}

export const DEFAULT_PREFS: Preferences = {
  actualState: false,
  restored: true,
  scheduleChanges: true,
  reminders: true,
  reminderLeadMinutes: DEFAULT_REMINDER_LEAD,
  quietHours: null,
};

export const QUIET_HOURS = { start: '23:00', end: '07:00' };

export const push = signal<PushState>({
  permission: 'default',
  subscribed: false,
  enabled: true,
  prefs: loadPrefs(),
  busy: false,
  error: null,
  testSent: false,
});

function set(patch: Partial<PushState>): void {
  push.value = { ...push.peek(), ...patch };
  if (patch.error) showToast(MESSAGES[patch.error], 'error', `push-${patch.error}`);
}

function loadPrefs(): Preferences {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PREFS_KEY) : null;
    if (raw) return { ...DEFAULT_PREFS, ...(JSON.parse(raw) as Partial<Preferences>) };
  } catch {
    /* ignore */
  }
  return DEFAULT_PREFS;
}

function remember(on: boolean): void {
  try {
    if (on) localStorage.setItem(ACTUAL_BEFORE_KEY, '1');
    else localStorage.removeItem(ACTUAL_BEFORE_KEY);
  } catch {
    /* ignore */
  }
}

function remembered(): boolean {
  try {
    return localStorage.getItem(ACTUAL_BEFORE_KEY) !== null;
  } catch {
    return false;
  }
}

function savePrefs(p: Preferences): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

// ---- environment ------------------------------------------------------------

export function pushSupported(): boolean {
  return typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}

export function platform(): 'ios' | 'android' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/.test(ua)) return 'android';
  return 'other';
}

const EMBEDDED_UA = /;\s*wv\)|\bWebView\b|\bInstagram\b|\bFBAN|\bFBAV|\bFB_IAB|Telegram|WhatsApp|MicroMessenger|\bLine\/|Snapchat|musical_ly|BytedanceWebview|LinkedInApp|\bGSA\//i;

/**
 * Best-effort detection of a browser embedded in another app. Custom Tabs look like plain Chrome and
 * cannot be detected.
 */
export function isEmbeddedBrowser(): boolean {
  if (typeof window === 'undefined') return false;
  if (isStandalone()) return false;
  const ua = navigator.userAgent;
  if (EMBEDDED_UA.test(ua)) return true;
  const p = platform();
  if (p === 'other') return false;
  // Real Safari/Chrome tabs have service workers (and PushManager on Android); app webviews often lack them
  // even with a regular-looking user-agent (e.g. Telegram).
  if (!('serviceWorker' in navigator)) return true;
  if (p === 'android') return !('PushManager' in window) || (/Version\/4\.0/i.test(ua) && /Chrome\//i.test(ua));
  // iOS: real browsers carry `Version/` (Safari) or their own token; bare WKWebViews have neither.
  return /AppleWebKit/i.test(ua) && !/Version\/|CriOS\/|FxiOS\/|EdgiOS\/|OPiOS\//i.test(ua);
}

/** iOS only allows Web Push from the installed Home Screen app. */
export function needsInstallForPush(): boolean {
  return platform() === 'ios' && !isStandalone();
}

export function readPermission(): Permission {
  if (!pushSupported()) return 'unsupported';
  return Notification.permission as Permission;
}

// ---- helpers ----------------------------------------------------------------

function scopeBody(q: ScopeQuery): Record<string, string> {
  const b: Record<string, string> = { area: WIRE_AREA };
  if (q.part !== undefined && q.part !== '') b.part = q.part;
  else if (q.group) b.group = q.group;
  return b;
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function registration(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.ready);
}

async function currentSubscription(): Promise<PushSubscription | null> {
  return (await registration()).pushManager.getSubscription();
}

export async function registerServiceWorker(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('/sw.js');
  } catch (e) {
    console.error('sw registration failed', e);
  }
}

/** Preferences valid for the current scope capabilities. */
function effectivePrefs(p: Preferences): Preferences {
  const live = state.peek().snapshot?.capabilities.actualState ?? false;
  return live ? p : { ...p, actualState: false };
}

function applyServerPrefs(prefs: Preferences): void {
  savePrefs(prefs);
  set({ prefs });
}

// ---- lifecycle --------------------------------------------------------------

/** Reconcile browser permission/subscription with the backend (startup, resume, scope change). */
export async function reconcile(): Promise<void> {
  const permission = readPermission();
  set({ permission });
  if (permission === 'unsupported') return;
  try {
    const cfg = await getJson<{ enabled: boolean; publicKey: string | null }>('/push/config');
    set({ enabled: cfg.enabled });
    if (!cfg.enabled) return;
    if (permission !== 'granted') {
      set({ subscribed: false });
      return;
    }
    const sub = await currentSubscription();
    if (!sub) {
      set({ subscribed: false });
      return;
    }
    try {
      const { data } = await postJson<{ preferences: Preferences }>('/push/subscriptions/status', { endpoint: sub.endpoint });
      if (data) applyServerPrefs(data.preferences);
      set({ subscribed: true });
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) {
        // browser has a subscription the server forgot: re-register with the local settings
        await register(sub, scope.peek(), effectivePrefs(push.peek().prefs));
      } else {
        throw e;
      }
    }
  } catch (e) {
    console.error('push reconcile failed', e);
  }
}

async function register(sub: PushSubscription, q: ScopeQuery, prefs: Preferences): Promise<void> {
  const { data } = await postJson<{ preferences: Preferences }>('/push/subscriptions', {
    subscription: sub.toJSON(),
    ...scopeBody(q),
    preferences: prefs,
  });
  if (data) applyServerPrefs(data.preferences);
  set({ subscribed: true });
}

/** Explicit user action: ask permission, subscribe, register. */
export async function enable(): Promise<void> {
  if (push.peek().busy) return;
  set({ busy: true, error: null });
  try {
    if (!pushSupported()) throw new Error('unsupported');
    const permission = (await Notification.requestPermission()) as Permission;
    set({ permission });
    if (permission !== 'granted') {
      set({ error: permission === 'denied' ? 'denied' : 'dismissed' });
      return;
    }
    const cfg = await getJson<{ enabled: boolean; publicKey: string | null }>('/push/config');
    if (!cfg.enabled || !cfg.publicKey) throw new Error('push disabled');
    const reg = await registration();
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(cfg.publicKey) }));
    const live = state.peek().snapshot?.capabilities.actualState ?? false;
    // subscribed on a schedule-only scope: turn the live toggle on as soon as a live scope is chosen
    if (!live) remember(true);
    const prefs = {
      ...push.peek().prefs,
      actualState: live,
      reminderLeadMinutes: push.peek().prefs.reminderLeadMinutes || DEFAULT_REMINDER_LEAD,
    };
    await register(sub, scope.peek(), prefs);
  } catch (e) {
    console.error('enable push failed', e);
    set({ error: 'subscribe' });
  } finally {
    set({ busy: false });
  }
}

/**
 * Keep the permission in sync when the user changes it in browser/OS settings
 * (Permissions API change event + returning to the tab).
 */
export function watchPermission(): void {
  if (typeof window === 'undefined' || !pushSupported()) return;
  const sync = () => {
    if (readPermission() !== push.peek().permission) void reconcile();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') sync();
  });
  window.addEventListener('focus', sync);
  navigator.permissions
    ?.query({ name: 'notifications' })
    .then((st) => {
      st.onchange = sync;
    })
    .catch(() => undefined);
}

/** Re-check permission without prompting (blocked screen). */
export function recheckPermission(): Permission {
  const permission = readPermission();
  set({ permission, error: null });
  return permission;
}

export async function disable(): Promise<void> {
  set({ busy: true, error: null });
  try {
    const sub = await currentSubscription();
    if (sub) {
      await postJson('/push/subscriptions', { endpoint: sub.endpoint }, 'DELETE').catch((e) => {
        if (!(e instanceof ApiError && e.status === 404)) throw e;
      });
      await sub.unsubscribe();
    }
    set({ subscribed: false, testSent: false });
  } catch (e) {
    console.error('disable push failed', e);
    set({ error: 'save' });
  } finally {
    set({ busy: false });
  }
}

/** Save partial preferences; reverts the UI on failure. */
export async function updatePrefs(partial: Partial<Preferences>): Promise<boolean> {
  const before = push.peek().prefs;
  const optimistic = { ...before, ...partial };
  set({ prefs: optimistic, error: null });
  savePrefs(optimistic);
  const sub = push.peek().subscribed ? await currentSubscription().catch(() => null) : null;
  if (!sub) return true; // not subscribed: keep the local copy for the next subscribe
  try {
    const { data } = await postJson<{ preferences: Preferences }>(
      '/push/subscriptions/preferences',
      { endpoint: sub.endpoint, preferences: partial },
      'PATCH'
    );
    if (data) applyServerPrefs(data.preferences);
    return true;
  } catch (e) {
    console.error('save prefs failed', e);
    savePrefs(before);
    set({ prefs: before, error: 'save' });
    return false;
  }
}

/** Switching area/part/group: POST again so the server moves the subscription. */
export async function moveToScope(q: ScopeQuery): Promise<void> {
  if (!push.peek().subscribed) return;
  try {
    const sub = await currentSubscription();
    if (!sub) return;
    const live = isLivePart(q.part);
    const cur = push.peek().prefs;
    let actualState = cur.actualState;
    if (!live) {
      // forced off on a schedule-only scope: remember the choice for when the user returns
      if (cur.actualState) remember(true);
      actualState = false;
    } else if (!cur.actualState && remembered()) {
      actualState = true;
    }
    if (live) remember(false);
    const prefs = { ...cur, actualState };
    await register(sub, q, prefs);
  } catch (e) {
    console.error('move push scope failed', e);
    set({ error: 'save' });
  }
}

export async function sendTest(): Promise<void> {
  set({ busy: true, error: null, testSent: false });
  try {
    const sub = await currentSubscription();
    if (!sub) throw new Error('no subscription');
    await postJson('/push/test', { endpoint: sub.endpoint });
    set({ testSent: true });
  } catch (e) {
    console.error('test push failed', e);
    set({ error: 'test' });
  } finally {
    set({ busy: false });
  }
}
