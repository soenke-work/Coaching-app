import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { db, todayIso } from '../data/db';
import { computeAll, fmtDate, normalizeGoal, type FullResult } from '../data/compute';
import { phaseConfig, daysBetween, weekWeight } from '../lib/engine';
import { checkInSchedule, checkInSignals, deleteFrom, INACTIVE_DAYS, type Schedule, type Signal } from '../lib/coaching';
import { trainingOverview } from '../lib/training';
import { quarterDue } from '../lib/reports';
import type { CheckInRecord, ClientRecord, PhaseRecord } from '../data/types';
import { Button, Card, Empty, TextInput, cx } from '../ui/kit';
import { useConfig, useSettings } from '../ui/hooks';
import { IntakeButtons } from '../ui/IntakeButtons';

interface Todo { level: 0 | 1 | 2; icon: string; text: string; to: string }
interface RowData {
  c: ClientRecord; lastDate?: string; phase?: PhaseRecord; schedule: Schedule; signals: Signal[];
  adjust?: number; due?: string; reportDue?: boolean; risk?: string; stuck: number; hevyStale?: number; delFrom?: string; inactiveDays?: number;
}

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const dShort = (iso: string) => `${WD[new Date(iso + 'T00:00:00Z').getUTCDay()]} ${fmtDate(iso).slice(0, 6)}`;

function todos(r: RowData, today: string): Todo[] {
  const base = `/klient/${r.c.id}`;
  const out: Todo[] = [];
  if (r.delFrom && r.delFrom <= today) out.push({ level: 0, icon: '🗑️', text: `Löschfrist erreicht (Coaching beendet ${fmtDate(r.c.endedAt ?? "")})`, to: `${base}/profil` });
  if (r.c.endedAt) return out;
  const s = r.schedule;
  if (s.status === 'ueberfaellig') out.push({ level: 0, icon: '⏰', text: `Check-in überfällig seit ${s.overdueDays} Tag${s.overdueDays > 1 ? 'en' : ''}`, to: `${base}/checkins` });
  else if (s.status === 'heute') out.push({ level: 1, icon: '📅', text: 'Check-in heute', to: `${base}/checkins` });
  else if (s.status === 'bald') out.push({ level: 2, icon: '📅', text: `Check-in ${s.nextDue === today ? 'heute' : 'morgen'}`, to: `${base}/checkins` });
  if (r.risk) out.push({ level: 0, icon: '🚨', text: `Abbruchgefahr: ${r.risk}. Am besten kurz melden.`, to: `${base}/checkins` });
  for (const x of r.signals) out.push({ level: x.level === 'achtung' ? 0 : 1, icon: '⚠️', text: x.title, to: `${base}/checkins` });
  if (r.due) out.push({ level: 1, icon: '➡️', text: r.due === 'Ziel erreicht' ? 'Ziel erreicht: nächsten Schritt besprechen' : `Phasenwechsel fällig: ${r.due}`, to: `${base}/ziel` });
  if (r.adjust != null) out.push({ level: 1, icon: '⚡', text: `Anpassung empfohlen: ${r.adjust > 0 ? '+' : ''}${r.adjust} kcal`, to: `${base}/checkins` });
  if (r.reportDue) out.push({ level: 2, icon: '📊', text: 'Quartalsbericht fällig', to: `${base}/checkins` });
  if (s.sheetMissing) out.push({ level: 2, icon: '📤', text: `Wochen-Bogen für ${dShort(s.nextDue)} senden`, to: `${base}/checkins` });
  if (r.hevyStale != null) out.push({ level: 2, icon: '🏋️', text: `Keine neuen Trainings seit ${r.hevyStale} Tagen: Hevy-Export anfordern`, to: `${base}/training` });
  if (r.stuck >= 3) out.push({ level: 2, icon: '⏸', text: `${r.stuck} Übungen stagnieren`, to: `${base}/training` });
  if (!r.c.consentDate) out.push({ level: 0, icon: '🔒', text: 'Einwilligung fehlt', to: `/klient/${r.c.id}/bearbeiten` });
  if (r.inactiveDays != null) out.push({ level: 2, icon: '💤', text: `Seit ${r.inactiveDays} Tagen kein Check-in: Coaching beendet?`, to: `${base}/profil` });
  return out;
}

/**
 * Frühwarnung: Die meisten brechen in den ersten Wochen ab, vor allem bei wenig sichtbarem Fortschritt [Studie].
 * In den ersten 12 Wochen: Check-in verpasst, 2 Wochen ohne Fortschritt Richtung Ziel oder deutlich hinter Plan.
 */
