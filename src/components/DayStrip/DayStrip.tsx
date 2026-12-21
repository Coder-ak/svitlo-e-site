import type { DayDiff, Range } from '../../api/schedule';
import { formatHM } from '../../api/schedule';
import { HourCell, halves } from './HourCells';
import './DayStrip.less';

interface Label {
  minutes: number;
  /** interval boundary, % of strip width */
  position: number;
  align: 'start' | 'end';
}

/** Show each interval start, and its end only when the interval is longer than 1.5 hours. */
function labelPositions(ranges: Range[]): Label[] {
  return ranges.flatMap(([start, end]) => {
    const labels: Label[] = [{ minutes: start, position: (start / 1440) * 100, align: 'start' }];
    if (end - start > 150) labels.push({ minutes: end, position: (end / 1440) * 100, align: 'end' });
    return labels;
  });
}

interface Props {
  ranges: Range[];
  diff?: DayDiff | null;
  /** current Kyiv hour (0-23) to outline, or null */
  currentHour: number | null;
  ariaLabel: string;
}

export function DayStrip({ ranges, diff = null, currentHour, ariaLabel }: Props) {
  const h = halves(ranges, diff);
  const labels = labelPositions(ranges);
  return (
    <div class="day-strip">
      <div class="cells" role="img" aria-label={ariaLabel}>
        {Array.from({ length: 24 }, (_, i) => (
          <HourCell key={i} a={h[i * 2]} b={h[i * 2 + 1]} current={i === currentHour} />
        ))}
      </div>
      <div class="labels mono" aria-hidden="true">
        {labels.map((l) => {
          const [hours, minutes] = formatHM(l.minutes).split(':');
          return (
            <span key={`${l.minutes}-${l.align}`} class={`align-${l.align}`} style={{ left: `${l.position}%` }}>
              {Number(hours)}<sup>{minutes}</sup>
            </span>
          );
        })}
      </div>
    </div>
  );
}
