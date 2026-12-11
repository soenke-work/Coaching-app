import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db } from '../data/db';
import { computeAll, fmtDate } from '../data/compute';
import { phaseConfig, daysBetween } from '../lib/engine';
import { Button, Empty, TextInput, cx } from '../ui/kit';
import { useConfig } from '../ui/hooks';
import { IntakeButtons } from '../ui/IntakeButtons';

export default function ClientList() {
  const [q, setQ] = useState('');
  const cfg = useConfig();
  const rows = useLiveQuery(async () => {
    const clients = (await db.clients.toArray()).filter(c => !c.deletedAt);
    const out = [];
    for (const c of clients) {
      const cis = (await db.checkIns.where('clientId').equals(c.id).toArray()).filter(x => !x.deletedAt);
      const last = cis.sort((a, b) => b.date.localeCompare(a.date))[0];
      const allPhases = (await db.phases.where('clientId').equals(c.id).toArray()).filter(p => !p.deletedAt);
      const phases = allPhases.filter(p => !p.endDate);
      let adjust: number | undefined;
      let due: string | undefined;
      try {
        const full = computeAll(c, cis, allPhases, cfg);
        const s = full.suggestion;
        if (s && s.kcalChange !== 0) adjust = s.kcalChange;
        if (full.phaseDue) due = full.phaseDue.seg ? full.phaseDue.seg.label : 'Ziel erreicht';
      } catch { /* unvollständiges Profil */ }
      out.push({ c, last, phase: phases[0], adjust, due });
    }
    return out.sort((a, b) => a.c.name.localeCompare(b.c.name, 'de'));
  }, [cfg]);
  const today = new Date().toISOString().slice(0, 10);
  const filtered = (rows ?? []).filter(r => r.c.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Klienten</h1>
        <Link to="/klient/neu"><Button>+ Neuer Klient</Button></Link>
      </div>
      <IntakeButtons />
      {(rows?.length ?? 0) > 3 && <TextInput value={q} onChange={setQ} placeholder="Suchen…" />}
      {rows && rows.length === 0 && (
        <Empty>
          <p className="mb-3 text-lg">Noch keine Klienten.</p>
          <Link to="/klient/neu"><Button>Ersten Klienten anlegen</Button></Link>
        </Empty>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {filtered.map(({ c, last, phase, adjust, due }) => {
          const since = last ? daysBetween(last.date, today) : undefined;
          const overdue = since != null && since > 8;
          return (
            <li key={c.id}>
              <Link to={`/klient/${c.id}`} className="block rounded-2xl bg-card p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-500">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-semibold">{c.name}</div>
                  {phase && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">{phaseConfig(phase.phase, cfg).label}</span>}
                </div>
                <div className="mt-2 text-sm text-slate-500">
                  {last ? <span className={cx(overdue && 'font-medium text-amber-700')}>Letzter Check-in: {fmtDate(last.date)}{overdue && ` (vor ${Math.round(since!)} Tagen)`}</span> : 'Noch kein Check-in'}
                </div>
                {adjust != null && <div className="mt-2 inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">⚡ Anpassung empfohlen: {adjust > 0 ? '+' : ''}{adjust} kcal</div>}
                {due && <div className="mt-2 ml-1 inline-flex rounded-full bg-sky-50 px-2.5 py-1 text-xs font-semibold text-sky-800 ring-1 ring-sky-200">➡️ {due === 'Ziel erreicht' ? 'Ziel erreicht' : `Nächste Phase fällig: ${due}`}</div>}
                {!c.consentDate && <div className="mt-1 text-xs font-medium text-red-600">Einwilligung fehlt</div>}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