function dropoutRisk(c: ClientRecord, cis: CheckInRecord[], track: FullResult['track'], s: Schedule, today: string, planned?: string): string | undefined {
  const start = c.goal?.startedAt ?? cis[0]?.date;
  if (!start || c.endedAt || daysBetween(start, today) > 84) return undefined;
  const why: string[] = [];
  if (s.status === 'ueberfaellig') why.push('Check-in verpasst');
  const ws = cis.map(x => weekWeight(x)).filter((w): w is number => w != null).slice(-3);
  const main = planned ?? (c.goal ? normalizeGoal(c.goal).main : undefined);
  if (ws.length === 3 && main) {
    const d1 = ws[1] - ws[0], d2 = ws[2] - ws[1];
    const down = main === 'abnehmen' || main === 'formen';
    if (down && d1 > -0.1 && d2 > -0.1) why.push('2 Wochen ohne Abnahme');
    if (main === 'aufbau' && d1 < 0.05 && d2 < 0.05) why.push('2 Wochen ohne Zunahme');
  }
  if (track && track.weeksAhead <= -2) why.push(`ca. ${Math.round(-track.weeksAhead)} Wochen hinter Plan`);
  return why.length ? why.join(', ') : undefined;
}

export default function ClientList() {
  const [q, setQ] = useState('');
  const cfg = useConfig();
  const settings = useSettings();
  const today = todayIso();
  const rows = useLiveQuery(async (): Promise<RowData[]> => {
    const clients = (await db.clients.toArray()).filter(c => !c.deletedAt);
    const out: RowData[] = [];
    for (const c of clients) {
      const cis = (await db.checkIns.where('clientId').equals(c.id).toArray()).filter(x => !x.deletedAt).sort((a, b) => a.date.localeCompare(b.date));
      const allPhases = (await db.phases.where('clientId').equals(c.id).toArray()).filter(p => !p.deletedAt);
      const ws = (await db.workouts.where('clientId').equals(c.id).toArray()).filter(w => !w.deletedAt);
      const lastDate = cis[cis.length - 1]?.date;
      const row: RowData = { c, lastDate, phase: allPhases.find(p => !p.endDate), schedule: checkInSchedule(c, cis, today), signals: [], stuck: 0 };
      try {
        const full = computeAll(c, cis, allPhases, cfg);
        const s = full.suggestion;
        if (s && s.kcalChange !== 0) row.adjust = s.kcalChange;
        if (full.phaseDue) row.due = full.phaseDue.seg ? full.phaseDue.seg.label : 'Ziel erreicht';
        row.risk = dropoutRisk(c, cis, full.track, row.schedule, today, full.goal?.main);
        row.signals = checkInSignals({ checkIns: cis, phases: allPhases, sex: c.profile.sex, cycleTracking: c.profile.cycleTracking, ffmKg: full.result.ffm?.value, exerciseKcalPerDay: full.result.tdeeDetail.exerciseKcalPerDay, today });
      } catch { /* unvollständiges Profil */ }
      if (ws.length) {
        const days = trainingOverview(ws, c.training).filter(d => d.active);
        row.stuck = days.reduce((a, d) => a + d.exercises.filter(e => e.status === 'stagniert' || e.status === 'faellt').length, 0);
        const lastW = ws.reduce((a, w) => (w.start > a ? w.start : a), '');
        const age = daysBetween(lastW.slice(0, 10), today);
        if (ws.some(w => w.source === 'hevy') && age > 8 && age < INACTIVE_DAYS) row.hevyStale = Math.round(age);
      }
      // Quartalsbericht: Quartale (12 Wochen) ab dem ersten Check-in
      if (quarterDue(cis[0]?.date, c.reportSentFor, today)) row.reportDue = true;
      if (c.endedAt) row.delFrom = deleteFrom(c.endedAt, settings?.retention);
      const since = lastDate ? daysBetween(lastDate, today) : daysBetween(new Date(c.createdAt).toISOString().slice(0, 10), today);
      if (!c.endedAt && since >= INACTIVE_DAYS) row.inactiveDays = Math.round(since);
      out.push(row);
    }
    return out.sort((a, b) => a.c.name.localeCompare(b.c.name, 'de'));
  }, [cfg, settings?.retention, today]);

  const filtered = (rows ?? []).filter(r => r.c.name.toLowerCase().includes(q.toLowerCase()));
  const active = filtered.filter(r => !r.c.endedAt), ended = filtered.filter(r => r.c.endedAt);
  const all = (rows ?? []).flatMap(r => todos(r, today).map(t => ({ ...t, name: r.c.name, id: r.c.id }))).sort((a, b) => a.level - b.level);
  const upcoming = (rows ?? []).filter(r => !r.c.endedAt && (r.schedule.status === 'erledigt' || r.schedule.status === 'start'))
    .filter(r => daysBetween(today, r.schedule.nextDue) <= 7).sort((a, b) => a.schedule.nextDue.localeCompare(b.schedule.nextDue));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Klienten</h1>
        <Link to="/klient/neu"><Button>+ Neuer Klient</Button></Link>
      </div>
      <IntakeButtons />
      {rows && rows.length > 0 && (
        <Card info="Alles, was bei deinen Klienten fällig ist: Check-ins, Wochen-Bögen, Berichte, Anpassungen. Ein Punkt verschwindet, sobald er erledigt ist." title="Was steht an?">
          {all.length === 0 ? <p className="text-sm text-slate-500">Alles erledigt. 🎉</p> : (
            <ul className="divide-y divide-slate-100">
              {all.map((t, i) => (
                <li key={i}>
                  <Link to={t.to} className="flex items-start gap-2 py-2 text-sm hover:text-brand-700">
                    <span className="w-5 shrink-0 text-center">{t.icon}</span>
                    <span className="min-w-0"><b>{t.name}</b>: <span className={cx(t.level === 0 && 'font-medium text-rose-700')}>{t.text}</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {upcoming.length > 0 && (
            <p className="mt-2 border-t border-slate-100 pt-2 text-xs text-slate-500">
              Nächste Check-ins: {upcoming.map(r => `${r.c.name} ${dShort(r.schedule.nextDue)}`).join(' · ')}
            </p>
          )}
        </Card>
      )}
      {(rows?.length ?? 0) > 3 && <TextInput value={q} onChange={setQ} placeholder="Suchen…" />}
      {rows && rows.length === 0 && (
        <Empty>
          <p className="mb-3 text-lg">Noch keine Klienten.</p>
          <Link to="/klient/neu"><Button>Ersten Klienten anlegen</Button></Link>
        </Empty>
      )}
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {active.map(r => <ClientCard key={r.c.id} r={r} today={today} cfgLabel={r.phase ? phaseConfig(r.phase.phase, cfg).label : undefined} />)}
      </ul>
      {ended.length > 0 && (
        <details className="rounded-2xl bg-card p-4 ring-1 ring-slate-200">
          <summary className="cursor-pointer font-medium">Beendete Coachings ({ended.length})</summary>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {ended.map(r => (
              <li key={r.c.id} className="flex justify-between gap-2 py-1.5">
                <Link to={`/klient/${r.c.id}/profil`} className="font-medium hover:text-brand-700">{r.c.name}</Link>
                <span className={cx('text-xs', r.delFrom && r.delFrom <= today ? 'font-medium text-rose-700' : 'text-slate-500')}>
                  beendet {fmtDate(r.c.endedAt ?? "")} · löschen ab {fmtDate(r.delFrom ?? "")}
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function ClientCard({ r, today, cfgLabel }: { r: RowData; today: string; cfgLabel?: string }) {
  const s = r.schedule;
  const n = todos(r, today).length;
  return (
    <li>
      <Link to={`/klient/${r.c.id}`} className="block rounded-2xl bg-card p-4 shadow-sm ring-1 ring-slate-200 transition hover:ring-brand-500">
        <div className="flex items-start justify-between gap-2">
          <div className="font-semibold">{r.c.name}</div>
          {cfgLabel && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">{cfgLabel}</span>}
        </div>
        <div className="mt-2 text-sm text-slate-500">
          <span className={cx(s.status === 'ueberfaellig' && 'font-medium text-rose-700', (s.status === 'heute' || s.status === 'bald') && 'font-medium text-amber-700')}>
            {s.status === 'ueberfaellig' ? `Check-in überfällig (${dShort(s.nextDue)})` : s.status === 'heute' ? 'Check-in heute' : `Nächster Check-in: ${dShort(s.nextDue)}`}
          </span>
          {r.lastDate && <span className="block text-xs">Letzter: {fmtDate(r.lastDate)}</span>}
        </div>
        {n > 0 && <div className="mt-2 inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 ring-1 ring-amber-200">{n} offene Punkt{n > 1 ? 'e' : ''}</div>}
      </Link>
    </li>
  );
}
