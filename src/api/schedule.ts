import type { GroupSchedule, GroupsMap, Interval, ScheduleDay, Snapshot } from './types';

/** Half-open range in minutes from local (Kyiv) midnight: [start, end), 0 <= start < end <= 1440. */
export type Range = [number, number];

const TZ = 'Europe/Kyiv';

// ---- Interval parsing -------------------------------------------------------

export function parseHM(value: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value);
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Convert API intervals to merged, sorted minute ranges. An end of "0:00" is midnight (1440). */
export function toRanges(intervals: Interval[]): Range[] {
  const out: Range[] = [];
  for (const [s, e] of intervals) {
    const start = parseHM(s);
    let end = parseHM(e);
    if (Number.isNaN(start) || Number.isNaN(end)) continue;
    if (end === 0) end = 1440;
    if (end > start) out.push([start, end]);
  }
  return mergeRanges(out);
}

export function mergeRanges(ranges: Range[]): Range[] {
  const sorted = ranges.map((r) => [...r] as Range).sort((a, b) => a[0] - b[0]);
  const out: Range[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else out.push(r);
  }
  return out;
}

export function intersectRanges(a: Range[], b: Range[]): Range[] {
  const out: Range[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const s = Math.max(a[i][0], b[j][0]);
    const e = Math.min(a[i][1], b[j][1]);
    if (s < e) out.push([s, e]);
    if (a[i][1] < b[j][1]) i++;
    else j++;
  }
  return out;
}

/** a − b */
export function subtractRanges(a: Range[], b: Range[]): Range[] {
  const out: Range[] = [];
  for (const [s0, e] of a) {
    let s = s0;
    for (const [bs, be] of b) {
      if (be <= s || bs >= e) continue;
      if (bs > s) out.push([s, bs]);
      s = Math.max(s, be);
      if (s >= e) break;
    }
    if (s < e) out.push([s, e]);
  }
  return out;
}

// ---- Europe/Kyiv time -------------------------------------------------------

const partsFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: TZ,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

export interface KyivTime {
  date: string; // YYYY-MM-DD
  minutes: number; // minutes since local midnight
  seconds: number;
}

export function kyivTime(ms: number): KyivTime {
  const p: Record<string, string> = {};
  for (const part of partsFmt.formatToParts(new Date(ms))) p[part.type] = part.value;
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    minutes: Number(p.hour) * 60 + Number(p.minute),
    seconds: Number(p.second),
  };
}

function offsetMinutes(ms: number): number {
  const t = kyivTime(ms);
  const [y, mo, d] = t.date.split('-').map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, 0, t.minutes, t.seconds);
  return Math.round((asUtc - Math.floor(ms / 1000) * 1000) / 60000);
}

/** Epoch ms for a Kyiv wall-clock date + minutes (DST-safe; minutes may be 1440). */
export function kyivWallToEpoch(date: string, minutes: number): number {
  const [y, mo, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, mo - 1, d, 0, minutes, 0);
  let ms = guess - offsetMinutes(guess) * 60000;
  ms = guess - offsetMinutes(ms) * 60000; // second pass settles around transitions
  return ms;
}

export function addDays(date: string, n: number): string {
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1, d + n)).toISOString().slice(0, 10);
}

// ---- Schedule lookups -------------------------------------------------------

export function findDay(group: GroupSchedule | undefined, date: string): ScheduleDay | undefined {
  return group?.days.find((d) => d.date === date);
}

/** Minute ranges for a day; `null` when unpublished/unknown (never treated as empty). */
export function dayRanges(group: GroupSchedule | undefined, date: string): Range[] | null {
  const day = findDay(group, date);
  if (!day || day.intervals === null) return null;
  return toRanges(day.intervals);
}

export type ExpectedState =
  | { kind: 'unknown' }
  | { kind: 'on'; nextStart: number | null } // epoch ms of next outage start (null: none known)
  | { kind: 'off'; start: number; end: number }; // epoch ms bounds of the current outage (may span midnight)

/** Expected (schedule-derived) state at `nowMs`. Never a statement about actual power. */
export function expectedState(group: GroupSchedule | undefined, nowMs: number): ExpectedState {
  const now = kyivTime(nowMs);
  const today = dayRanges(group, now.date);
  if (today === null) return { kind: 'unknown' };

  const cur = today.find(([s, e]) => now.minutes >= s && now.minutes < e);
  if (cur) {
    let start = kyivWallToEpoch(now.date, cur[0]);
    let end = kyivWallToEpoch(now.date, cur[1]);
    // continues into tomorrow's first interval
    if (cur[1] === 1440) {
      const next = dayRanges(group, addDays(now.date, 1));
      if (next && next[0] && next[0][0] === 0) end = kyivWallToEpoch(addDays(now.date, 1), next[0][1]);
    }
    // started on previous day's last interval
    if (cur[0] === 0) {
      const prev = dayRanges(group, addDays(now.date, -1));
      const last = prev?.[prev.length - 1];
      if (last && last[1] === 1440) start = kyivWallToEpoch(addDays(now.date, -1), last[0]);
    }
    return { kind: 'off', start, end };
  }
  return { kind: 'on', nextStart: nextOutageStart(group, nowMs) };
}

