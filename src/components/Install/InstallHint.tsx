import { useState } from 'preact/hooks';
import { isStandalone, platform } from '../../api/push';
import './Install.less';

const KEY = 'svitlo-install-hint-dismissed';

export function InstallHint() {
  const [hidden, setHidden] = useState(() => {
    try {
      return typeof localStorage === 'undefined' || localStorage.getItem(KEY) === '1';
    } catch {
      return true;
    }
  });
  if (typeof window === 'undefined' || hidden || isStandalone()) return null;
  const p = platform();
  if (p === 'other') return null;
  const isIOSChrome = p === 'ios' && /CriOS\//.test(navigator.userAgent);
  const hintPosition = isIOSChrome ? 'ios-chrome' : p;
  const text =
    p === 'ios'
      ? 'Натисніть «Поділитись», потім «На початковий екран».'
      : 'Натисніть «⋮», потім «Встановити застосунок» або «Додати на головний екран».';
  const dismiss = () => {
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
    setHidden(true);
  };
  return (
    <>
      <div class="install-overlay" onClick={dismiss} aria-hidden="true" />
      <aside class={`install-hint ${hintPosition}`} role="note">
        <b>Додайте застосунок на екран</b>
        <div class="m">
          {p === 'ios' ? (
            <>
              Натисніть{' '}
              <svg class="share-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 16V3m0 0-5 5m5-5 5 5M5 13v7h14v-7" />
              </svg>{' '}
              «Поділитись», потім «На початковий екран».
            </>
          ) : text}
        </div>
        <button type="button" class="link" onClick={dismiss}>
          Закрити підказку
        </button>
      </aside>
    </>
  );
}
