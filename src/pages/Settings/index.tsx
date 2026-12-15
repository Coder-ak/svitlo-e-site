import { useEffect } from 'preact/hooks';
import { useSignal } from '@preact/signals';
import { scope, setScope, state } from '../../api/store';
import { GROUPS, RADUZHNYI_PARTS, REMINDER_LEAD_OPTIONS, isLivePart, isScopeReady } from '../../api/types';
import {
  QUIET_HOURS,
  disable,
  enable,
  isEmbeddedBrowser,
  moveToScope,
  needsInstallForPush,
  push,
  pushSupported,
  reconcile,
  sendTest,
  updatePrefs,
} from '../../api/push';
import {
  EMBEDDED_TEXT,
  EMBEDDED_TITLE,
  NOTIFY_BLOCKED_TITLE,
  NOTIFY_IOS_INSTALL_INTRO,
  NOTIFY_IOS_INSTALL_OUTRO,
  NOTIFY_OFF_TITLE,
  NOTIFY_ON_TITLE,
  NOTIFY_UNAVAILABLE_TITLE,
  NOTIFY_UNSUPPORTED_TEXT,
} from '../../copy';
import { IosInstallSteps } from '../../components/Install/IosInstallSteps';
import { theme } from '../../theme';
import type { Theme } from '../../theme';
import './Settings.less';

function Toggle({
  label,
  desc,
  on,
  disabled,
  onChange,
}: {
  label: string;
  desc?: string;
  on: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <div class={`row${disabled ? ' dis' : ''}`}>
      <span class="tg-label">
        {label}
        {desc && <div class="sm">{desc}</div>}
      </span>
      <button type="button" class="tg" aria-pressed={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
        <i />
      </button>
    </div>
  );
}

function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { v: T; t: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div class="sg seg-margin" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          type="button"
          key={o.v}
          role="radio"
          aria-checked={o.v === value}
          class={o.v === value ? 'active' : ''}
          onClick={() => onChange(o.v)}
        >
          {o.t}
        </button>
      ))}
    </div>
  );
}

function RadioIcon({ checked }: { checked: boolean }) {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      aria-hidden="true"
      fill="none"
      stroke={checked ? 'var(--accent)' : 'var(--control-border)'}
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <circle cx="14" cy="14" r="11" />
      {checked && <path d="M9 14.5l3.5 3.5L19 11" />}
    </svg>
  );
}

const LAST_GROUP_KEY = 'svitlo-last-group';

function NotificationsCard({ ready }: { ready: boolean }) {
  const p = push.value;
  if (isEmbeddedBrowser()) {
    return (
      <section class="card warn">
        <b>{EMBEDDED_TITLE}</b>
        <div class="m card-text">{EMBEDDED_TEXT}</div>
      </section>
    );
  }
  if (needsInstallForPush()) {
    return (
      <section class="card warn">
        <b>{NOTIFY_UNAVAILABLE_TITLE}</b>
        <div class="m card-text">{NOTIFY_IOS_INSTALL_INTRO} <IosInstallSteps /> {NOTIFY_IOS_INSTALL_OUTRO}</div>
      </section>
    );
  }
  if (!pushSupported()) {
    return (
      <section class="card warn">
        <b>{NOTIFY_UNAVAILABLE_TITLE}</b>
        <div class="m card-text">{NOTIFY_UNSUPPORTED_TEXT}</div>
      </section>
    );
  }
  if (!ready) {
    return (
      <section class="card warn">
        <b>{NOTIFY_OFF_TITLE}</b>
        <div class="m card-text">Спочатку оберіть групу: сповіщення надсилаються для вашої групи.</div>
      </section>
    );
  }
  if (p.permission === 'denied') {
    return (
      <section class="card warn">
        <b>{NOTIFY_BLOCKED_TITLE}</b>
        <div class="m card-text with-btn">Браузер більше не питає дозволу. Увімкніть їх вручну в налаштуваннях браузера.</div>
        <a class="btn-primary" href="/notifications">
          Як увімкнути
        </a>
      </section>
    );
  }
  if (p.subscribed) {
    return (
      <section class="card">
        <b>{NOTIFY_ON_TITLE}</b>
        <div class="m card-text with-btn">Налаштуйте нижче, про що повідомляти.</div>
        {/* TEST-ONLY: remove together with sendTest() after the testing period */}
        <button type="button" class="btn-secondary" disabled={p.busy} onClick={() => void sendTest()}>
          Надіслати тестове сповіщення
        </button>
        {p.testSent && (
          <div class="m card-text" role="status">
            Надіслано. Сповіщення має з’явитись за кілька секунд.
          </div>
        )}
        <button type="button" class="btn-secondary stack" disabled={p.busy} onClick={() => void disable()}>
          Вимкнути сповіщення
        </button>
      </section>
    );
  }
  return (
    <section class="card warn">
      <b>{NOTIFY_OFF_TITLE}</b>
      <div class="m card-text with-btn">
        Після натискання кнопки браузер покаже системне вікно. Щоб отримувати сповіщення, натисніть у ньому «Дозволити».
      </div>
      <button type="button" class="btn-primary" disabled={p.busy} onClick={() => void enable()}>
        Підписатися на сповіщення
      </button>
    </section>
  );
}

