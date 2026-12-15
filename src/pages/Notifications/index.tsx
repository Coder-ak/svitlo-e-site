import { useEffect } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { enable, needsInstallForPush, push, pushSupported, recheckPermission, sendTest, reconcile } from '../../api/push';
import {
  NOTIFY_BLOCKED_TITLE,
  NOTIFY_IOS_INSTALL_INTRO,
  NOTIFY_IOS_INSTALL_OUTRO,
  NOTIFY_ON_TITLE,
  NOTIFY_UNAVAILABLE_TITLE,
  NOTIFY_UNSUPPORTED_TEXT,
} from '../../copy';
import { IosInstallSteps } from '../../components/Install/IosInstallSteps';
import '../../components/Install/Install.less';

function Blocked() {
  const { route } = useLocation();
  const Group = ({ title, steps }: { title: string; steps: { t: string; h?: string }[] }) => (
    <div class="block-group">
      <div class="block-title">{title}</div>
      {steps.map((st, i) => (
        <div class="block-step" key={st.t}>
          <span class="step-badge">{i + 1}</span>
          <span>
            <b>{st.t}</b>
            {st.h && <div class="m">{st.h}</div>}
          </span>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <section class="card notify-top">
        <BellIcon off />
        <div class="n-title">{NOTIFY_BLOCKED_TITLE}</div>
        <div class="m">Браузер більше не питає дозволу. Увімкніть їх вручну, потім поверніться сюди.</div>
      </section>
      <section class="card">
        <Group
          title="Android, Chrome"
          steps={[
            { t: 'Натисніть іконку біля адреси', h: 'Замок або іконка налаштувань.' },
            { t: 'Відкрийте «Дозволи», потім «Сповіщення»' },
            { t: 'Оберіть «Дозволити»' },
          ]}
        />
        <Group
          title="iPhone"
          steps={[
            { t: 'Налаштування, потім «Сповіщення»', h: 'Знайдіть «Світло є» у списку програм.' },
            { t: 'Увімкніть «Дозволити сповіщення»' },
          ]}
        />
        <Group title="Комп’ютер" steps={[{ t: 'Натисніть замок в адресному рядку' }, { t: 'Увімкніть «Сповіщення»' }]} />
      </section>
      <div class="notify-actions">
        <button
          type="button"
          class="btn-primary"
          onClick={() => {
            // never calls requestPermission(): the browser will not ask again
            if (recheckPermission() === 'granted') void enable();
          }}
        >
          Перевірити ще раз
        </button>
        <button type="button" class="later" onClick={() => route('/settings')}>
          Пізніше
        </button>
      </div>
    </>
  );
}

function BellIcon({ off }: { off?: boolean }) {
  return (
    <svg
      width="48"
      height="48"
      viewBox="0 0 24 24"
      aria-hidden="true"
      fill="none"
      stroke={off ? 'var(--off-text)' : 'var(--accent)'}
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 6H4s2-1 2-6Z" />
      <path d="M10 19a2 2 0 0 0 4 0" />
      {off && <path d="M4 4l16 16" />}
    </svg>
  );
}

const Check = () => (
  <svg
    width="22"
    height="22"
    viewBox="0 0 24 24"
    aria-hidden="true"
    fill="none"
    stroke="var(--on-text)"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
  >
    <circle cx="12" cy="12" r="10" />
    <path d="M7.5 12.5l3 3 6-6.5" />
  </svg>
);

export function Notifications() {
  const { route } = useLocation();
  useEffect(() => {
    document.title = 'Сповіщення · Світло є, чи нема?';
    void reconcile();
  }, []);
  const p = push.value;

  if (!pushSupported() || needsInstallForPush() || !p.enabled) {
    return (
      <section class="card notify-top">
        <BellIcon off />
        <div class="n-title">{NOTIFY_UNAVAILABLE_TITLE}</div>
        <div class="m">
          {needsInstallForPush()
            ? (
                <>
                  {NOTIFY_IOS_INSTALL_INTRO} <IosInstallSteps /> {NOTIFY_IOS_INSTALL_OUTRO}
                </>
              )
            : !p.enabled && pushSupported()
              ? 'Сповіщення тимчасово недоступні. Спробуйте пізніше.'
              : NOTIFY_UNSUPPORTED_TEXT}
        </div>
      </section>
    );
  }
  if (p.permission === 'denied') return <Blocked />;

  if (p.subscribed && p.permission === 'granted') {
    return (
      <>
        <section class="card notify-top">
          <BellIcon />
          <div class="n-title">{NOTIFY_ON_TITLE}</div>
          <div class="m">Так виглядатиме сповіщення:</div>
        </section>
        <section class="card preview" aria-hidden="true">
          <div class="m preview-app">Світло є, чи нема?</div>
          <div class="preview-title">🕯️ Світло зникло</div>
          <div class="preview-body">Відключення з 12:30. За графіком світло має з’явитись о 16:30.</div>
        </section>
        <div class="notify-actions">
          <button type="button" class="btn-primary" disabled={p.busy} onClick={() => void sendTest()}>
            Надіслати тестове сповіщення
          </button>
          {p.testSent && (
            <div class="m" role="status">
              Запит надіслано. Сповіщення має з’явитись за кілька секунд.
            </div>
          )}
          <button type="button" class="btn-secondary" onClick={() => route('/settings')}>
            Налаштувати, про що повідомляти
          </button>
        </div>
      </>
    );
  }

  return (
    <>
      <section class="card notify-top">
        <BellIcon />
        <div class="n-title">Вмикаємо сповіщення?</div>
        <div class="m">Повідомимо, коли:</div>
      </section>
      <section class="card notify-list">
        {['Світло зникло або з’явилось', 'Змінився графік', 'Скоро відключення, час оберете в налаштуваннях'].map((t) => (
          <div class="notify-item" key={t}>
            <Check />
            <span>{t}</span>
          </div>
        ))}
      </section>
      <section class="card allow-note" role="note">
        <b>Що буде далі</b>
        <div class="m">
          Після натискання кнопки браузер покаже системне вікно із запитом. Щоб сповіщення працювали, натисніть у ньому «Дозволити».
        </div>
      </section>
      <div class="notify-actions">
        <button type="button" class="btn-primary" disabled={p.busy} onClick={() => void enable()}>
          Увімкнути сповіщення
        </button>
        <button type="button" class="later" onClick={() => route('/settings')}>
          Пізніше
        </button>
      </div>
    </>
  );
}