/** Epoch ms of the next outage start after `nowMs` within published days (today, tomorrow). */
export function nextOutageStart(group: GroupSchedule | undefined, nowMs: number): number | null {
  const now = kyivTime(nowMs);
  const today = dayRanges(group, now.date);
  const later = today?.find(([s]) => s > now.minutes);
  if (later) return kyivWallToEpoch(now.date, later[0]);
  const tomorrow = addDays(now.date, 1);
  const next = dayRanges(group, tomorrow);
  const first = next?.[0];
  if (!first) return null;
  // a tomorrow interval starting at 0:00 that continues today's last interval is not a new start
  const lastToday = today?.[today.length - 1];
  const continues = first[0] === 0 && lastToday && lastToday[1] === 1440;
  const cand = continues ? next[1] : first;
  return cand ? kyivWallToEpoch(tomorrow, cand[0]) : null;
}

// ---- Diff between current and previous publication --------------------------

export interface DayDiff {
  comparable: boolean;
  unchanged: Range[];
  added: Range[];
  removed: Range[];
}

/** `null` intervals on either side mean "unknown": not comparable, never highlighted. */
export function diffDay(current: Range[] | null, previous: Range[] | null): DayDiff {
  if (current === null || previous === null) {
    return { comparable: false, unchanged: current ?? [], added: [], removed: [] };
  }
  return {
    comparable: true,
    unchanged: intersectRanges(current, previous),
    added: subtractRanges(current, previous),
    removed: subtractRanges(previous, current),
  };
}

export function diffGroupDay(
  current: GroupsMap | undefined,
  previous: GroupsMap | undefined | null,
  group: string,
  date: string,
): DayDiff {
  const cur = dayRanges(current?.[group], date);
  if (!previous) return { comparable: false, unchanged: cur ?? [], added: [], removed: [] };
  return diffDay(cur, dayRanges(previous[group], date));
}

export function hasChanges(d: DayDiff): boolean {
  return d.comparable && (d.added.length > 0 || d.removed.length > 0);
}

// ---- Formatting -------------------------------------------------------------

export function formatHM(minutes: number): string {
  const m = minutes >= 1440 ? 0 : minutes; // midnight is shown as 00:00, never 24:00
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export function formatRange([s, e]: Range): string {
  return `${formatHM(s)} – ${formatHM(e)}`;
}

/** Compact duration in hours: 7½, 2¼, or 0.1 when not an exact quarter hour. */
export function formatCompactHours(minutes: number): string {
  const total = Math.max(0, Math.round(minutes));
  const hours = Math.floor(total / 60);
  const remainder = total % 60;
  if (remainder === 0) return String(hours);
  if (remainder === 15) return `${hours}¼`;
  if (remainder === 30) return `${hours}½`;
  if (remainder === 45) return `${hours}¾`;
  return (total / 60).toFixed(1).replace(/\.0$/, '');
}

export function formatRangeWithDuration(range: Range): string {
  return `${formatRange(range)} (${formatCompactHours(range[1] - range[0])})`;
}

/** "5 год 35 хв" (status cards) or "5 г 35 хв" (lists). Rounds down to minutes. */
export function formatDurationUk(ms: number, short = false): string {
  const total = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  const hu = short ? 'г' : 'год';
  if (h && m) return `${h} ${hu} ${m} хв`;
  if (h) return `${h} ${hu}`;
  return `${m} хв`;
}

// ---- Snapshot validation ----------------------------------------------------

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === 'object' && x !== null;
}

function validGroups(g: unknown): boolean {
  if (!isObj(g)) return false;
  return Object.values(g).every(
    (v) =>
      isObj(v) &&
      Array.isArray(v.days) &&
      v.days.every(
        (d) => isObj(d) && typeof d.date === 'string' && (d.intervals === null || Array.isArray(d.intervals)),
      ),
  );
}

export function isValidSnapshot(x: unknown): x is Snapshot {
  if (!isObj(x)) return false;
  const { scope, schedule, capabilities, sourceHealth } = x as Record<string, unknown>;
  if (!isObj(scope) || typeof scope.id !== 'string' || typeof scope.group !== 'string') return false;
  if (!isObj(capabilities) || typeof capabilities.actualState !== 'boolean') return false;
  if (typeof x.version !== 'number' || typeof x.serverTime !== 'string') return false;
  if (x.actual !== null && !(isObj(x.actual) && typeof x.actual.light === 'boolean')) return false;
  if (!isObj(schedule) || typeof schedule.version !== 'number') return false;
  if (schedule.current !== null && !(isObj(schedule.current) && validGroups(schedule.current.groups))) return false;
  if (schedule.previous !== null && !(isObj(schedule.previous) && validGroups(schedule.previous.groups))) return false;
  if (!isObj(sourceHealth) || !isObj(sourceHealth.schedule)) return false;
  return true;
}
