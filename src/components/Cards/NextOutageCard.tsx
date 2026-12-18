import { Fragment } from 'preact';
import { addDays, dayRanges, formatCompactHours, formatDurationUk, formatRange, kyivTime } from '../../api/schedule';
import type { NextOutage } from '../../api/derive';
import { timeLabel } from '../../api/derive';
import type { GroupSchedule } from '../../api/types';
import { formatDateUk } from '../../utils/format';
import './Cards.less';

interface Props {
  next: NextOutage;
  now: number;
  group: string;
  schedule: GroupSchedule | undefined;
}

export function NextOutageCard({ next, now, group, schedule }: Props) {
  const badge = <span class="badge amber">{`За графіком · група ${group}`}</span>;
  const nowTime = kyivTime(now);
  const today = nowTime.date;
  const tomorrow = addDays(today, 1);
  const featuredStart = next.kind === 'next' ? kyivTime(next.start) : null;
  const upcoming = (schedule?.days ?? [])
    .filter((day) => day.date >= today)
    .flatMap((day) => (dayRanges(schedule, day.date) ?? []).map(([start, end]) => ({
      date: day.date,
      start,
      end,
    })))
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
    .filter((range) => range.date > today || range.start > nowTime.minutes)
    .filter((range) => !(featuredStart?.date === range.date && featuredStart.minutes === range.start));

  const upcomingList = upcoming.length > 0 && (
    <div class="upcoming-ranges" role="list" aria-label="Наступні відключення за графіком">
      {upcoming.map((range, index) => (
        <Fragment key={range.start}>
          {range.date > today && range.date !== upcoming[index - 1]?.date && (
            <div class="upcoming-date">{`${range.date === tomorrow ? 'Завтра, ' : ''}${formatDateUk(range.date)}`}</div>
          )}
          <div class="range" role="listitem">
            {formatRange([range.start, range.end])}{' '}
            <span class="range-duration">({formatCompactHours(range.end - range.start)})</span>
          </div>
        </Fragment>
      ))}
    </div>
  );
  if (next.kind === 'unknown') {
    return (
      <section class="card next-card">
        {badge}
        <div class="range">Графік на сьогодні ще не опубліковано</div>
      </section>
    );
  }
  if (next.kind === 'ongoing') {
    return (
      <section class="card next-card">
        {badge}
        <div class="range">
          {`${timeLabel(next.start)} – ${timeLabel(next.end)} `}
          <span class="range-duration">({formatCompactHours((next.end - next.start) / 60000)})</span>
        </div>
        <div class="m">
          {next.lightOn === true
            ? `Світло поки є · за графіком інтервал до ${timeLabel(next.end)}`
            : next.overdue
            ? 'Відключення триває, світло ще не повернулось'
            : `Відключення триває · залишилось ${formatDurationUk(next.end - now)}`}
        </div>
        {upcomingList}
      </section>
    );
  }
  if (next.kind === 'none') {
    return (
      <section class="card next-card">
        {badge}
        <div class="range">На сьогодні відключень більше немає</div>
        {!next.tomorrowPublished && <div class="m">Наразі немає графіку на наступний день</div>}
        {upcomingList}
      </section>
    );
  }
  const hasEnd = next.end > next.start;
  return (
    <section class="card next-card">
      {badge}
      <div class="range">
        {hasEnd ? `${timeLabel(next.start)} – ${timeLabel(next.end)} ` : timeLabel(next.start)}
        {hasEnd && <span class="range-duration">({formatCompactHours((next.end - next.start) / 60000)})</span>}
      </div>
      <div class="m">{`Наступне відключення · через ${formatDurationUk(next.start - now)}`}</div>
      {upcomingList}
    </section>
  );
}
