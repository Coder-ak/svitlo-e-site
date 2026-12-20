import { useLocation } from 'preact-iso';
import './Shell.less';

const icons = {
  schedule: <path d="M7 2v3M17 2v3M4 8h16M5 4h14a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z" />,
  history: <path d="M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4" />,
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    </>
  ),
};

export const TABS = [
  { path: '/', label: 'Головна', title: 'Світло є, чи нема?' },
  { path: '/schedule', label: 'Графік', title: 'Графік · Світло є, чи нема?' },
  { path: '/history', label: 'Історія', title: 'Історія · Світло є, чи нема?' },
  { path: '/settings', label: 'Налаштування', title: 'Налаштування · Світло є, чи нема?' },
] as const;

export function TabBar({ lightOn }: { lightOn: boolean }) {
  const { path } = useLocation();
  // During direct loads/hydration the router context may briefly report its fallback path.
  const currentPath = typeof window !== 'undefined' ? window.location.pathname.replace(/\/+$/, '') || '/' : path;
  const activeIndex = TABS.findIndex((t) => (t.path === '/' ? currentPath === '/' : currentPath.startsWith(t.path)));
  return (
    <nav class="tab-bar" aria-label="Розділи" style={{ '--tabs': TABS.length, '--i': Math.max(activeIndex, 0) }}>
      <span class="tab-indicator" aria-hidden="true" style={{ opacity: activeIndex < 0 ? 0 : 1 }} />
      {TABS.map((t) => {
        const active = t.path === '/' ? currentPath === '/' : currentPath.startsWith(t.path);
        const key = t.path.slice(1) as keyof typeof icons;
        return (
          <a key={t.path} href={t.path} class={active ? 'active' : ''} aria-current={active ? 'page' : undefined}>
            {t.path === '/' ? (
              <span class={`lamp tab-lamp ${lightOn ? 'on' : 'off'}`} aria-hidden="true" />
            ) : (
              <svg
                viewBox="0 0 24 24"
                width="24"
                height="24"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                stroke-width="1.8"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                {icons[key]}
              </svg>
            )}
            <span>{t.label}</span>
          </a>
        );
      })}
    </nav>
  );
}
