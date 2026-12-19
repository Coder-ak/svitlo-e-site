import { signal, computed } from '@preact/signals';
import { apiUrl, ApiError, getJson } from './client';
import { cacheGet, cacheSet } from './cache';
import { isValidSnapshot } from './schedule';
import { isScopeReady } from './types';
import type { PingData, ScopeQuery, Snapshot, StreamEvent } from './types';

export type Connection = 'idle' | 'live' | 'polling' | 'offline';

export interface StoreState {
  snapshot: Snapshot | null;
  /** last successful backend communication (snapshot/304/stream frame) — NOT source freshness */
  connectionConfirmedAt: number | null;
  connection: Connection;
  /** full-page loading cover (delayed, only for initial/manual loads) */
  loading: boolean;
  /** set when there is nothing valid to show */
  error: 'failed' | 'offline' | null;
  /** serverTime − Date.now(), median of recent samples */
  serverOffsetMs: number;
  fromCache: boolean;
  /** the last refresh failed (used to qualify "data may be old" banners) */
  fetchFailed: boolean;
}

export const DEFAULT_SCOPE: ScopeQuery = { area: 'raduzhnyi' };
const SCOPE_KEY = 'svitlo-scope';
const POLL_MS = 45_000;
const WATCHDOG_MS = 70_000;
const COVER_DELAY_MS = 200;
const REQUEST_TIMEOUT_MS = 10_000;

export const state = signal<StoreState>({
  snapshot: null,
  connectionConfirmedAt: null,
  connection: 'idle',
  loading: false,
  error: null,
  serverOffsetMs: 0,
  fromCache: false,
  fetchFailed: false,
});

export const scope = signal<ScopeQuery>(loadScope());

// A synchronous copy of the last snapshot (IndexedDB is async): after the page is reloaded
// (e.g. iOS dropped it while locked) the old content is on screen from the first render.
const SNAP_KEY = 'svitlo-snapshot';
function readSnapshotSync(): Snapshot | null {
  try {
    const raw = localStorage.getItem(SNAP_KEY);
    if (!raw) return null;
    const { key, snap } = JSON.parse(raw) as { key: string; snap: unknown };
    return key === scopeKey(scope.peek()) && isValidSnapshot(snap) ? snap : null;
  } catch {
    return null;
  }
}
if (typeof window !== 'undefined' && isScopeReady(scope.peek())) {
  const cached = readSnapshotSync();
  if (cached) state.value = { ...state.value, snapshot: cached, fromCache: true };
}

/** Server-corrected "now". */
export const serverNow = () => Date.now() + state.peek().serverOffsetMs;

export const scheduleStale = computed(() => state.value.snapshot?.sourceHealth.schedule.status === 'stale');

function loadScope(): ScopeQuery {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SCOPE_KEY) : null;
    if (raw) {
      const s = JSON.parse(raw) as ScopeQuery;
      if (s && (s.area === 'raduzhnyi' || s.area === 'other')) return s;
    }
  } catch {
    /* ignore */
  }
  return DEFAULT_SCOPE;
}

export function setScope(next: ScopeQuery): void {
  scope.value = next;
  try {
    localStorage.setItem(SCOPE_KEY, JSON.stringify(next));
  } catch {
    /* ignore */
  }
  etag = null;
  state.value = { ...state.peek(), snapshot: null, fromCache: false, fetchFailed: false, error: null, loading: false };
  if (!isScopeReady(next)) {
    // nothing to fetch until the user picks a group
    if (started) closeStream();
    return;
  }
  void hydrateFromCache().then(() => refresh('scope'));
  if (started) restartStream();
}

function scopeKey(q: ScopeQuery): string {
  return `${q.area}|${q.part ?? ''}|${q.group ?? ''}`;
}

// ---- applying data ----------------------------------------------------------

