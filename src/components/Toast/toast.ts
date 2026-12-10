import { signal } from '@preact/signals';

export type ToastKind = 'info' | 'warn' | 'error';

export interface ToastItem {
  id: number;
  /** same key replaces an existing toast instead of stacking */
  key: string;
  text: string;
  kind: ToastKind;
  leaving: boolean;
}

export const toasts = signal<ToastItem[]>([]);

let nextId = 1;
const timers = new Map<number, number>();
const LEAVE_MS = 200;

const AUTO_HIDE_MS: Record<ToastKind, number> = { info: 8000, warn: 8000, error: 10000 };

function clearTimer(id: number): void {
  const t = timers.get(id);
  if (t !== undefined) window.clearTimeout(t);
  timers.delete(id);
}

export function dismissToast(id: number): void {
  const item = toasts.peek().find((t) => t.id === id);
  if (!item || item.leaving) return;
  clearTimer(id);
  toasts.value = toasts.peek().map((t) => (t.id === id ? { ...t, leaving: true } : t));
  timers.set(
    id,
    window.setTimeout(() => {
      timers.delete(id);
      toasts.value = toasts.peek().filter((t) => t.id !== id);
    }, LEAVE_MS)
  );
}

export function dismissAllToasts(): void {
  for (const t of toasts.peek()) dismissToast(t.id);
}

/** Dismiss by key (e.g. when the condition that caused the toast has cleared). */
export function dismissToastByKey(key: string): void {
  for (const t of toasts.peek()) if (t.key === key) dismissToast(t.id);
}

/**
 * Show a fly-out notification over the page content. Tap it, or tap anywhere else, to hide it;
 * it also hides itself after a few seconds. Browser only (no-op during prerender).
 */
export function showToast(text: string, kind: ToastKind = 'info', key: string = text): void {
  if (typeof window === 'undefined') return;
  const existing = toasts.peek().find((t) => t.key === key && !t.leaving);
  if (existing) {
    clearTimer(existing.id);
    toasts.value = toasts.peek().map((t) => (t.id === existing.id ? { ...t, text, kind } : t));
    timers.set(
      existing.id,
      window.setTimeout(() => dismissToast(existing.id), AUTO_HIDE_MS[kind])
    );
    return;
  }
  const id = nextId++;
  toasts.value = [...toasts.peek(), { id, key, text, kind, leaving: false }];
  timers.set(
    id,
    window.setTimeout(() => dismissToast(id), AUTO_HIDE_MS[kind])
  );
}
