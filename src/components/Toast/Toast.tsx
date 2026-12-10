import { useEffect } from 'preact/hooks';
import { dismissAllToasts, dismissToast, toasts } from './toast';
import './Toast.less';

export function ToastHost() {
  useEffect(() => {
    // touching any other part of the screen hides the notifications (the touch still reaches its target)
    const onPointer = () => {
      if (toasts.peek().length) dismissAllToasts();
    };
    document.addEventListener('pointerdown', onPointer, true);
    return () => document.removeEventListener('pointerdown', onPointer, true);
  }, []);

  const list = toasts.value;
  if (!list.length) return null;
  return (
    <div class="toast-host">
      {list.map((t) => (
        <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'}>
          <button type="button" class={`toast ${t.kind}${t.leaving ? ' leaving' : ''}`} onClick={() => dismissToast(t.id)}>
            {t.text}
          </button>
        </div>
      ))}
    </div>
  );
}
