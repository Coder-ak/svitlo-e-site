import { useEffect } from 'preact/hooks';
import { scope, state } from '../../api/store';
import { isScopeReady } from '../../api/types';
import { timeLabel } from '../../api/derive';
import { dismissToastByKey, showToast } from './toast';

const SEEN_KEY = 'svitlo-seen-schedule-version';

function seenVersion(): number {
  try {
    return Number(localStorage.getItem(SEEN_KEY)) || 0;
  } catch {
    return 0;
  }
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
    showToast(`Графік змінено о ${timeLabel(Date.parse(changedAt))}`, 'warn', 'schedule-changed');
  }, [version, changed, changedAt, snap === null]);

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
  }, [offline, snap === null]);

  useEffect(() => {
    if (oldData) {
      showToast(`Дані могли застаріти. Остання перевірка о ${confirmedAt ? timeLabel(confirmedAt) : '—'}.`, 'warn', 'old-data');
    } else {
      dismissToastByKey('old-data');
    }
  }, [oldData]);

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
  }, [scheduleStale]);

  return null;
}
