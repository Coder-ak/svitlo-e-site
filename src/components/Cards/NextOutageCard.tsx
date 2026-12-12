import { formatCompactHours, formatDurationUk } from '../../api/schedule';
import type { NextOutage } from '../../api/derive';
import { timeLabel } from '../../api/derive';
import './Cards.less';

export function NextOutageCard({ next, now, group }: { next: NextOutage; now: number; group: string }) {
  const badge = <span class="badge amber">{`За графіком · група ${group}`}</span>;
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
      </section>
    );
  }
  if (next.kind === 'none') {
    return (
      <section class="card next-card">
        {badge}
        <div class="range">На сьогодні відключень більше немає</div>
        {!next.tomorrowPublished && <div class="m">Наразі немає графіку на наступний день</div>}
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
    </section>
  );
}
