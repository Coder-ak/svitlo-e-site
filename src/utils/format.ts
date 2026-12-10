const MONTHS = ['січня', 'лютого', 'березня', 'квітня', 'травня', 'червня', 'липня', 'серпня', 'вересня', 'жовтня', 'листопада', 'грудня'];

/** "2026-12-06" -> "6 грудня" */
export function formatDateUk(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]}`;
}

/** ms → "2 г 5 хв" / "1,3 г" style used in lists (decimal comma for fractions of an hour above 1h not used; exact h/min). */
export function shortDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 60000));
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h && m) return `${h} г ${m} хв`;
  if (h) return `${h} г`;
  return `${m} хв`;
}

/** hours with a decimal comma for bar labels: 1.3 -> "1,3 г" */
export function hoursLabel(ms: number): string {
  const h = Math.round((ms / 3600000) * 10) / 10;
  return `${String(h).replace('.', ',')} г`;
}