/** Apply actual state and schedule independently by their own versions. */
export function applySnapshot(next: Snapshot, opts: { reset?: boolean } = {}): void {
  const cur = state.peek().snapshot;
  let merged: Snapshot;
  if (!cur || opts.reset || cur.scope.id !== next.scope.id) {
    merged = next;
  } else {
    const newActual = next.version > cur.version;
    const newSchedule = next.schedule.version > cur.schedule.version;
    const sameActual = next.version === cur.version;
    merged = {
      ...cur,
      serverTime: next.serverTime,
      scope: next.scope,
      dataMode: next.dataMode,
      capabilities: next.capabilities,
      version: newActual ? next.version : cur.version,
      actual: newActual ? next.actual : cur.actual,
      schedule: newSchedule ? next.schedule : cur.schedule,
      // source health describes "now": always take the newest response
      sourceHealth: next.sourceHealth,
    };
    // equal versions only confirm; older ones are ignored
    if (!newActual && !sameActual && !newSchedule) merged = { ...cur, sourceHealth: next.sourceHealth };
  }
  state.value = { ...state.peek(), snapshot: merged, error: null, fromCache: false };
  void cacheSet(`snapshot:${scopeKey(scope.peek())}`, merged);
  try {
    localStorage.setItem(SNAP_KEY, JSON.stringify({ key: scopeKey(scope.peek()), snap: merged }));
  } catch {
    /* quota or private mode: IndexedDB copy still works */
  }
}

function confirm(serverTimeIso?: string | null): void {
  const now = Date.now();
  let offset = state.peek().serverOffsetMs;
  if (serverTimeIso) {
    const t = Date.parse(serverTimeIso);
    if (!Number.isNaN(t)) offset = pushOffset(t - now);
  }
  state.value = { ...state.peek(), connectionConfirmedAt: now, serverOffsetMs: offset };
}

