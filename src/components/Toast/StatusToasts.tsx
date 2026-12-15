import { useEffect } from 'preact/hooks';
import { scope, state } from '../../api/store';
import { isScopeReady } from '../../api/types';
import { timeLabel } from '../../api/derive';
import { dayRanges, formatHM, kyivTime } from '../../api/schedule';
import { intervalDurationDelta } from '../../api/interval-diff';
import { dismissToastByKey, showToast } from './toast';

const SEEN_KEY = 'svitlo-seen-schedule-version';

function seenVersion(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
}

function formatDurationDelta(minutes: number): string {
  const hours = Math.floor(Math.abs(minutes) / 60);
  const mins = Math.abs(minutes) % 60;
  const duration = [hours ? `${hours} год` : '', mins ? `${mins} хв` : ''].filter(Boolean).join(' ');
  return `${minutes > 0 ? '+' : '−'}${duration}`;
}

function todayScheduleMessage(snap: NonNullable<typeof state.value.snapshot>, group: string): string {
  const today = kyivTime(Date.now()).date;
  const current = dayRanges(snap.schedule.current?.groups[group], today);
  if (!current) return `Графік змінено о ${timeLabel(Date.parse(snap.schedule.changedAt!))}`;

  const previous = dayRanges(snap.schedule.previous?.groups[group], today);
  const intervals = current.map(([start, end]) => {
    const delta = intervalDurationDelta([start, end], previous) ?? 0;
    return `${formatHM(start)}–${formatHM(end)}${delta ? ` (${formatDurationDelta(delta)})` : ''}`;
  });
  return `Сьогодні: ${intervals.length ? intervals.join(', ') : 'немає відключень'}`;
}

/** Turns app state changes into fly-out toasts: schedule changes, offline, old data, stale schedule. */
export function StatusToasts() {
  const s = state.value;
  const snap = s.snapshot;
  const sc = scope.value;
  const version = snap?.schedule.version ?? 0;
  const changedAt = snap?.schedule.changedAt ?? null;
  const group = snap?.scope.group;
  const changed = !!snap?.schedule.previous && !!group && snap.schedule.changedGroups.includes(group);
  const offline = s.connection === 'offline';
  const oldData = !!snap && !offline && s.fromCache && s.fetchFailed;
  const scheduleStale = snap?.sourceHealth.schedule.status === 'stale';
  const lastSuccess = snap?.sourceHealth.schedule.lastSuccessAt ?? null;
  const confirmedAt = s.connectionConfirmedAt;

  // new schedule publication that touches the selected group: announce it once
  useEffect(() => {
    if (!snap || !isScopeReady(sc) || !changed || !changedAt) return;
    if (version <= seenVersion()) return;
    try {
      localStorage.setItem(SEEN_KEY, String(version));
    } catch {
      /* ignore */
    }
    showToast(todayScheduleMessage(snap, group!), 'warn', 'schedule-changed');
  }, [version, changed, changedAt, snap, sc, group]);

  useEffect(() => {
    if (offline && snap) {
      showToast(
        `Немає з’єднання з інтернетом. Показано дані станом на ${timeLabel(confirmedAt ?? Date.parse(snap.serverTime))}.`,
        'warn',
        'offline'
      );
    } else {
      dismissToastByKey('offline');
    }
  }, [offline, snap, confirmedAt]);

  useEffect(() => {
    if (oldData) {
      showToast(`Дані могли застаріти. Остання перевірка о ${confirmedAt ? timeLabel(confirmedAt) : '—'}.`, 'warn', 'old-data');
    } else {
      dismissToastByKey('old-data');
    }
  }, [oldData, confirmedAt]);

  useEffect(() => {
    if (scheduleStale) {
      showToast(
        `Графік міг застаріти.${lastSuccess ? ` Останнє оновлення о ${timeLabel(Date.parse(lastSuccess))}.` : ''}`,
        'warn',
        'schedule-stale'
      );
    } else {
      dismissToastByKey('schedule-stale');
    }
  }, [scheduleStale, lastSuccess]);

  return null;
}
