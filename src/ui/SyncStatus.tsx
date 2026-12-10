import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getSyncState, subscribeSync, syncNow, type SyncState } from '../data/sync';

export function useSyncState() {
  const [s, setS] = useState<SyncState>(getSyncState());
  useEffect(() => subscribeSync(setS), []);
  return s;
}

export default function SyncStatus({ compact }: { compact?: boolean }) {
  const s = useSyncState();
  const map: Record<SyncState['status'], [string, string, string]> = {
    aus: ['text-slate-400', 'Nur lokal', 'Nur auf diesem Gerät'],
    laeuft: ['text-sky-500 animate-pulse', 'Sync…', 'Synchronisiere…'],
    ok: ['text-emerald-600', 'Synchron', '✓ synchronisiert'],
    fehler: ['text-red-600', 'Sync-Fehler', 'Sync-Fehler'],
    offline: ['text-amber-500', 'Offline', 'Offline – wird nachgeholt'],
  };
  const [color, short, long] = map[s.status];
  return (
    <div className="flex items-center gap-1">
      <Link to="/einstellungen" title={s.message} className="flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-600">
        <span className={color}>●</span>{compact ? short : long}
      </Link>
      {s.status !== 'aus' && !compact && <button className="text-xs text-brand-700" onClick={() => syncNow()} title="Jetzt synchronisieren">↻</button>}
    </div>
  );
}