export function Settings() {
  const themeSig = useSignal<Theme>(theme.get());
  const sc = scope.value;
  const p = push.value;
  const snap = state.value.snapshot;
  const other = sc.area === 'other';
  const ready = isScopeReady(sc);
  const hasPart = !other && !!sc.part;
  const live = ready && (snap?.capabilities.actualState ?? isLivePart(sc.part));
  // preferences only matter once a subscription exists for a known scope
  const prefsOff = !ready || !p.subscribed;

  useEffect(() => {
    document.title = 'Налаштування · Світло є, чи нема?';
    void reconcile();
  }, []);

  const changeScope = (next: typeof sc) => {
    setScope(next);
    if (isScopeReady(next)) void moveToScope(next);
  };

  const lastGroup = () => {
    try {
      return localStorage.getItem(LAST_GROUP_KEY) || '';
    } catch {
      return '';
    }
  };

  return (
    <>
      <section class="card">
        <b>Район</b>
        <Segmented
          label="Район"
          value={other ? 'other' : 'raduzhnyi'}
          options={[
            { v: 'raduzhnyi', t: 'Райдужний' },
            { v: 'other', t: 'Інший район' },
          ]}
          onChange={(v) => {
            if (v === 'other') {
              const g = lastGroup();
              changeScope(g ? { area: 'other', group: g } : { area: 'other' });
            } else {
              changeScope({ area: 'raduzhnyi' });
            }
          }}
        />
        <div class="sm">
          {other
            ? 'Лише графік, без фактичних даних про відключення.'
            : 'Для Райдужного група завжди 3.1. Є фактичні відключення в реальному часі.'}
        </div>
      </section>

      {other ? (
        <section class="card">
          <b>Моя група</b>
          <div class="wrap group-chips" role="group" aria-label="Моя група">
            {GROUPS.map((g) => (
              <button
                type="button"
                key={g}
                class={`q${sc.group === g ? ' on' : ''}`}
                aria-pressed={sc.group === g}
                onClick={() => {
                  try {
                    localStorage.setItem(LAST_GROUP_KEY, g);
                  } catch {
                    /* ignore */
                  }
                  changeScope({ area: 'other', group: g });
                }}
              >
                {g}
              </button>
            ))}
          </div>
        </section>
      ) : (
        <>
          <section class="card">
            <b>Частина Райдужного</b>
            <div class="sm part-hint">Оберіть, де ви живете: від цього залежать фактичні відключення.</div>
            {RADUZHNYI_PARTS.filter((o) => o.enabled).map((o) => (
              <button
                type="button"
                key={o.v}
                aria-pressed={sc.part === o.v}
                class={`radio${sc.part === o.v ? ' selected' : ''}`}
                onClick={() => changeScope({ area: 'raduzhnyi', part: o.v })}
              >
                <span>
                  <b>{o.title}</b>
                  {o.desc && <div class="sm">{o.desc}</div>}
                </span>
                <RadioIcon checked={sc.part === o.v} />
              </button>
            ))}
          </section>
          {!hasPart && (
            <section class="card warn">
              <b>Частину не вибрано</b>
              <div class="m card-text">
                Поки частину не вибрано, показуємо лише загальний графік. Фактичних відключень і сповіщень про світло немає.
              </div>
            </section>
          )}
        </>
      )}

      <NotificationsCard ready={ready} />

      <section class="card tight">
        {!other && (
          <Toggle
            label="Світло зникло або з’явилось"
            desc="Фактичний стан, лише Райдужний"
            on={live && p.prefs.actualState}
            disabled={prefsOff || !live}
            onChange={(v) => void updatePrefs({ actualState: v, restored: true })}
          />
        )}
        <Toggle
          label="Зміна графіка"
          on={p.prefs.scheduleChanges}
          disabled={prefsOff}
          onChange={(v) => void updatePrefs({ scheduleChanges: v })}
        />
      </section>

      <section class="card">
        <div class="reminders-row">
          <Toggle
            label="Попередження про відключення"
            desc="Нагадаємо перед початком відключення за графіком"
            on={p.prefs.reminders}
            disabled={prefsOff}
            onChange={(v) => void updatePrefs({ reminders: v })}
          />
        </div>
        <div class="m lead-label">Попередити за</div>
        <div class="wrap" role="group" aria-label="Попередити за">
          {REMINDER_LEAD_OPTIONS.map((m) => (
            <button
              type="button"
              key={m}
              class={`q${p.prefs.reminderLeadMinutes === m ? ' on' : ''}`}
              aria-pressed={p.prefs.reminderLeadMinutes === m}
              disabled={prefsOff || !p.prefs.reminders}
              onClick={() => void updatePrefs({ reminderLeadMinutes: m })}
            >
              {`${m} хв`}
            </button>
          ))}
        </div>
      </section>

      <section class="card tight">
        <Toggle
          label={`Тихий режим ${QUIET_HOURS.start} – ${QUIET_HOURS.end}`}
          on={p.prefs.quietHours !== null}
          disabled={prefsOff}
          onChange={(v) => void updatePrefs({ quietHours: v ? QUIET_HOURS : null })}
        />
      </section>

      <section class="card">
        <b>Тема</b>
        <Segmented<Theme>
          label="Тема"
          value={themeSig.value}
          options={[
            { v: 'system', t: 'Системна' },
            { v: 'light', t: 'Світла' },
            { v: 'dark', t: 'Темна' },
          ]}
          onChange={(v) => {
            theme.set(v);
            themeSig.value = v;
          }}
        />
        <div class="sm">Системна повторює налаштування вашого пристрою.</div>
      </section>

      <section class="card">
        <b>Про застосунок</b>
        <div class="about-rows">
          {[
            ['Telegram-бот', '@SvitloeRadujnyBot', 'https://t.me/SvitloeRadujnyBot'],
            ['Вихідний код', 'GitHub', 'https://github.com/Coder-ak/svitlo-e-site'],
            ['Ліцензія', 'ISC', 'https://github.com/Coder-ak/svitlo-e-site/blob/master/LICENSE'],
          ].map(([label, text, href]) => (
            <div class="about-row" key={label}>
              <span>{label}</span>
              <span class="about-link">
                <a href={href} target="_blank" rel="noopener noreferrer">
                  {text}
                </a>
              </span>
            </div>
          ))}
        </div>
        <div class="legal">
          <div class="legal-line">
            Copyright © 2026{' '}
            <a href="https://coderak.net/" target="_blank" rel="noopener noreferrer">
              Coder_AK
            </a>
          </div>
          <div class="legal-line">
            <a href="https://www.vecteezy.com/free-vector/light-bulb" target="_blank" rel="noopener noreferrer">
              Light Bulb Vectors by Vecteezy
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
