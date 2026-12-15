import { useState } from 'preact/hooks';
import { isStandalone, platform } from '../../api/push';
import { DISMISS_HINT } from '../../copy';
import { IosInstallSteps } from './IosInstallSteps';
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
          {p === 'ios' ? <IosInstallSteps /> : 'Натисніть «⋮», потім «Встановити застосунок» або «Додати на головний екран».'}
        </div>
        <button type="button" class="link" onClick={dismiss}>
          {DISMISS_HINT}
        </button>
      </aside>
    </>
  );
}
