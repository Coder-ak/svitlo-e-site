import { useEffect } from 'preact/hooks';
import { state, refresh, scope } from '../../api/store';
import { GROUPS, isScopeReady } from '../../api/types';
import { ChooseGroup } from '../../components/Shell/ChooseGroup';
import type { Snapshot } from '../../api/types';
import { addDays, dayRanges, diffGroupDay, formatRange, formatCompactHours, hasChanges, kyivTime } from '../../api/schedule';
import type { DayDiff, Range } from '../../api/schedule';
import { updatedLabel } from '../../api/derive';
import { useNow } from '../../hooks/useNow';
import { HourCell, cellTitle, halves } from '../../components/DayStrip/HourCells';
import { Legend } from '../../components/DayStrip/Legend';
import { ErrorCard } from '../../components/Shell/ErrorCard';
import { PageLoading } from '../../components/Shell/LoadingCover';
import { formatDateUk } from '../../utils/format';
import './Schedule.less';

function rowStatus(r: Range, date: string, today: string, nowMin: number): 'минуло' | 'Триває' | 'Заплановано' {
  if (date > today) return 'Заплановано';
  if (date < today) return 'минуло';
  if (nowMin >= r[1]) return 'минуло';
  if (nowMin >= r[0]) return 'Триває';
  return 'Заплановано';
}

function DaySection({
  snap,
  now,
  date,
  today,
  nowMin,
  title,
}: {
  snap: Snapshot;
  now: number;
  date: string;
  today: string;
  nowMin: number;
  title: string;
}) {
  const cur = snap.schedule.current!.groups;
  const prev = snap.schedule.previous?.groups ?? null;
  const group = snap.scope.group;
  const ranges = dayRanges(cur[group], date);
  const diff = diffGroupDay(cur, prev, group, date);
  // unpublished (null, not "no outages") for every group: no chart, just a label
  const published = GROUPS.some((g) => dayRanges(cur[g], date) !== null);
  const updated = updatedLabel(snap.schedule.changedAt, now);
  const unpublishedText = date > today ? 'Наразі немає графіку на наступний день' : 'Графік на сьогодні ще не опубліковано';

  return (
    <section class="card day-section">
      <div class="day-title-lg">{title} · Група {group}</div>
      {ranges === null ? (
        <div class="m unpublished">{unpublishedText}</div>
      ) : (
        <div class="intervals">
          {ranges.length === 0 && <div class="row m">Відключень не заплановано</div>}
          {ranges.map((r) => {
            const status = rowStatus(r, date, today, nowMin);
            const isAdded = diff.comparable && diff.added.some(([a, b]) => a < r[1] && b > r[0]);
            return (
              <div class="row" key={r[0]}>
                <span>
                  {`${formatRange(r)} `}
                  <span class="range-duration">({formatCompactHours(r[1] - r[0])})</span>
                </span>
                <span class="badges">
                  {isAdded && <span class="badge added-badge">Додано</span>}
                  {status === 'минуло' && <span class="m">{status}</span>}
                  {status === 'Триває' && <span class="badge amber">{status}</span>}
                </span>
              </div>
            );
          })}
        </div>
      )}

      {published && (
        <div class="grid" role="table" aria-label="Графік усіх груп">
          <HourLabels current={date === today ? Math.floor(nowMin / 60) : -1} />
          <div class="grid-body">
            {date === today && <span class="now-column" style={{ '--h': Math.floor(nowMin / 60) }} aria-hidden="true" />}
            {GROUPS.map((g) => {
              const r = dayRanges(cur[g], date);
              const d: DayDiff | null = prev ? diffGroupDay(cur, prev, g, date) : null;
              const h = halves(r, d);
              const changed = d !== null && hasChanges(d);
              return (
                <div class={`grid-row${g === group ? ' mine' : ''}`} role="row" key={g}>
                  <span class={`gname mono${g === group ? ' mine' : ''}`} role="rowheader">
                    {g}
                    {changed && <span class="visually-hidden">: графік змінено</span>}
                  </span>
                  <span class="hours-cells" role="cell">
                    {Array.from({ length: 24 }, (_, i) => (
                      <HourCell key={i} a={h[i * 2]} b={h[i * 2 + 1]} />
                    ))}
                  </span>
                  <span class="gsum mono" role="cell">
                    {totalHours(r)}
                  </span>
                </div>
              );
            })}
          </div>
          <HourLabels current={date === today ? Math.floor(nowMin / 60) : -1} bottom />
        </div>
      )}
      {published && updated && <div class="sm updated">{updated}</div>}
    </section>
  );
}

function HourLabels({ current, bottom = false }: { current: number; bottom?: boolean }) {
  return (
    <div class={`grid-head mono${bottom ? ' bottom' : ''}`} aria-hidden="true">
      <span class="grid-hours">
        {Array.from({ length: 24 }, (_, h) => (
          <span key={h} class={h === current ? 'now' : ''}>
            {h}
          </span>
        ))}
      </span>
      <span class="gsum">{bottom ? '' : 'Σ'}</span>
    </div>
  );
}

/** Total outage hours for a day, rounded to half an hour and as short as possible: "6", "8½", "½". */
function totalHours(ranges: Range[] | null): string {
  if (ranges === null) return '';
  const halfHours = Math.round(ranges.reduce((sum, [s, e]) => sum + (e - s), 0) / 30);
  const whole = Math.floor(halfHours / 2);
  const half = halfHours % 2 ? '½' : '';
  return whole === 0 && half ? half : `${whole}${half}`;
}

export function Schedule() {
  const now = useNow();
  const s = state.value;
  const snap = s.snapshot;

  useEffect(() => {
    document.title = 'Графік · Світло є, чи нема?';
  }, []);

  if (!isScopeReady(scope.value)) return <ChooseGroup />;
  if (!snap) {
    if (s.error)
      return <ErrorCard title="Не вдалося завантажити графік" text="Спробуйте ще раз за хвилину." onRetry={() => refresh('manual')} />;
    return <PageLoading />;
  }
  if (!snap.schedule.current) {
    return (
      <section class="card">
        <div class="m">Графік ще не опубліковано</div>
      </section>
    );
  }

  const t = kyivTime(now);
  const tomorrow = addDays(t.date, 1);
  const prev = snap.schedule.previous;
  const anyChanged = !!prev && snap.schedule.changedGroups.length > 0;

  return (
    <>
      <DaySection snap={snap} now={now} date={t.date} today={t.date} nowMin={t.minutes} title={`Сьогодні, ${formatDateUk(t.date)}`} />
      <DaySection snap={snap} now={now} date={tomorrow} today={t.date} nowMin={t.minutes} title={`Завтра, ${formatDateUk(tomorrow)}`} />
      <div class="legend-wrap">
        {anyChanged ? <Legend /> : <div class="sm">Залито – відключення за графіком, без заливки – світло є.</div>}
      </div>
    </>
  );
}
