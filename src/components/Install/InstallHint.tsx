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
      <aside class={`install-hint ${p}`} role="note">
        <b>Додайте застосунок на екран</b>
        <div class="m">{text}</div>
        <button type="button" class="link" onClick={dismiss}>
          Закрити підказку
        </button>
      </aside>
    </>
  );
}