const offsetSamples: number[] = [];
function pushOffset(sample: number): number {
  offsetSamples.push(sample);
  if (offsetSamples.length > 5) offsetSamples.shift();
  const sorted = [...offsetSamples].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

async function hydrateFromCache(): Promise<void> {
  const cached = await cacheGet<Snapshot>(`snapshot:${scopeKey(scope.peek())}`);
  if (cached && isValidSnapshot(cached) && !state.peek().snapshot) {
    state.value = { ...state.peek(), snapshot: cached, fromCache: true };
  }
}

// ---- fetching ---------------------------------------------------------------

export type RefreshReason = 'start' | 'scope' | 'manual' | 'pull' | 'resume' | 'stream' | 'poll' | 'retry';

let etag: string | null = null;
let inflight: Promise<void> | null = null;
let queuedRefresh: RefreshReason | null = null;
let fails = 0;
let retryTimer: number | undefined;

const refreshPriority: Record<RefreshReason, number> = {
  stream: 1,
  poll: 1,
  retry: 1,
  resume: 2,
  start: 3,
  scope: 4,
  manual: 5,
  pull: 5,
};

/** Admin-set custom message (raw HTML) shown on the home page; null when unset. */
export const siteMessage = signal<string | null>(null);

async function loadSiteMessage(): Promise<void> {
  try {
    const r = await getJson<{ html?: string | null }>('/site-message');
    const html = typeof r.html === 'string' && r.html.trim() ? r.html : null;
    if (html !== siteMessage.peek()) siteMessage.value = html;
  } catch {
    /* keep the last known message */
  }
}

export function refresh(reason: RefreshReason): Promise<void> {
  if (inflight) {
    if (!queuedRefresh || refreshPriority[reason] > refreshPriority[queuedRefresh]) queuedRefresh = reason;
    const current = inflight;
    // Let callers such as pull-to-refresh remain active through the queued fetch.
    return current.then(() => inflight ?? undefined);
  }
  inflight = doRefresh(reason).finally(() => {
    inflight = null;
    const queued = queuedRefresh;
    queuedRefresh = null;
    if (queued) void refresh(queued);
  });
  return inflight;
}

async function doRefresh(reason: RefreshReason): Promise<void> {
  if (reason !== 'stream') void loadSiteMessage();
  if (!isScopeReady(scope.peek())) return;
  // scope changes (made in Settings) never flash the full-page cover
  const quiet = reason === 'stream' || reason === 'poll' || reason === 'resume' || reason === 'retry' || reason === 'scope' || reason === 'pull';
  // user-requested refreshes bypass the ETag (it only tracks versions) and take whatever the server has
  const force = reason === 'manual' || reason === 'pull';
  const hasData = !!state.peek().snapshot;
  let coverTimer: number | undefined;
  // First load without data: pages draw their own in-place spinner immediately (no black gap),
  // so the delayed full-page cover is only for user-visible refreshes and retries after an error.
  if (!quiet && (hasData || state.peek().error)) {
    coverTimer = window.setTimeout(() => (state.value = { ...state.peek(), loading: true }), COVER_DELAY_MS);
  }
  try {
    const headers: Record<string, string> = {};
    if (etag && hasData && !force && !state.peek().fromCache) headers['If-None-Match'] = etag;
    const res = await fetch(apiUrl('/snapshot', scope.peek()), {
      headers,
      cache: force ? 'no-store' : 'default',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.status === 304) {
      confirm(res.headers.get('X-Server-Time'));
    } else if (res.ok) {
      const body: unknown = await res.json();
      if (!isValidSnapshot(body)) throw new ApiError('invalid snapshot', 502);
      etag = res.headers.get('ETag');
      // A forced fetch bypasses the ETag, but its snapshot can still be older
      // than a state already received through the live stream or push path.
      // Always merge by version so a manual refresh cannot roll actual power back.
      applySnapshot(body);
      confirm(res.headers.get('X-Server-Time') ?? body.serverTime);
    } else {
      throw new ApiError(`HTTP ${res.status}`, res.status);
    }
    fails = 0;
    state.value = { ...state.peek(), error: null, fetchFailed: false };
  } catch (e) {
    fails++;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const snap = state.peek().snapshot;
    state.value = {
      ...state.peek(),
      connection: offline ? 'offline' : state.peek().connection,
      error: snap ? null : offline ? 'offline' : 'failed',
      fetchFailed: true,
    };
    scheduleRetry();
    if (e instanceof ApiError && e.status === 400) console.error('bad scope', e.message);
  } finally {
    window.clearTimeout(coverTimer);
    state.value = { ...state.peek(), loading: false };
  }
}

function scheduleRetry(): void {
  window.clearTimeout(retryTimer);
  const base = Math.min(60_000, 2_000 * 2 ** Math.min(fails, 5));
  retryTimer = window.setTimeout(() => void refresh('retry'), base * (0.75 + Math.random() * 0.5));
}

// ---- stream (SSE) -----------------------------------------------------------

let es: EventSource | null = null;
let watchdog: number | undefined;
let pollTimer: number | undefined;
let started = false;
let lastSeq = 0;
const seenEvents = new Set<string>();

function kickWatchdog(): void {
  window.clearTimeout(watchdog);
  watchdog = window.setTimeout(() => {
    closeStream();
    startPolling();
    void refresh('poll');
  }, WATCHDOG_MS);
}

function startPolling(): void {
  state.value = { ...state.peek(), connection: 'polling' };
  window.clearInterval(pollTimer);
  pollTimer = window.setInterval(() => document.visibilityState === 'visible' && void refresh('poll'), POLL_MS);
}

function stopPolling(): void {
  window.clearInterval(pollTimer);
  pollTimer = undefined;
}

function closeStream(): void {
  es?.close();
  es = null;
  window.clearTimeout(watchdog);
}

function openStream(): void {
  if (es || typeof EventSource === 'undefined') {
    if (typeof EventSource === 'undefined') startPolling();
    return;
  }
  const extra = lastSeq ? { lastEventId: String(lastSeq) } : undefined;
  const source = new EventSource(apiUrl('/stream', scope.peek(), extra));
  es = source;
  kickWatchdog();

  source.onopen = () => {
    stopPolling();
    state.value = { ...state.peek(), connection: 'live' };
  };

  source.addEventListener('snapshot', (ev) => {
    kickWatchdog();
    try {
      const body: unknown = JSON.parse((ev as MessageEvent).data);
      if (!isValidSnapshot(body)) return;
      const id = Number((ev as MessageEvent).lastEventId);
      if (id) lastSeq = id;
      etag = null; // body came without our ETag; next fetch re-validates
      applySnapshot(body, { reset: true });
      confirm(body.serverTime);
    } catch {
      void refresh('stream');
    }
  });

  source.addEventListener('state', (ev) => {
    kickWatchdog();
    const e = parseEvent<{ light: boolean }>(ev as MessageEvent);
    if (!e) return;
    confirm(e.eventAt);
    const cur = state.peek().snapshot;
    if (cur && e.version === cur.version + 1 && typeof e.payload?.light === 'boolean') {
      applySnapshot({ ...cur, version: e.version, actual: { light: e.payload.light, changedAt: e.eventAt } });
    } else if (!cur || e.version > cur.version) {
      void refresh('stream');
    }
  });

  source.addEventListener('schedule', (ev) => {
    kickWatchdog();
    const e = parseEvent(ev as MessageEvent);
    if (!e) return;
    confirm();
    // schedule events never carry schedule data: always re-fetch the snapshot
    etag = null;
    void refresh('stream');
  });

  source.addEventListener('ping', (ev) => {
    kickWatchdog();
    try {
      const p = JSON.parse((ev as MessageEvent).data) as PingData;
      confirm(p.serverTime);
      const cur = state.peek().snapshot;
      if (!cur || p.scopeVersion > cur.version || p.scheduleVersion > cur.schedule.version) {
        void refresh('stream');
      }
    } catch {
      /* ignore */
    }
  });

  source.onerror = () => {
    // EventSource retries by itself except when the server refused (e.g. 503): then readyState is CLOSED
    if (source.readyState === EventSource.CLOSED) {
      closeStream();
      startPolling();
      window.setTimeout(() => started && document.visibilityState === 'visible' && openStream(), 30_000);
    } else {
      state.value = { ...state.peek(), connection: navigator.onLine ? 'polling' : 'offline' };
    }
  };
}

function parseEvent<P>(ev: MessageEvent): StreamEvent<P> | null {
  try {
    const e = JSON.parse(ev.data) as StreamEvent<P>;
    const id = Number(ev.lastEventId) || e.seq;
    if (id) lastSeq = Math.max(lastSeq, id);
    if (seenEvents.has(e.eventId)) return null;
    seenEvents.add(e.eventId);
    if (seenEvents.size > 200) seenEvents.delete(seenEvents.values().next().value as string);
    return e;
  } catch {
    return null;
  }
}

function restartStream(): void {
  closeStream();
  lastSeq = 0;
  seenEvents.clear();
  if (document.visibilityState === 'visible') openStream();
}

// ---- lifecycle --------------------------------------------------------------

function onVisibility(): void {
  if (!isScopeReady(scope.peek())) return;
  if (document.visibilityState === 'visible') {
    void refresh('resume');
    openStream();
  } else {
    closeStream();
    stopPolling();
  }
}

/** Start the single controller. Idempotent; browser only. */
export function start(): () => void {
  if (typeof window === 'undefined' || started) return () => undefined;
  started = true;
  const ready = isScopeReady(scope.peek());
  if (ready) void hydrateFromCache().then(() => refresh('start'));
  if (ready && document.visibilityState === 'visible') openStream();
  document.addEventListener('visibilitychange', onVisibility);
  const online = () => isScopeReady(scope.peek()) && void refresh('resume');
  const offline = () => (state.value = { ...state.peek(), connection: 'offline' });
  window.addEventListener('online', online);
  window.addEventListener('offline', offline);
  window.addEventListener('pageshow', online);
  return () => {
    started = false;
    closeStream();
    stopPolling();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('online', online);
    window.removeEventListener('offline', offline);
    window.removeEventListener('pageshow', online);
  };
}
