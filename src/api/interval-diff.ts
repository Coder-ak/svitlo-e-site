import type { Range } from './schedule';

/**
 * Return the duration change for a current interval when either boundary
 * matches a previous interval, or null when no previous interval is comparable.
 */
export function intervalDurationDelta(current: Range, previous: Range[] | null | undefined): number | null {
  const [start, end] = current;
  const old = previous?.find(([oldStart, oldEnd]) => oldStart === start || oldEnd === end);
  return old ? end - start - (old[1] - old[0]) : null;
}
