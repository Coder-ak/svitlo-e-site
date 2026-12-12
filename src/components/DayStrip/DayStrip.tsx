import type { DayDiff, Range } from '../../api/schedule';
import { formatHM } from '../../api/schedule';
import { HourCell, halves } from './HourCells';
import './DayStrip.less';

interface Label {
  minutes: number;
  /** left edge of the label box, % of strip width */
  left: number;
}

/** a label may hang over the strip edge by half its text: the colon still sits under the boundary */
const EDGE = 0.5; // % of the strip: keeps the colon (box centre) within 0.5% of the strip end
const LABEL_W = 11; // % of the strip: "00:00" at 11px mono bold plus a little air

/**
 * Boundary labels. The text is centred in its box, so the ":" sits exactly under the boundary whenever
 * the label is not displaced. Where labels would collide or leave the strip they are moved as little as
 * possible: neighbours that touch form a cluster that is centred on its members' boundaries (mean),
 * then clamped so the colon stays on the strip (the text may overhang the edge), merging with the previous cluster if that makes them touch.
 */
function labelPositions(ranges: Range[]): Label[] {
  const marks = Array.from(new Set(ranges.flatMap(([s, e]) => [s, e]))).sort((a, b) => a - b);
  const half = LABEL_W / 2;
  interface Cluster {
    from: number; // index of the first label
    count: number;
    sum: number; // sum of (target centre - index * LABEL_W): all members share one offset
    start: number; // centre of the first label
  }
  const place = (c: Cluster): Cluster => {
    const mean = c.sum / c.count + c.from * LABEL_W;
    return { ...c, start: Math.min(100 - EDGE - (c.count - 1) * LABEL_W, Math.max(EDGE, mean)) };
  };
  const clusters: Cluster[] = [];
  marks.forEach((m, i) => {
    let cur = place({ from: i, count: 1, sum: (m / 1440) * 100 - i * LABEL_W, start: 0 });
    // merge while the previous cluster ends where (or past where) this one starts
    for (
      let prev = clusters[clusters.length - 1];
      prev && prev.start + (prev.count - 1) * LABEL_W + LABEL_W > cur.start;
      prev = clusters[clusters.length - 1]
    ) {
      clusters.pop();
      cur = place({ from: prev.from, count: prev.count + cur.count, sum: prev.sum + cur.sum, start: 0 });
    }
    clusters.push(cur);
  });
  const out: Label[] = [];
  for (const c of clusters) {
    for (let k = 0; k < c.count; k++) {
      out.push({ minutes: marks[c.from + k], left: c.start + k * LABEL_W - half });
    }
  }
  return out;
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
        {labels.map((l) => (
          <span key={l.minutes} style={{ left: `${l.left}%`, width: `${LABEL_W}%` }}>
            {formatHM(l.minutes)}
          </span>
        ))}
      </div>
    </div>
  );
}
