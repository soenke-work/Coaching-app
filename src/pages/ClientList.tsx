import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../data/db';
import { fmtDate } from '../data/compute';
import { phaseConfig, daysBetween } from '../lib/engine';
import { Button, Empty, TextInput, cx } from '../ui/kit';
import { useConfig } from '../ui/hooks';

export default function ClientList() {
  const [q, setQ] = useState('');
  const cfg = useConfig();
  const rows = useLiveQuery(async () => {
    const clients = (await db.clients.toArray()).filter(c => !c.deletedAt);
    const out = [];
    for (const c of clients) {
      const cis = (await db.checkIns.where('clientId').equals(c.id).toArray()).filter(x => !x.deletedAt);
      const last = cis.sort((a, b) => b.date.localeCompare(a.date))[0];
      const phases = (await db.phases.where('clientId').equals(c.id).toArray()).filter(p => !p.deletedAt && !p.endDate);
      out.push({ c, last, phase: phases[0] });
    }
    return out.sort((a, b) => a.c.name.localeCompare(b.c.name, 'de'));
  }, []);
  const today = new Date().toISOString().slice(0, 10);
  const filtered = (rows ?? []).filter(r => r.c.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Klienten</h1>
        <Link to="/klient/neu"><Button>+ Neuer Klient</Button></Link>
      </div>
      {(rows?.length ?? 0) > 3 && <TextInput value={q} onChange={setQ} placeholder="Suchen…" />}
      {rows && rows.length === 0 && (
        <Empty>
          <p className="mb-3 text-lg">Noch keine Klienten.</p>
          <Link to="/klient/neu"><Button>Ersten Klienten anlegen</Button></Link>
        </Empty>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map(({ c, last, phase }) => {
          const since = last ? daysBetween(last.date, today) : undefined;
          const overdue = since != null && since > 8;
          return (
            <li key={c.id}>
              <Link to={`/klient/${c.id}`} className="block rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-500">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold">{c.name}</div>
                  {phase && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">{phaseConfig(phase.phase, cfg).label}</span>}
                </div>
                <div className="mt-2 text-sm text-slate-500">
                  {last ? <span className={cx(overdue && 'font-medium text-amber-700')}>Letzter Check-in: {fmtDate(last.date)}{overdue && ` (vor ${Math.round(since!)} Tagen)`}</span> : 'Noch kein Check-in'}
                </div>
                {!c.consentDate && <div className="mt-1 text-xs font-medium text-red-600">Einwilligung fehlt</div>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
