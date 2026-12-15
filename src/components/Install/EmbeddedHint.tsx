import { useEffect, useState } from 'preact/hooks';
import { isEmbeddedBrowser } from '../../api/push';
import { DISMISS_HINT, EMBEDDED_TEXT, EMBEDDED_TITLE } from '../../copy';
import './Install.less';

/**
 * Shown on every load (any route) when the site is opened inside another app's WebView.
 * Dismissal lasts only for the current page view. Decided after mount to keep prerender markup stable.
 */
export function EmbeddedHint() {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(isEmbeddedBrowser()), []);
  if (!show) return null;
  const dismiss = () => setShow(false);
  return (
    <>
      <div class="install-overlay embedded" onClick={dismiss} aria-hidden="true" />
      <aside class="install-hint embedded" role="note">
        <b>{EMBEDDED_TITLE}</b>
        <div class="m">{EMBEDDED_TEXT}</div>
        <button type="button" class="link" onClick={dismiss}>
          {DISMISS_HINT}
        </button>
      </aside>
    </>
  );
}
