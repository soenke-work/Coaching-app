import { useMemo } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { computeAll } from '../data/compute';
import { phaseConfig } from '../lib/engine';
import { useClientData, useConfig } from '../ui/hooks';
import { Button, Empty, cx, n1 } from '../ui/kit';
import ResultTab from './client/ResultTab';
import GoalTab from './client/GoalTab';
import CheckInTab from './client/CheckInTab';
import TrainingTab from './client/TrainingTab';
import ProfileTab from './client/ProfileTab';

const tabs = [
  { path: '', label: 'Übersicht' },
  { path: 'checkins', label: 'Check-in' },
  { path: 'training', label: 'Training' },
  { path: 'ziel', label: 'Plan' },
  { path: 'profil', label: 'Profil' },
];

export default function ClientDetail() {
  const { id } = useParams();
  const data = useClientData(id);
  const cfg = useConfig();
  const full = useMemo(() => {
    if (!data) return null;
    try { return computeAll(data.client, data.checkIns, data.phases, cfg); } catch (e) { console.error(e); return null; }
  }, [data, cfg]);

  if (data === undefined) return <p className="text-slate-500">Lädt…</p>;
  if (data === null) return <Empty>Klient nicht gefunden. <Link className="text-brand-700 underline" to="/">Zur Liste</Link></Empty>;
  if (!full) return <Empty>Berechnung nicht möglich, bitte Profil prüfen. <Link className="text-brand-700 underline" to={`/klient/${id}/bearbeiten`}>Bearbeiten</Link></Empty>;
  const props = { ...data, full, cfg };

  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link to="/" className="text-sm text-brand-700">← Klienten</Link>
          <h1 className="text-2xl font-bold">{data.client.name}</h1>
          <p className="text-sm text-slate-500">
            {full.result.age} J · {data.client.profile.heightCm} cm · {n1(full.cur.weightKg)} kg{full.cur.bodyFatPct != null && ` · ${n1(full.cur.bodyFatPct)} % KFA`}
            {full.activePhase && <> · <span className="font-medium text-brand-700">{phaseConfig(full.activePhase.phase, cfg).label}</span></>}
          </p>
        </div>
        <Link to={`/klient/${id}/bearbeiten`}><Button small variant="secondary">Profil bearbeiten</Button></Link>
      </div>
      <nav className="-mx-4 flex gap-1 overflow-x-auto border-b border-slate-200 px-4 md:mx-0 md:px-0">
        {tabs.map(t => (
          <NavLink key={t.path} to={`/klient/${id}/${t.path}`} end
            className={({ isActive }) => cx('shrink-0 border-b-2 px-3 py-2 text-sm font-medium', isActive ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-700')}>
            {t.label}
          </NavLink>
        ))}
      </nav>
      <Routes>
        <Route index element={<ResultTab {...props} />} />
        <Route path="checkins" element={<CheckInTab {...props} />} />
        <Route path="training" element={<TrainingTab {...props} />} />
        <Route path="ziel" element={<GoalTab {...props} />} />
        {/* frühere Tabs: Phasen und Fahrplan stehen jetzt unter „Plan“ */}
        <Route path="phasen" element={<Navigate to={`/klient/${id}/ziel`} replace />} />
        <Route path="pdf" element={<Navigate to={`/klient/${id}/ziel`} replace />} />
        <Route path="profil" element={<ProfileTab {...props} />} />
      </Routes>
    </div>
  );
}
