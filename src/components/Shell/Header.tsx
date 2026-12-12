import './Shell.less';

export function Header({ subtitle, lightOn }: { subtitle: string; lightOn: boolean }) {
  return (
    <header class="app-header">
      <div class="brand" role="img" aria-label="Світло є, чи нема?">
        <span class={`lamp ${lightOn ? 'on' : 'off'}`} aria-hidden="true" />
        <span class="wordmark" aria-hidden="true" />
      </div>
      <p class="subtitle">{subtitle}</p>
    </header>
  );
}
