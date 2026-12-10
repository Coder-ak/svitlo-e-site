import { useEffect, useState } from 'preact/hooks';
import { useLocation } from 'preact-iso';
import { isStandalone, push, pushSupported, readPermission } from '../../api/push';
import './Install.less';

const KEY = 'svitlo-notify-hint-dismissed';

/**
 * Shown once the app is opened from the Home Screen (standalone) while notifications are still
 * off: same look as the install hint, pointing the user to Settings.
 */
export function NotifyHint() {
  const { path, route } = useLocation();
  // decided after mount so prerendered and hydrated markup match
  const [eligible, setEligible] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let seen = false;
    try {
      seen = localStorage.getItem(KEY) === '1';
    } catch {
      /* ignore */
    }
    setDismissed(seen);
    setEligible(isStandalone() && pushSupported() && readPermission() === 'default');
  }, []);

  const p = push.value;
  const onSettings = path.startsWith('/settings') || path.startsWith('/notifications');
  if (!eligible || dismissed || !p.enabled || p.subscribed || p.permission !== 'default' || onSettings) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
    setDismissed(true);
  };
  return (
    <>
      <div class="install-overlay" onClick={dismiss} aria-hidden="true" />
      <aside class="install-hint notify" role="note" aria-label="Сповіщення">
        <b>Увімкніть сповіщення</b>
        <div class="m">Перейдіть у налаштування і ввімкніть сповіщення, щоб одразу дізнаватися, коли зникає або з’являється світло.</div>
        <button
          type="button"
          class="btn-primary hint-btn"
          onClick={() => {
            dismiss();
            route('/settings');
          }}
        >
          Перейти до налаштувань
        </button>
        <button type="button" class="link" onClick={dismiss}>
          Пізніше
        </button>
      </aside>
    </>
  );
}
