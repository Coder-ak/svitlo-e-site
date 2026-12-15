import { LocationProvider, Router, Route, prerender as ssr } from 'preact-iso';
import { render } from 'preact';
import { useEffect } from 'preact/hooks';
import '@fontsource/inter/latin-400.css';
import '@fontsource/inter/latin-600.css';
import '@fontsource/inter/latin-700.css';
import '@fontsource/inter/cyrillic-400.css';
import '@fontsource/inter/cyrillic-600.css';
import '@fontsource/inter/cyrillic-700.css';

import { state, start, refresh } from './api/store';
import { reconcile, registerServiceWorker, watchPermission } from './api/push';
import { areaTitle } from './api/derive';
import { scope } from './api/store';
import { Header } from './components/Shell/Header';
import { TabBar } from './components/Shell/TabBar';
import { ToastHost } from './components/Toast/Toast';
import { NotifyHint } from './components/Install/NotifyHint';
import { EmbeddedHint } from './components/Install/EmbeddedHint';
import { StatusToasts } from './components/Toast/StatusToasts';
import { LoadingCover } from './components/Shell/LoadingCover';
import { Home } from './pages/Home/index';
import { Schedule } from './pages/Schedule/index';
import { History } from './pages/History/index';
import { Settings } from './pages/Settings/index';
import { Notifications } from './pages/Notifications/index';
import { Admin } from './pages/Admin/index';
import { NotFound } from './pages/_404';
import './style.less';
import './components/Shell/Shell.less';

export function App() {
  useEffect(() => {
    const stop = start();
    void registerServiceWorker().then(() => reconcile());
    watchPermission();
    // opened from a notification, or a push arrived while the page is open: fetch a current snapshot
    if (new URLSearchParams(location.search).has('refresh')) {
      void refresh('manual');
      history.replaceState(null, '', location.pathname);
    }
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === 'push' || e.data?.type === 'notification-click') void refresh('stream');
    };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    // pull down at the top of the page to refresh (the library injects its own indicator)
    let ptr: { destroy(): void } | undefined;
    void import('pulltorefreshjs').then(({ default: PullToRefresh }) => {
      ptr = PullToRefresh.init({
        mainElement: 'body',
        distMax: 114,
        distThreshold: 80,
        distReload: 94,
        instructionsPullToRefresh: 'Потягніть вниз, щоб оновити',
        instructionsReleaseToRefresh: 'Відпустіть, щоб оновити',
        instructionsRefreshing: 'Оновлюється',
        onRefresh: () => Promise.all([refresh('pull'), reconcile()]),
      });
    });
    const onVisible = () => document.visibilityState === 'visible' && void reconcile();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stop();
      ptr?.destroy();
      navigator.serviceWorker?.removeEventListener('message', onMessage);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  const s = state.value;
  const lightOn = s.snapshot?.actual ? s.snapshot.actual.light : true;
  const subtitle = typeof window !== 'undefined' && window.location.pathname.startsWith('/admin') ? 'Адміністрування' : areaTitle(scope.value);

  return (
    <LocationProvider>
      <div class="app-shell" aria-busy={s.loading} inert={s.loading}>
        <Header subtitle={subtitle} lightOn={lightOn} />
        <main class={`app-main${s.fromCache && !s.fetchFailed && s.connection !== 'offline' ? ' dim' : ''}`}>
          <Router>
            <Route path="/" component={Home} />
            <Route path="/schedule" component={Schedule} />
            <Route path="/history" component={History} />
            <Route path="/settings" component={Settings} />
            <Route path="/notifications" component={Notifications} />
            <Route path="/admin" component={Admin} />
            <Route default component={NotFound} />
          </Router>
        </main>
        <TabBar lightOn={lightOn} />
      </div>
      {s.loading && <LoadingCover />}
      <NotifyHint />
      <EmbeddedHint />
      <StatusToasts />
      <ToastHost />
    </LocationProvider>
  );
}

if (typeof window !== 'undefined') {
  const root = document.getElementById('app')!;
  // The prerender uses default server state; browser storage can change the initial page tree.
  // Start from a clean client tree instead of hydrating mismatched markup on reload.
  root.replaceChildren();
  render(<App />, root);
}

export async function prerender(data: Record<string, unknown>) {
  return await ssr(<App {...data} />);
}
