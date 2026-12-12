import type { DayDiff, Range } from '../../api/schedule';

export type Half = 'out' | 'added' | 'removed' | 'none';

function has(ranges: Range[], s: number, e: number): boolean {
  return ranges.some(([a, b]) => a <= s && b >= e);
}

/** 48 half-hour states for a day. `diff` null/not comparable → plain outage fill. */
export function halves(current: Range[] | null, diff: DayDiff | null): Half[] {
  const out: Half[] = [];
  for (let i = 0; i < 48; i++) {
    const s = i * 30;
    const e = s + 30;
    if (diff?.comparable && has(diff.added, s, e)) out.push('added');
    else if (diff?.comparable && has(diff.removed, s, e)) out.push('removed');
    else if (current && has(current, s, e)) out.push('out');
    else out.push('none');
  }
  return out;
}

const label: Record<Half, string> = { out: 'відключення', added: 'додано', removed: 'скорочено або скасовано', none: 'світло є' };

export function HourCell({ a, b, current }: { a: Half; b: Half; current?: boolean }) {
  const solid = a !== 'none' && a === b;
  return (
    <span class={`hcell${solid ? ` solid ${a}` : ''}${current ? ' current' : ''}`}>
      <i class={`half ${a}`} />
      <i class={`half ${b}`} />
    </span>
  );
}

export function cellTitle(a: Half, b: Half): string {
  return a === b ? label[a] : `${label[a]} / ${label[b]}`;
}
