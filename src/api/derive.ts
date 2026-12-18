import { dayRanges, expectedState, formatHM, kyivTime, kyivWallToEpoch, nextOutageStart } from './schedule';
import type { ExpectedState, Range } from './schedule';
import type { GroupSchedule, ScopeQuery, Snapshot } from './types';

export function groupSchedule(s: Snapshot | null): GroupSchedule | undefined {
  return s?.schedule.current?.groups[s.scope.group];
}

export function hasActual(s: Snapshot): boolean {
  return s.capabilities.actualState && s.actual !== null;
}

/** Subtitle / area label, derived from the selected scope so it never flickers or shows "null". */
export function areaTitle(q: ScopeQuery): string {
  if (q.area === 'other') return q.group ? `Група ${q.group}` : 'Інший район';
  return q.part ? `Райдужний Р${q.part}` : 'Райдужний';
}

export const timeLabel = (ms: number) => {
  const t = kyivTime(ms);
  return formatHM(t.minutes);
};

export type NextOutage =
  | { kind: 'next'; start: number; end: number }
  /** an outage is in progress (or was scheduled to end but the light is not back yet) */
  | { kind: 'ongoing'; start: number; end: number; overdue: boolean; lightOn: boolean | null }
  | { kind: 'none'; tomorrowPublished: boolean }
  | { kind: 'unknown' };

/**
 * What the schedule card shows: the outage in progress (until the light is back), else the next one.
 * `lightOn`: actual state, null when the scope has no live data.
 */
export function nextOutage(
  group: GroupSchedule | undefined,
  nowMs: number,
  exp: ExpectedState,
  lightOn: boolean | null = null,
  offSince: number | null = null
): NextOutage {
  // Keep the active scheduled interval visible even when the actual power has not
  // gone out yet, so the card describes the interval that currently covers now.
  if (exp.kind === 'off') return { kind: 'ongoing', start: exp.start, end: exp.end, overdue: false, lightOn };
  if (lightOn === false && exp.kind === 'on') {
    // light is still off after the scheduled end: keep showing that outage until it comes back
    const done = lastOutageToday(group, nowMs);
    // an outage that began after that interval ended is unrelated to it
    if (done && (offSince === null || offSince < done.end)) return { kind: 'ongoing', ...done, overdue: true, lightOn };
  }
  if (exp.kind === 'unknown') return { kind: 'unknown' };
  const start = nextOutageStart(group, nowMs);
  if (start !== null) {
    const after = expectedState(group, start);
    return { kind: 'next', start, end: after.kind === 'off' ? after.end : start };
  }
  const tomorrow = kyivTime(nowMs + 24 * 3600e3).date;
  return { kind: 'none', tomorrowPublished: dayRanges(group, tomorrow) !== null };
}

/** Bounds (epoch ms) of the latest scheduled outage that already ended today. */
function lastOutageToday(group: GroupSchedule | undefined, nowMs: number): { start: number; end: number } | null {
  const t = kyivTime(nowMs);
  const done = dayRanges(group, t.date)
    ?.filter(([, e]) => e <= t.minutes)
    .pop();
  return done ? { start: kyivWallToEpoch(t.date, done[0]), end: kyivWallToEpoch(t.date, done[1]) } : null;
}

/** End of the last finished outage today (for "За графіком · з HH:MM"). */
export function lastOutageEndToday(group: GroupSchedule | undefined, nowMs: number): number | null {
  const t = kyivTime(nowMs);
  const r: Range[] | null = dayRanges(group, t.date);
  const done = r?.filter(([, e]) => e <= t.minutes && e < 1440).pop();
  return done ? done[1] : null;
}

const MONTHS_GEN = [
  'січня',
  'лютого',
  'березня',
  'квітня',
  'травня',
  'червня',
  'липня',
  'серпня',
  'вересня',
  'жовтня',
  'листопада',
  'грудня',
];

/** "Графік оновлено о 16:13" (today) or "… 8 грудня о 16:13" (another day). */
export function updatedLabel(iso: string | null | undefined, nowMs: number): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return null;
  const t = kyivTime(ms);
  const today = kyivTime(nowMs).date;
  if (t.date === today) return `Графік оновлено о ${formatHM(t.minutes)}`;
  const [, m, d] = t.date.split('-').map(Number);
  return `Графік оновлено ${d} ${MONTHS_GEN[m - 1]} о ${formatHM(t.minutes)}`;
}
