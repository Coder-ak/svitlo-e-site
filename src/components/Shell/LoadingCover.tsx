import './Shell.less';

export function LoadingCover() {
  return (
    <div class="loading-cover" role="status" aria-live="polite">
      <div class="spinner" />
      <span class="visually-hidden">Завантаження…</span>
    </div>
  );
}

/** In-place loading state while the first data is on its way (shown immediately, no delay). */
export function PageLoading() {
  return (
    <div class="page-loading" role="status" aria-live="polite">
      <div class="spinner" />
      <span class="visually-hidden">Завантаження…</span>
    </div>
  );
}
