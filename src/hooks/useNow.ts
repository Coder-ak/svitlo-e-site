import { useEffect, useState } from 'preact/hooks';
import { serverNow } from '../api/store';

/** Server-corrected "now" in ms, refreshed on each minute boundary and when the app becomes visible. */
export function useNow(): number {
  const [now, setNow] = useState(() => serverNow());
  useEffect(() => {
    let timer: number;
    const tick = () => {
      setNow(serverNow());
      timer = window.setTimeout(tick, 60_000 - (serverNow() % 60_000) + 50);
    };
    tick();
    const onVis = () => {
      if (document.visibilityState === 'visible') {
        window.clearTimeout(timer);
        tick();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, []);
  return now;
}
