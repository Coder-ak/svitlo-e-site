import { useCallback, useEffect, useState } from 'preact/hooks';
import { scope, state } from '../../api/store';
import { isLivePart, isScopeReady } from '../../api/types';
import { ChooseGroup } from '../../components/Shell/ChooseGroup';
import { areaTitle } from '../../api/derive';
import {
  HISTORY_MAX_DAYS,
  HISTORY_STEP_DAYS,
  fetchEvents,
  lastDates,
  perDayHours,
  toOutages,
  totalMs,
  weekdayShort,
} from '../../api/history';
import type { Outage } from '../../api/history';
import { addDays, kyivTime, kyivWallToEpoch, formatHM } from '../../api/schedule';
import { useNow } from '../../hooks/useNow';
import { showToast } from '../../components/Toast/toast';
import { ErrorCard } from '../../components/Shell/ErrorCard';
import { LoadingCover } from '../../components/Shell/LoadingCover';
import { formatDateUk, hoursLabel, shortDuration } from '../../utils/format';
import { clearNotifications, getNotifications } from '../../api/notification-history';
import type { NotificationRecord } from '../../api/notification-history';
import './History.less';

const PAGE = 5;

type View = 'bars' | 'timeline';

function dayLabel(date: string, today: string): string {
  if (date === today) return 'Сьогодні';
  if (date === addDays(today, -1)) return 'Вчора';
  return formatDateUk(date);
}

/** Total outage time for outages that started on `date` (Kyiv); ongoing ones count up to `now`. */
function dayTotalMs(outages: Outage[], date: string, now: number): number {
  return outages.reduce((sum, o) => (kyivTime(o.start).date === date ? sum + ((o.end ?? now) - o.start) : sum), 0);
}

