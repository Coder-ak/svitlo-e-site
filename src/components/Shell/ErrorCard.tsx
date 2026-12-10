import './Shell.less';

interface Props {
  title: string;
  text: string;
  onRetry: () => void;
}

export function ErrorCard({ title, text, onRetry }: Props) {
  return (
    <section class="card error-card" role="alert">
      <svg viewBox="0 0 24 24" width="40" height="40" aria-hidden="true" fill="none" stroke="var(--muted)" stroke-width="1.8" stroke-linecap="round">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.5v.01" />
      </svg>
      <h2>{title}</h2>
      <div class="m">{text}</div>
      <button type="button" class="btn-primary" onClick={onRetry}>
        Спробувати ще раз
      </button>
    </section>
  );
}
