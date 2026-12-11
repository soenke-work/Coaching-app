import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { reportStale } from './staleChunk';

const STARTED = Date.now();

/**
 * Updates der App: Die neue Version wartet, bis du sie übernimmst; so werden keine Programmteile unter der
 * laufenden App ausgetauscht. Kurz nach dem Start (noch nichts eingegeben) wird sie automatisch übernommen.
 */
export function UpdateBanner() {
  const [stale, setStale] = useState(false);
  const { needRefresh: [need], updateServiceWorker } = useRegisterSW({
    onRegisteredSW(_url, r) {
      if (!r) return;
      const check = () => { if (navigator.onLine) r.update().catch(() => {}); };
      setInterval(check, 60 * 60 * 1000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check(); });
    },
  });
  useEffect(() => {
    if (need && Date.now() - STARTED < 10_000) void updateServiceWorker(true);
  }, [need, updateServiceWorker]);
  useEffect(() => {
    const on = () => setStale(true);
    // nicht preventDefault: sonst liefert der Import still „undefined“ statt eines Fehlers
    const pre = () => reportStale();
    window.addEventListener('app:stale', on);
    window.addEventListener('vite:preloadError', pre);
    return () => { window.removeEventListener('app:stale', on); window.removeEventListener('vite:preloadError', pre); };
  }, []);
  if (!need && !stale) return null;
  const reload = () => { if (need) void updateServiceWorker(true); else window.location.reload(); };
  return (
    <div className="fixed inset-x-3 bottom-20 z-30 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl bg-brand-700 px-4 py-3 text-sm text-on-brand shadow-lg md:bottom-6" role="status">
      <span>{stale ? 'Die App wurde aktualisiert.' : 'Neue Version verfügbar.'}</span>
      <button className="rounded-xl bg-white/20 px-3 py-1.5 font-semibold" onClick={reload}>{stale ? 'Neu laden' : 'Jetzt aktualisieren'}</button>
    </div>
  );
}