function OutageHistory() {
  const now = useNow();
  const snap = state.value.snapshot;
  const live = snap?.capabilities.actualState ?? isLivePart(scope.value.part);
  const part = scope.value.part ?? '';
  const [view, setView] = useState<View>('bars');
  const [days, setDays] = useState(HISTORY_STEP_DAYS);
  const [outages, setOutages] = useState<Outage[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<null | 'page' | 'more'>(null);
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    document.title = 'Історія · Світло є, чи нема?';
  }, []);

  const load = useCallback(async (d: number, more: boolean) => {
    setLoading(true);
    setError(null);
    try {
      const events = await fetchEvents(d, part);
      setOutages(toOutages(events));
      setDays(d);
      if (more) setShown((n) => n + PAGE);
    } catch (e) {
      console.error('history failed', e);
      setError(more ? 'more' : 'page');
      if (more) showToast('Не вдалося завантажити ще.', 'error', 'history-more');
    } finally {
      setLoading(false);
    }
  }, [part]);

  useEffect(() => {
    setOutages(null);
    setShown(PAGE);
    if (live) void load(HISTORY_STEP_DAYS, false);
  }, [part, live, load]);

  if (!isScopeReady(scope.value)) return <ChooseGroup />;
  if (!live) {
    return (
      <section class="card error-card">
        <h2>Історія доступна лише для Райдужного</h2>
        <div class="m">Для інших груп є тільки графік, без фактичних відключень.</div>
      </section>
    );
  }
  if (error === 'page' && !outages) {
    return <ErrorCard title="Не вдалося завантажити історію" text="Спробуйте ще раз за хвилину." onRetry={() => load(days, false)} />;
  }
  if (!outages) return loading ? <LoadingCover /> : null;

  const today = kyivTime(now).date;
  const weekStart = kyivWallToEpoch(addDays(today, -6), 0);
  const weekOutages = outages.filter((o) => (o.end ?? now) >= weekStart);
  const weekMs = totalMs(outages, weekStart, now);
  const hours = perDayHours(outages, now);
  const week = lastDates(now, 7).reverse();
  const perDayMs = week.map((d) => (hours.get(d) ?? []).reduce((a, b) => a + b, 0) * 60000);
  const max = Math.max(1, ...perDayMs);
  const avg = weekMs / 7;
  const canMore = shown < outages.length || days < HISTORY_MAX_DAYS;
  const timeline = lastDates(now, 11);
  const visibleOutages = outages.slice(0, shown);
  const outageDays = visibleOutages.reduce<{ date: string; outages: Outage[] }[]>((groups, outage) => {
    const date = kyivTime(outage.start).date;
    const last = groups[groups.length - 1];
    if (last?.date === date) last.outages.push(outage);
    else groups.push({ date, outages: [outage] });
    return groups;
  }, []);

  return (
    <>
      <section class="card">
        <div class="h-total">{`${shortDuration(weekMs)} без світла`}</div>
        <div class="m h-sub">{`${weekOutages.length} відключень за тиждень · у середньому ${shortDuration(avg)} на день`}</div>
      </section>

      {view === 'bars' ? (
        <section class="card">
          <div class="bars" role="img" aria-label="Тривалість відключень по днях тижня">
            {week.map((d, i) => (
              <div key={d} class="bar-col">
                <span class="bar-val">{perDayMs[i] ? hoursLabel(perDayMs[i]) : ''}</span>
                <div class="bar" style={{ height: `${Math.max(2, (perDayMs[i] / max) * 110)}px` }} />
                <span class="sm">{weekdayShort(d)}</span>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <section class="card timeline">
          <div class="t-row t-head mono" aria-hidden="true">
            <span class="t-label" />
            <div class="t-cells">
              {Array.from({ length: 24 }, (_, h) => (
                <span key={h}>{h}</span>
              ))}
            </div>
            <span class="t-sum">Σ</span>
          </div>
          {timeline.map((d) => {
            const arr = hours.get(d) ?? new Array(24).fill(0);
            const filled = arr.map((m) => m >= 1);
            const [, mm, dd] = d.split('-');
            return (
              <div class="t-row mono" key={d}>
                <span class="t-label">{`${weekdayShort(d)} ${dd}.${mm}`}</span>
                <div class="t-cells">
                  {filled.map((f, h) => (
                    <i key={h} class={`t-cell${f ? ' filled' : ''}`} />
                  ))}
                </div>
                <span class="t-sum">{filled.filter(Boolean).length}</span>
              </div>
            );
          })}
          <div class="sm caption">Залито – година з відключенням. Σ – годин за день. Точний час нижче.</div>
        </section>
      )}

      <div class="sg view-toggle" role="group" aria-label="Вигляд">
        <button type="button" aria-pressed={view === 'bars'} class={view === 'bars' ? 'active' : ''} onClick={() => setView('bars')}>
          Стовпчики
        </button>
        <button
          type="button"
          aria-pressed={view === 'timeline'}
          class={view === 'timeline' ? 'active' : ''}
          onClick={() => setView('timeline')}
        >
          Лінія часу
        </button>
      </div>

      <section class="card list">
        {outageDays.map(({ date, outages: dayOutages }, dayIndex) => {
          return (
            <div class={`history-day${dayIndex === 0 ? ' first' : ''}`} key={date}>
              <div class="history-day-title">
                <b>{dayLabel(date, today)}</b>{' '}
                <span class="range-duration">
                  ({shortDuration(dayTotalMs(outages, date, now))})
                </span>
              </div>
              {dayOutages.map((o, outageIndex) => {
                const s = kyivTime(o.start);
                const e = o.end ? kyivTime(o.end) : null;
                return (
                  <div class={`row history-day-outage${outageIndex === 0 ? ' first' : ''}`} key={o.start}>
                    <div class="m">
                      {`${formatHM(s.minutes)} – ${e ? formatHM(e.minutes) : 'триває'}`}
                    </div>
                    <span class="badge red">{shortDuration((o.end ?? now) - o.start)}</span>
                  </div>
                );
              })}
            </div>
          );
        })}
      </section>
      <div class="more">
        {canMore ? (
          <button
            type="button"
            class="btn-secondary accent"
            onClick={() => {
              if (shown + PAGE <= outages.length) setShown(shown + PAGE);
              else void load(Math.min(HISTORY_MAX_DAYS, days + HISTORY_STEP_DAYS), true);
            }}
          >
            {error === 'more' ? 'Спробувати ще раз' : 'Завантажити ще'}
          </button>
        ) : (
          <div class="m end">Це всі відключення</div>
        )}
      </div>
      {loading && <LoadingCover />}
    </>
  );
}

function NotificationHistory() {
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [loaded, setLoaded] = useState(false);

  const load = () => {
    void getNotifications().then((items) => {
      setNotifications(items);
      setLoaded(true);
    });
  };

  useEffect(() => {
    load();
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'push') load();
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  const clear = async () => {
    await clearNotifications();
    setNotifications([]);
  };

  return (
    <>
      <section class="card notification-history-head">
        <div class="h-total">Отримані сповіщення</div>
        {notifications.length > 0 && (
          <button type="button" class="text-button" aria-label="Очистити всі сповіщення" title="Очистити всі сповіщення" onClick={() => void clear()}>
            <svg viewBox="0 0 24 24" width="26" height="26" aria-hidden="true" fill="currentColor">
              <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z" />
            </svg>
          </button>
        )}
      </section>
      {!loaded ? (
        <div class="notification-history-empty m" role="status">Завантажуємо…</div>
      ) : notifications.length === 0 ? (
        <section class="card notification-history-empty m">Поки що сповіщень немає.</section>
      ) : (
        <section class="card notification-history-list" aria-label="Отримані сповіщення">
          {notifications.map((item) => (
            <article class="notification-history-item" key={item.id}>
              <div class="notification-history-copy">
                <b>{item.title}</b>
                <div class="m">{item.body}</div>
              </div>
              <time class="sm" dateTime={new Date(item.receivedAt).toISOString()}>
                {new Date(item.receivedAt).toLocaleString('uk-UA', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
            </article>
          ))}
        </section>
      )}
    </>
  );
}

type HistoryTab = 'outages' | 'notifications';

export function History() {
  const [tab, setTab] = useState<HistoryTab>('outages');

  useEffect(() => {
    document.title = 'Історія · Світло є, чи нема?';
  }, []);

  return (
    <div class="history-page">
      <nav class="sg history-tabs" aria-label="Історія">
        <button
          type="button"
          aria-pressed={tab === 'outages'}
          class={tab === 'outages' ? 'active' : ''}
          onClick={() => setTab('outages')}
        >
          Відключення
        </button>
        <button
          type="button"
          aria-pressed={tab === 'notifications'}
          class={tab === 'notifications' ? 'active' : ''}
          onClick={() => setTab('notifications')}
        >
          Сповіщення
        </button>
      </nav>
      <div>
        {tab === 'outages' ? <OutageHistory /> : <NotificationHistory />}
      </div>
    </div>
  );
}
