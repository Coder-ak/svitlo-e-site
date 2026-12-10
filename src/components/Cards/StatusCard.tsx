import { expectedState, formatDurationUk, formatHM } from '../../api/schedule';
import { groupSchedule, hasActual, lastOutageEndToday, timeLabel } from '../../api/derive';
import type { Snapshot } from '../../api/types';
import './Cards.less';

export function StatusCard({ snapshot, now }: { snapshot: Snapshot; now: number }) {
  const group = groupSchedule(snapshot);
  const exp = expectedState(group, now);

  if (hasActual(snapshot)) {
    const a = snapshot.actual!;
    const since = Date.parse(a.changedAt);
    const schedEnd = !a.light && exp.kind === 'off' ? `, за графіком до ${timeLabel(exp.end)}` : '';
    return (
      <section class={`status-card ${a.light ? 'on' : 'off'}`} role="status">
        <h1>{a.light ? 'Світло є' : 'Світла немає'}</h1>
        <div>{`Вже ${formatDurationUk(now - since)} · з ${timeLabel(since)}${schedEnd}`}</div>
      </section>
    );
  }

  let title = 'Світло має бути';
  let detail = '';
  if (exp.kind === 'off') {
    title = 'Світла має не бути';
    detail = `За графіком · до ${timeLabel(exp.end)}`;
  } else if (exp.kind === 'on') {
    const since = lastOutageEndToday(group, now);
    if (since !== null) detail = `За графіком · з ${formatHM(since)}`;
  } else {
    title = 'Графік ще не опубліковано';
  }
  return (
    <section class="status-card" role="status">
      <h1>{title}</h1>
      {detail && <div>{detail}</div>}
      <span class="badge">Лише графік, немає фактичних даних</span>
    </section>
  );
}
