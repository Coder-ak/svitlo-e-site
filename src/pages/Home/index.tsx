import { useEffect } from 'preact/hooks';
import { state, refresh, scope, siteMessage } from '../../api/store';
import { isScopeReady } from '../../api/types';
import { ChooseGroup } from '../../components/Shell/ChooseGroup';
import { addDays, expectedState, dayRanges, diffGroupDay, hasChanges, kyivTime } from '../../api/schedule';
import { groupSchedule, hasActual, nextOutage, updatedLabel } from '../../api/derive';
import { useNow } from '../../hooks/useNow';
import { StatusCard } from '../../components/Cards/StatusCard';
import { MessageCard } from '../../components/Cards/MessageCard';
import { NextOutageCard } from '../../components/Cards/NextOutageCard';
import { DayStrip } from '../../components/DayStrip/DayStrip';
import { Legend } from '../../components/DayStrip/Legend';
import { InstallHint } from '../../components/Install/InstallHint';
import { ErrorCard } from '../../components/Shell/ErrorCard';
import { PageLoading } from '../../components/Shell/LoadingCover';
import { formatDateUk } from '../../utils/format';

export function Home() {
  const now = useNow();
  const s = state.value;
  const snap = s.snapshot;

  useEffect(() => {
    document.title = 'Світло є, чи нема?';
  }, []);

  if (!isScopeReady(scope.value)) return <ChooseGroup />;
  if (!snap) {
    if (s.error === 'offline') {
      return (
        <ErrorCard
          title="Немає з’єднання з інтернетом"
          text="Дані з’являться, щойно з’єднання відновиться."
          onRetry={() => refresh('manual')}
        />
      );
    }
    if (s.error === 'failed') {
      return (
        <ErrorCard
          title="Не вдалося завантажити дані"
          text="Перевірте з’єднання з інтернетом і спробуйте ще раз."
          onRetry={() => refresh('manual')}
        />
      );
    }
    return <PageLoading />;
  }

  const group = groupSchedule(snap);
  const exp = expectedState(group, now);
  const actual = hasActual(snap) ? snap.actual : null;
  const changedAt = actual ? Date.parse(actual.changedAt) : NaN;
  const next = nextOutage(group, now, exp, actual ? actual.light : null, Number.isNaN(changedAt) ? null : changedAt);
  const t = kyivTime(now);
  const ranges = dayRanges(group, t.date);
  const prev = snap.schedule.previous?.groups ?? null;
  const updated = updatedLabel(snap.schedule.changedAt, now);
  const diff = prev ? diffGroupDay(snap.schedule.current?.groups, prev, snap.scope.group, t.date) : null;

  // tomorrow is shown only once it has been published
  const tomorrow = addDays(t.date, 1);
  const tomorrowRanges = dayRanges(group, tomorrow);
  const tomorrowDiff = prev ? diffGroupDay(snap.schedule.current?.groups, prev, snap.scope.group, tomorrow) : null;

  return (
    <>
      <StatusCard snapshot={snap} now={now} />
      <NextOutageCard next={next} now={now} group={snap.scope.group} schedule={group} />
      <section class="card">
        <div class="day-title">{`Сьогодні, ${formatDateUk(t.date)}`}</div>
        {ranges === null ? (
          <div class="m">Графік на сьогодні ще не опубліковано</div>
        ) : (
          <>
            <DayStrip ranges={ranges} diff={diff} currentHour={Math.floor(t.minutes / 60)} ariaLabel="Графік відключень на сьогодні" />
            {diff && hasChanges(diff) && <Legend />}
          </>
        )}
        {/* tomorrow is shown in the same card once it has been published */}
        {tomorrowRanges !== null && (
          <div class="day-block">
            <div class="day-title">{`Завтра, ${formatDateUk(tomorrow)}`}</div>
            <DayStrip ranges={tomorrowRanges} diff={tomorrowDiff} currentHour={null} ariaLabel="Графік відключень на завтра" />
            {tomorrowDiff && hasChanges(tomorrowDiff) && !(diff && hasChanges(diff)) && <Legend />}
          </div>
        )}
        {updated && <div class="sm updated">{updated}</div>}
      </section>
      {siteMessage.value && <MessageCard html={siteMessage.value} />}
      <InstallHint />
    </>
  );
}
