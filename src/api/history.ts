import { kyivTime, kyivWallToEpoch, addDays } from './schedule';

export interface LightEvent {
  timestamp: number;
  light: boolean;
}

export interface Outage {
  start: number;
  /** null while ongoing */
  end: number | null;
}

export const HISTORY_STEP_DAYS = 14;
export const HISTORY_MAX_DAYS = 93;

const BASE = `${import.meta.env.VITE_API_URL ?? ''}${import.meta.env.VITE_API_PATH}`;

/** Existing stats API: GET <light-bot>?days=N&area=<part>. Events oldest→newest after sorting. */
export async function fetchEvents(days: number, part: string): Promise<LightEvent[]> {
  const res = await fetch(`${BASE}?days=${days}&area=${Number(part) || 0}`, { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data: unknown = await res.json();
  if (!Array.isArray(data)) throw new Error('not an array');
  return (data as LightEvent[])
    .filter((e) => typeof e?.timestamp === 'number' && typeof e?.light === 'boolean')
    .sort((a, b) => a.timestamp - b.timestamp);
}

/** Outages are off→on pairs; an off event with no later on event is ongoing. Newest first. */
export function toOutages(events: LightEvent[]): Outage[] {
  const out: Outage[] = [];
  let start: number | null = null;
  for (const e of events) {
    if (!e.light && start === null) start = e.timestamp;
    else if (e.light && start !== null) {
      out.push({ start, end: e.timestamp });
      start = null;
    }
  }
  if (start !== null) out.push({ start, end: null });
  return out.reverse();
}

/** Minutes of outage per Kyiv date (YYYY-MM-DD → per-hour minutes[24]). */
export function perDayHours(outages: Outage[], nowMs: number): Map<string, number[]> {
  const days = new Map<string, number[]>();
  for (const o of outages) {
    const end = o.end ?? nowMs;
    let t = o.start;
    while (t < end) {
      const k = kyivTime(t);
      const hourStart = kyivWallToEpoch(k.date, Math.floor(k.minutes / 60) * 60);
      const hourEnd = kyivWallToEpoch(k.date, Math.floor(k.minutes / 60) * 60 + 60);
      const slice = Math.min(end, hourEnd) - Math.max(t, hourStart);
      const arr = days.get(k.date) ?? new Array(24).fill(0);
      arr[Math.floor(k.minutes / 60)] += Math.max(0, slice) / 60000;
      days.set(k.date, arr);
      t = hourEnd;
    }
  }
  return days;
}

export function lastDates(nowMs: number, n: number): string[] {
  const today = kyivTime(nowMs).date;
  return Array.from({ length: n }, (_, i) => addDays(today, -i));
}

export function totalMs(outages: Outage[], fromMs: number, nowMs: number): number {
  return outages.reduce((sum, o) => {
    const s = Math.max(o.start, fromMs);
    const e = o.end ?? nowMs;
    return e > s ? sum + (e - s) : sum;
  }, 0);
}

const WEEKDAYS = ['Нд', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
export function weekdayShort(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}
