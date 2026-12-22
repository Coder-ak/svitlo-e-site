// Types for the Svitlo Web API (see docs/WEB_API.md). All schedule times are Europe/Kyiv.

export const GROUPS = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2', '5.1', '5.2', '6.1', '6.2'] as const;

export type DataMode = 'live' | 'schedule_only';

/** `["H:MM","H:MM"]`; an end of "0:00" means midnight. */
export type Interval = [string, string];

export interface ScheduleDay {
  date: string; // YYYY-MM-DD, Europe/Kyiv
  /** null = not published / unknown, [] = published, no outages */
  intervals: Interval[] | null;
}

export interface GroupSchedule {
  days: ScheduleDay[];
}

export type GroupsMap = Record<string, GroupSchedule>;

export interface Capabilities {
  actualState: boolean;
  schedule: boolean;
}

export interface Scope {
  id: string;
  area: string;
  part?: string;
  group: string;
  dataMode: DataMode;
  capabilities: Capabilities;
  liveArea?: number;
}

export interface ActualState {
  light: boolean;
  changedAt: string;
}

export interface ScheduleBlock {
  version: number;
  changedAt: string | null;
  current: { groups: GroupsMap } | null;
  previous: { version: number; changedAt: string; groups: GroupsMap } | null;
  changedGroups: string[];
}

export type SourceStatus = 'fresh' | 'stale' | 'unknown';

export interface SourceHealth {
  actual: { status: 'unknown'; lastObservedAt: string | null; lastChangeAt: string | null };
  schedule: { status: SourceStatus; lastSuccessAt: string | null; lastPublishedAt: string | null };
}

export interface Snapshot {
  serverTime: string;
  scope: Scope;
  dataMode: DataMode;
  capabilities: Capabilities;
  /** per-scope actual-state counter (0 for schedule-only) */
  version: number;
  actual: ActualState | null;
  schedule: ScheduleBlock;
  sourceHealth: SourceHealth;
}

export interface ScopeQuery {
  /** 'raduzhnyi' or the client-only marker 'other' (other district, no group chosen yet: never sent to the API) */
  area: string;
  part?: string;
  group?: string;
}

/** True when the scope can be sent to the API (Raduzhnyi, or another district with a chosen group). */
export function isScopeReady(q: ScopeQuery): boolean {
  return q.area !== 'other' || !!q.group;
}

export interface StreamEvent<P = unknown> {
  eventId: string;
  seq: number;
  scope: string;
  type: string;
  version: number;
  eventAt: string;
  payload: P;
}

export interface PingData {
  serverTime: string;
  scopeVersion: number;
  scheduleVersion: number;
}

export interface Preferences {
  actualState: boolean;
  restored: boolean;
  scheduleChanges: boolean;
  reminders: boolean;
  reminderLeadMinutes: number;
  quietHours: { start: string; end: string } | null;
}

export const REMINDER_LEAD_OPTIONS = [5, 10, 15] as const;
export const DEFAULT_REMINDER_LEAD = 10;

/**
 * Raduzhnyi parts. `enabled: false` hides a part from the picker; flip it when the backend/mocks are ready.
 * `live` mirrors the backend (only live parts have actual-state data, notifications and history);
 * the UI still decides from `snapshot.capabilities`, this is only a fallback before the first snapshot.
 */
export const RADUZHNYI_PARTS = [
  { v: '0', title: 'Райдужний 0', desc: 'Будинки 1–11', live: true, enabled: true },
  { v: '1', title: 'Райдужний 1', desc: 'Будинки 12–19 та Гранітна', live: true, enabled: true },
  { v: '2', title: 'Райдужний 2', desc: 'Будинки 20–24', live: true, enabled: true },
] as const;

export function isLivePart(part: string | undefined): boolean {
  return RADUZHNYI_PARTS.some((p) => p.v === part && p.live);
}
