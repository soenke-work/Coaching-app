import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar } from 'recharts';
import { db, deleteCheckIn, newId, saveCheckIn, saveClient, savePhase, saveWorkouts, todayIso } from '../../data/db';
import { addDays, checkInSchedule, checkInSignals, type Schedule } from '../../lib/coaching';
import { fmtTarget, trainingOverview } from '../../lib/training';
import { fmtDate } from '../../data/compute';
import type { CheckInRecord, PhaseRecord, WorkoutRecord } from '../../data/types';
import { adherenceNote, daysBetween, phaseConfig, weekWeight, weeklyTargets, type EngineConfig, type PhaseId, type TargetStatus, type WeeklyTarget } from '../../lib/engine';
import { Button, Card, Empty, Field, NumInput, Segmented, Select, TextArea, TextInput, Toggle, Why, cx, kcal, n0, n1 } from '../../ui/kit';
import { bfMethodOptions } from '../ClientForm';
import type { TabProps } from './shared';
import { NOT_FILLED, sharePdf } from '../../ui/IntakeButtons';
import { useSettings } from '../../ui/hooks';
import type { CheckInImport } from '../../lib/checkinPdf';
import { axisProps, tooltipProps, useChartColors } from '../../ui/theme';

const PERF = { besser: '↑', gleich: '→', schlechter: '↓' } as const;
/** Quartalsbericht für den Klienten */
function ReportCard({ client, checkIns, workouts, full, cfg, onClose }: Pick<TabProps, 'client' | 'checkIns' | 'workouts' | 'full' | 'cfg'> & { onClose: () => void }) {
  const settings = useSettings();
  const last = checkIns[checkIns.length - 1]?.date ?? todayIso();
  const first = checkIns[0]?.date ?? last;
  const [span, setSpan] = useState<'12' | 'alles'>('12');
  const [note, setNote] = useState('');
  const [withTraining, setWithTraining] = useState(!!client.goal?.directions?.includes('muskel'));
  const [busy, setBusy] = useState(false);
  const from = span === '12' ? addDaysIso(last, -7 * 12) : addDaysIso(first, -1);
  const send = async () => {
    setBusy(true);
    try {
      const { generateReportPdf, reportData } = await import('../../lib/reportPdf');
      const data = reportData({ checkIns, workouts, training: client.training, from, to: last, withTraining });
      const p = full.activePhase;
      const bytes = await generateReportPdf({ ...data, coachName: settings?.coachName, clientName: client.name, note, phaseLabel: p ? p.planLabel ?? phaseConfig(p.phase, cfg).label : undefined });
      const safe = client.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-') || 'Klient';
      if (await sharePdf(bytes, `Quartalsbericht_${safe}_${last}.pdf`, 'Quartalsbericht')) {
        const fresh = await db.clients.get(client.id);
        if (fresh) await saveClient({ ...fresh, reportSentAt: todayIso() });
        onClose();
      }
    } finally { setBusy(false); }
  };
  return (
    <Card title="Quartalsbericht" action={<button className="px-1 text-slate-500" onClick={onClose} aria-label="Schließen">✕</button>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">PDF für den Klienten: dein Kommentar, Gewicht, Umfänge und KFA (in diesem Zeitraum und seit Start), Kurven für Gewicht und Taille, auf Wunsch der Kraftzuwachs.{client.reportSentAt && ` Letzter Bericht: ${fmtDate(client.reportSentAt)}.`}</p>
        <Field label="Zeitraum"><Segmented value={span} onChange={setSpan} options={[{ value: '12', label: 'Letzte 12 Wochen' }, { value: 'alles', label: 'Seit Start' }]} /></Field>
        <p className="text-xs text-slate-500">{fmtDate(addDaysIso(from, 1))} bis {fmtDate(last)} (bis zum letzten Check-in)</p>
        <div className="rounded-xl bg-slate-50 px-3 py-1"><Toggle checked={withTraining} onChange={setWithTraining} label="Kraftzuwachs mit aufnehmen (stärkster Satz je Übung)" /></div>
        <Field label="Dein Kommentar"><TextArea rows={4} value={note} onChange={setNote} placeholder="z. B. Starkes Quartal: Taille −6 cm, obwohl die Waage im November stand. Nächster Fokus: …" /></Field>
        <div className="flex justify-end"><Button disabled={busy || !checkIns.length} onClick={send}>{busy ? 'Erstellt …' : '📊 PDF senden'}</Button></div>
      </div>
    </Card>
  );
}

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
/** Wochentage der 7 Tage bis einschließlich zum Check-in-Tag */
const weekLabels = (date: string) => Array.from({ length: 7 }, (_, i) => {
  const t = Date.parse(date) + (i - 6) * 864e5;
  return Number.isNaN(t) ? String(i + 1) : WD[new Date(t).getUTCDay()];
});

function CheckInForm({ initial, onDone, cycle, notice, workouts }: { initial: CheckInRecord; onDone: () => void; cycle?: boolean; notice?: string[]; workouts?: WorkoutRecord[] }) {
  const [c, setC] = useState<CheckInRecord>(initial);
  const [daily, setDaily] = useState(!!initial.dailyWeightsKg?.length);
  const set = <K extends keyof CheckInRecord>(k: K, v: CheckInRecord[K]) => setC(p => ({ ...p, [k]: v }));
  const dw = c.dailyWeightsKg ?? [];
  const avg = weekWeight({ ...c, weightKg: daily ? undefined : c.weightKg });
  const save = async () => {
    if (!c.date) return alert('Datum fehlt.');
    const rec = { ...c, dailyWeightsKg: daily ? dw.filter(x => x > 0) : undefined, weightKg: daily ? undefined : c.weightKg };
    await saveCheckIn(rec);
    if (workouts?.length) await saveWorkouts(workouts.map(w => ({ ...w, start: `${rec.date}T12:00` })), { replace: true });
    onDone();
  };
  return (
    <Card title={notice ? 'Check-in aus PDF prüfen' : initial.updatedAt ? 'Check-in bearbeiten' : 'Neuer Check-in'}>
      <div className="space-y-4">
        {notice && (
          <div className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">
            <p className="font-medium">Aus dem Wochen-Bogen übernommen. Bitte kurz prüfen und speichern.</p>
            {notice.length > 0 && <ul className="mt-1 list-disc space-y-0.5 pl-5">{notice.map((w, i) => <li key={i}>{w}</li>)}</ul>}
            {!!workouts?.length && <p className="mt-1">🏋️ Training: {workouts.map(w => `${w.day} (${new Set(w.sets.map(x => x.exercise)).size} Übungen)`).join(', ')} wird mitgespeichert und erscheint unter „Training“.</p>}
          </div>
        )}
        <Field label="Datum"><TextInput type="date" value={c.date} onChange={v => set('date', v)} /></Field>
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-medium">Gewicht</span>
            <Segmented value={daily} onChange={setDaily} options={[{ value: false, label: 'Ein Wert' }, { value: true, label: '7 Tageswerte' }]} />
          </div>
          {daily ? (
            <>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {weekLabels(c.date).map((d, i) => (
                  <Field key={i} label={d}><NumInput value={dw[i]} onChange={v => { const a = [...dw]; a[i] = v ?? 0; set('dailyWeightsKg', a); }} /></Field>
                ))}
              </div>
              <p className="mt-2 text-sm">7-Tage-Schnitt: <b>{avg != null ? n1(avg) : '–'} kg</b></p>
            </>
          ) : <NumInput value={c.weightKg} onChange={v => set('weightKg', v)} unit="kg" />}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ø Kalorien letzte Woche" hint="Wichtig für den adaptiven Verbrauch"><NumInput step="int" value={c.avgKcal} onChange={v => set('avgKcal', v)} unit="kcal" /></Field>
          <Field label="Ø Schritte"><NumInput step="int" value={c.avgSteps} onChange={v => set('avgSteps', v)} /></Field>
          <Field label="Ø Protein pro Tag" hint="Optional, für die Wochenziele"><NumInput step="int" value={c.avgProteinG} onChange={v => set('avgProteinG', v)} unit="g" /></Field>
          <Field label="Krafttraining diese Woche" hint="Anzahl Einheiten"><NumInput step="int" value={c.trainingSessions} onChange={v => set('trainingSessions', v)} unit="×" /></Field>
          <Field label="KFA (optional)"><NumInput value={c.bodyFatPct} onChange={v => set('bodyFatPct', v)} unit="%" /></Field>
          {c.bodyFatPct != null && <Field label="Messmethode"><Select value={c.bodyFatMethod} onChange={v => set('bodyFatMethod', v)} options={bfMethodOptions} /></Field>}
        </div>
        <details className="rounded-xl bg-slate-50 p-3" open={[initial.waistCm, initial.hipCm, initial.neckCm, initial.chestCm, initial.armCm, initial.thighCm].some(x => x != null) || undefined}>
          <summary className="cursor-pointer font-medium">Umfänge</summary>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Taille/Bauch"><NumInput value={c.waistCm} onChange={v => set('waistCm', v)} unit="cm" /></Field>
            <Field label="Hüfte"><NumInput value={c.hipCm} onChange={v => set('hipCm', v)} unit="cm" /></Field>
            <Field label="Hals"><NumInput value={c.neckCm} onChange={v => set('neckCm', v)} unit="cm" /></Field>
            <Field label="Brust"><NumInput value={c.chestCm} onChange={v => set('chestCm', v)} unit="cm" /></Field>
            <Field label="Arm"><NumInput value={c.armCm} onChange={v => set('armCm', v)} unit="cm" /></Field>
            <Field label="Oberschenkel"><NumInput value={c.thighCm} onChange={v => set('thighCm', v)} unit="cm" /></Field>
          </div>
        </details>
        <Field label="Trainingsleistung"><Segmented value={c.performance} onChange={v => set('performance', v)} options={[{ value: 'besser', label: '↑ besser' }, { value: 'gleich', label: '→ gleich' }, { value: 'schlechter', label: '↓ schlechter' }]} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Schlaf Ø"><NumInput value={c.sleepHours} onChange={v => set('sleepHours', v)} unit="Std." /></Field>
          <Field label="Hunger (1–5)"><Segmented value={c.hunger} onChange={v => set('hunger', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
          <Field label="Energie (1–5)"><Segmented value={c.energy} onChange={v => set('energy', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
        </div>
        {cycle && <Field label="Periode in dieser Woche?"><Segmented value={c.period} onChange={v => set('period', v)} options={[{ value: false, label: 'Nein' }, { value: true, label: 'Ja' }]} /></Field>}
        {cycle && <Field label="Zyklusphase"><Select value={c.cyclePhase} onChange={v => set('cyclePhase', v)} options={[
          { value: 'menstruation', label: 'Menstruation' }, { value: 'follikel', label: 'Follikelphase' }, { value: 'eisprung', label: 'Eisprung' }, { value: 'luteal', label: 'Lutealphase (2. Hälfte)' },
        ]} /></Field>}
        <Field label="Notiz"><TextArea value={c.note} onChange={v => set('note', v)} rows={notice && c.note ? 4 : 2} /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onDone}>Abbrechen</Button>
          <Button onClick={save}>Speichern</Button>
        </div>
      </div>
    </Card>
  );
}


const addDaysIso = (iso: string, d: number) => new Date(Date.parse(iso) + d * 864e5).toISOString().slice(0, 10);

/** Wochen-Bogen: Ziele der laufenden Phase + Check-in zum Ausfüllen als PDF senden */
function SendSheet({ client, full, cfg, checkIns, workouts, schedule, onClose }: Pick<TabProps, 'client' | 'full' | 'cfg' | 'checkIns' | 'workouts'> & { schedule: Schedule; onClose: () => void }) {
  const settings = useSettings();
  // Standard: nächster Termin im Rhythmus; ist der heute oder vorbei, der übernächste
  const [date, setDate] = useState(schedule.nextDue > todayIso() ? schedule.nextDue : addDaysIso(schedule.nextDue, 7));
  const [note, setNote] = useState('');
  // Messwoche, wenn seit 25 Tagen nichts gemessen wurde (Umfänge/KFA)
  const lastMeasure = [...checkIns].reverse().find(c => c.waistCm != null || c.hipCm != null || c.bodyFatPct != null)?.date;
  const [measure, setMeasure] = useState(!lastMeasure || daysBetween(lastMeasure, todayIso()) >= 25);
  const days = useMemo(() => trainingOverview(workouts, client.training).filter(d => d.active), [workouts, client.training]);
  const [withTraining, setWithTraining] = useState(days.length > 0);
  const usesHevy = workouts.slice(-10).some(w => w.source === 'hevy');
  const [busy, setBusy] = useState(false);
  const p = full.activePhase;
  const steps = p ? full.result.phases[p.phase]?.split.steps : undefined;
  const sessions = client.profile.strengthSessionsPerWeek;
  const pending = full.suggestion && full.suggestion.kcalChange !== 0;
  const send = async () => {
    setBusy(true);
    try {
      const { generateCheckInPdf, checkInFileName } = await import('../../lib/checkinPdf');
      const bytes = await generateCheckInPdf({
        coachName: settings?.coachName, clientId: client.id, clientName: client.name, checkInDate: date, note, cycle: client.profile.sex === 'f' && client.profile.cycleTracking,
        goals: p ? {
          phaseLabel: p.planLabel ?? phaseConfig(p.phase, cfg).label, kcal: p.kcal, proteinG: p.proteinG, fatG: p.fatG, carbsG: p.carbsG,
          steps, sessions, ratePct: p.targetRatePct, weightKg: full.cur.weightKg,
        } : undefined,
        measure,
        hevy: usesHevy,
        training: withTraining ? days.map(d => ({ day: d.day, exercises: d.exercises.map(e => ({ exercise: e.exercise, target: e.targets.map(fmtTarget).join(' / '), sets: e.targets.length })) })) : undefined,
      });
      if (await sharePdf(bytes, checkInFileName(client.name, date), 'Wochen-Check-in')) {
        const fresh = await db.clients.get(client.id);
        if (fresh) await saveClient({ ...fresh, sheetSentFor: date > (fresh.sheetSentFor ?? '') ? date : fresh.sheetSentFor });
        onClose();
      }
    } finally { setBusy(false); }
  };
  return (
    <Card title="Wochen-Bogen senden" action={<button className="px-1 text-slate-500" onClick={onClose} aria-label="Schließen">✕</button>}>
      <div className="space-y-3">
        <p className="text-sm text-slate-600">Eine PDF: oben die Ziele bis zum nächsten Check-in, darunter pro Tag Gewicht, Kalorien, Protein, Schritte und Training zum Eintragen oder Abhaken. Ausgefüllt zurück, dann hier über „Check-in aus PDF“ einlesen.</p>
        {p ? (
          <div className="tabular rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <b>{p.planLabel ?? phaseConfig(p.phase, cfg).label}</b>: {kcal(p.kcal)} kcal · P {n0(p.proteinG)} g · F {n0(p.fatG)} g · KH {n0(p.carbsG)} g
            {steps ? <> · {n0(steps)} Schritte</> : null}{sessions ? <> · {sessions}× Kraft</> : null}
          </div>
        ) : <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">Keine laufende Phase: Der Bogen enthält nur den Check-in, keine Ziele.</p>}
        {full.phaseDue && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">⚠️ Laut Plan ist ein Phasenwechsel fällig. Erst wechseln, dann senden, sonst stehen die alten Ziele im Bogen.</p>}
        {pending && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">⚠️ Die empfohlene Kalorien-Anpassung ist noch nicht übernommen.</p>}
        <div className="rounded-xl bg-slate-50 px-3 py-1">
          <Toggle checked={measure} onChange={setMeasure} label={`Messwoche: Umfänge & Körperfett abfragen${lastMeasure ? ` (zuletzt ${fmtDate(lastMeasure)})` : ''}`} />
          {days.length > 0 && <Toggle checked={withTraining} onChange={setWithTraining} label={`Trainingsziele mitschicken (${days.map(d => d.day).join(', ')})`} />}
        </div>
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <Field label="Nächster Check-in am"><TextInput type="date" value={date} onChange={setDate} /></Field>
          <Field label="Notiz für den Klienten (optional)"><TextArea value={note} onChange={setNote} placeholder="z. B. Fokus diese Woche: Protein zum Frühstück" /></Field>
        </div>
        <div className="flex justify-end"><Button disabled={busy || !date} onClick={send}>{busy ? 'Erstellt …' : '📤 PDF senden'}</Button></div>
      </div>
    </Card>
  );
}

/** Eingelesenen Bogen in einen Check-in zum Prüfen umwandeln */
async function draftFromImport(r: CheckInImport, clientId: string, checkIns: CheckInRecord[]): Promise<{ rec: CheckInRecord; notice: string[]; workouts: WorkoutRecord[] }> {
  const notice = [...r.warnings];
  if (r.clientId && r.clientId !== clientId) {
    const other = await db.clients.get(r.clientId);
    notice.unshift(`⚠️ Dieser Bogen wurde für ${other ? `„${other.name}“` : 'einen anderen Klienten'} erstellt. Nur speichern, wenn er wirklich hierher gehört.`);
  }
  const date = r.draft.date || todayIso();
  if (!r.draft.date) notice.push('Kein Datum im Bogen: heute eingetragen.');
  const existing = checkIns.find(c => c.date === date);
  if (existing) notice.push(`Für den ${fmtDate(date)} gibt es schon einen Check-in: Werte aus der PDF überschreiben ihn beim Speichern.`);
  const byDay = new Map<string, WorkoutRecord>();
  for (const t of r.training) {
    const key = `bogen|${date}|${t.day}`;
    const w = byDay.get(t.day) ?? { id: `${clientId}:${key}`, clientId, key, day: t.day, start: `${date}T12:00`, source: 'bogen' as const, sets: [], updatedAt: 0 };
    w.sets.push(...t.sets.map((x, i) => ({ exercise: t.exercise, set: i, type: 'normal' as const, kg: x.kg, reps: x.reps })));
    byDay.set(t.day, w);
  }
  return { rec: { ...(existing ?? { id: newId(), clientId, updatedAt: 0 }), ...r.draft, date }, notice, workouts: [...byDay.values()] };
}

const FULL_DAY = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const dayName = (iso: string) => WD[new Date(iso + 'T00:00:00Z').getUTCDay()];

function RhythmBar({ client, schedule: s, editing, setEditing, onSend }: { client: TabProps['client']; schedule: Schedule; editing: boolean; setEditing: (v: boolean) => void; onSend: () => void }) {
  const [next, setNext] = useState(s.nextDue);
  const text = s.status === 'ueberfaellig' ? `Check-in überfällig seit ${s.overdueDays} Tag${s.overdueDays > 1 ? 'en' : ''} (${fmtDate(s.nextDue)})`
    : s.status === 'heute' ? 'Check-in heute fällig'
    : `Nächster Check-in: ${dayName(s.nextDue)} ${fmtDate(s.nextDue)}`;
  const cls = s.status === 'ueberfaellig' ? 'bg-rose-50 text-rose-800' : s.status === 'heute' || s.status === 'bald' ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-700';
  return (
    <div className={cx('rounded-xl px-3 py-2 text-sm', cls)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span><b>{text}</b> · jeden {FULL_DAY[new Date(s.nextDue + 'T00:00:00Z').getUTCDay()]}</span>
        <button className="text-brand-700 underline" onClick={() => { setNext(s.nextDue); setEditing(!editing); }}>{editing ? 'Schließen' : 'Rhythmus ändern'}</button>
      </div>
      {s.sheetMissing && <p className="mt-1">📤 Wochen-Bogen für {fmtDate(s.nextDue)} noch nicht gesendet. <button className="text-brand-700 underline" onClick={onSend}>Jetzt senden</button></p>}
      {editing && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <div className="w-44"><Field label="Nächster Check-in am"><TextInput type="date" value={next} onChange={setNext} /></Field></div>
          <Button small disabled={!next} onClick={async () => { await saveClient({ ...client, checkInAnchor: addDays(next, -7) }); setEditing(false); }}>Übernehmen</Button>
          <p className="w-full text-xs text-slate-500">Danach geht es alle 7 Tage weiter. Ein Check-in bis 3 Tage vor oder nach dem Termin zählt für diesen Termin.</p>
        </div>
      )}
    </div>
  );
}

const ST: Record<TargetStatus, { sym: string; cls: string; txt: string }> = {
  ok: { sym: '✓', cls: 'text-emerald-700', txt: 'erfüllt' },
  nah: { sym: '≈', cls: 'text-amber-700', txt: 'knapp' },
  verfehlt: { sym: '✗', cls: 'text-rose-700', txt: 'verfehlt' },
};

/** Phase, die in der Woche vor dem Check-in lief (eine am Check-in-Tag gestartete Phase zählt erst ab der nächsten Woche) */
function phaseAt(phases: PhaseRecord[], date: string) {
  return phases.filter(p => p.startDate < date && (!p.endDate || p.endDate >= date)).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
}
/** kcal-Ziel der Phase an einem Datum (spätere Anpassungen herausrechnen) */
const kcalAt = (p: PhaseRecord, date: string) => p.kcal - p.adjustments.filter(a => a.date > date).reduce((s, a) => s + a.kcalChange, 0);

interface WeekEval { c: CheckInRecord; phase?: PhaseRecord; targets: WeeklyTarget[]; targetKcal?: number }

function evaluateWeeks(checkIns: CheckInRecord[], phases: PhaseRecord[], stepsFor: (id: PhaseId) => number | undefined, sessions: number | undefined, cfg: EngineConfig): WeekEval[] {
  return checkIns.map((c, i) => {
    const phase = phaseAt(phases, c.date);
    if (!phase) return { c, targets: [] };
    const prev = checkIns[i - 1];
    const w = weekWeight(c), pw = prev ? weekWeight(prev) : undefined;
    const days = prev ? daysBetween(prev.date, c.date) : 0;
    const ratePct = w != null && pw != null && days >= 4 && prev.date >= phase.startDate ? ((w - pw) / pw / (days / 7)) * 100 : undefined;
    const targetKcal = kcalAt(phase, c.date);
    const targets = weeklyTargets({
      ratePct, targetRatePct: phase.targetRatePct,
      kcal: c.avgKcal, targetKcal,
      proteinG: c.avgProteinG, targetProteinG: phase.proteinG,
      steps: c.avgSteps, targetSteps: stepsFor(phase.phase),
      sessions: c.trainingSessions, targetSessions: sessions,
    }, cfg);
    return { c, phase, targets, targetKcal };
  });
}

function TargetDots({ t }: { t: WeeklyTarget[] }) {
  if (!t.length) return <span className="text-slate-400">–</span>;
  return <span className="whitespace-nowrap">{t.map(x => <span key={x.key} title={`${x.label}: ${ST[x.status].txt}`} className={cx('font-bold', ST[x.status].cls)}>{ST[x.status].sym}</span>)}</span>;
}

export default function CheckInTab({ client, checkIns, phases, workouts, full, cfg }: TabProps) {
  const [editing, setEditing] = useState<CheckInRecord | null>(null);
  const [notice, setNotice] = useState<string[]>();
  const [pendingWorkouts, setPendingWorkouts] = useState<WorkoutRecord[]>();
  const [sending, setSending] = useState(false);
  const [importError, setImportError] = useState<string>();
  const [dismissed, setDismissed] = useState(false);
  const location = useLocation();
  const nav = useNavigate();
  const fileInput = useRef<HTMLInputElement>(null);
  const openImport = async (r: CheckInImport) => {
    const d = await draftFromImport(r, client.id, checkIns);
    setNotice(d.notice); setPendingWorkouts(d.workouts); setEditing(d.rec);
  };
  // aus der Klientenliste eingelesen
  const fromList = (location.state as { checkinImport?: CheckInImport } | null)?.checkinImport;
  useEffect(() => {
    if (!fromList) return;
    nav('.', { replace: true, state: null });
    void openImport(fromList);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromList]);
  const onFile = async (f?: File) => {
    if (!f) return;
    setImportError(undefined);
    try {
      const { readPdf } = await import('../../lib/pdfForm');
      const { checkInFromFields, pdfKind } = await import('../../lib/checkinPdf');
      const { fields, keywords } = await readPdf(await f.arrayBuffer());
      const kind = pdfKind(keywords);
      if (kind === 'fragebogen') setImportError('Das ist ein Fragebogen, kein Wochen-Check-in. Fragebögen in der Klientenliste einlesen.');
      else if (kind === 'unbekannt') setImportError('Diese PDF ist kein Wochen-Check-in aus dieser App.');
      else {
        const r = checkInFromFields(fields, keywords);
        if (r.filled < 2) setImportError(NOT_FILLED);
        else await openImport(r);
      }
    } catch {
      setImportError('Die Datei konnte nicht gelesen werden.');
    } finally {
      if (fileInput.current) fileInput.current.value = '';
    }
  };
  const cc = useChartColors();
  const { activePhase, suggestion } = full;

  const data = useMemo(() => {
    const start = activePhase?.startDate;
    return checkIns.map(c => {
      const w = weekWeight(c);
      let soll: number | undefined;
      if (activePhase && start && c.date >= start && activePhase.startWeightKg) {
        const weeks = daysBetween(start, c.date) / 7;
        soll = activePhase.startWeightKg * (1 + activePhase.targetRatePct / 100) ** weeks;
      }
      return {
        date: c.date, label: fmtDate(c.date).slice(0, 6), weight: w, soll,
        range: c.dailyWeightsKg?.length ? [Math.min(...c.dailyWeightsKg), Math.max(...c.dailyWeightsKg)] as [number, number] : undefined,
        bf: c.bodyFatPct, kcal: c.avgKcal, steps: c.avgSteps,
        waist: c.waistCm, hip: c.hipCm, chest: c.chestCm, arm: c.armCm, thigh: c.thighCm,
      };
    });
  }, [checkIns, activePhase]);
  const weeks = useMemo(() => evaluateWeeks(checkIns, phases, id => full.result.phases[id]?.split.steps, client.profile.strengthSessionsPerWeek, cfg),
    [checkIns, phases, full.result, client.profile.strengthSessionsPerWeek, cfg]);
  const lastWeek = weeks[weeks.length - 1];
  const adherence = activePhase ? adherenceNote(weeks.filter(w => w.phase?.id === activePhase.id).map(w => ({ kcal: w.c.avgKcal, targetKcal: w.targetKcal }))) : undefined;
  const evalById = new Map(weeks.map(w => [w.c.id, w]));
  const startNew = () => setEditing({ id: newId(), clientId: client.id, date: todayIso(), updatedAt: 0 });
  const schedule = checkInSchedule(client, checkIns, todayIso());
  const signals = useMemo(() => checkInSignals({
    checkIns, phases, sex: client.profile.sex, cycleTracking: client.profile.cycleTracking, bmrKcal: full.result.bmr.main.value, today: todayIso(),
  }), [checkIns, phases, client.profile.sex, client.profile.cycleTracking, full.result.bmr.main.value]);
  const [editRhythm, setEditRhythm] = useState(false);
  const [reporting, setReporting] = useState(false);

  const apply = async () => {
    if (!activePhase || !suggestion) return;
    const fatG = activePhase.fatG + suggestion.fatChangeG;
    const carbsG = Math.max(0, activePhase.carbsG + suggestion.carbsChangeG);
    await savePhase({
      ...activePhase, kcal: activePhase.kcal + suggestion.kcalChange, fatG, carbsG,
      adjustments: [...activePhase.adjustments, { date: todayIso(), kcalChange: suggestion.kcalChange, carbsChangeG: suggestion.carbsChangeG, fatChangeG: suggestion.fatChangeG, reason: suggestion.reason }],
    });
  };

  if (editing) return <CheckInForm key={editing.id} initial={editing} notice={notice} workouts={pendingWorkouts} onDone={() => { setEditing(null); setNotice(undefined); setPendingWorkouts(undefined); }} cycle={client.profile.cycleTracking} />;

  const hasAny = (k: keyof (typeof data)[number]) => data.some(d => d[k] != null);
  const last = checkIns[checkIns.length - 1];
  const prev = checkIns[checkIns.length - 2];
  const waterHint = last && prev && last.cyclePhase === 'luteal' && (weekWeight(last) ?? 0) > (weekWeight(prev) ?? 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Check-ins</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" small onClick={() => setSending(s => !s)}>📤 Wochen-Bogen senden</Button>
          <Button variant="secondary" small onClick={() => fileInput.current?.click()}>📥 Check-in aus PDF</Button>
          {checkIns.length > 0 && <Button variant="secondary" small onClick={() => setReporting(r => !r)}>📊 Quartalsbericht</Button>}
          <Button small onClick={startNew}>+ Check-in</Button>
        </div>
        <input ref={fileInput} type="file" accept="application/pdf,.pdf" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      </div>
      {importError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{importError}</p>}
      <RhythmBar client={client} schedule={schedule} editing={editRhythm} setEditing={setEditRhythm} onSend={() => setSending(true)} />
      {signals.length > 0 && (
        <Card title={<>⚠️ Warnsignale <Why text="Hinweise aus den letzten Check-ins, keine Diagnose. Sie verschwinden, sobald die Werte wieder im Rahmen sind. Grenzen und Hintergründe: Methodik, Abschnitt 9." /></>}>
          <ul className="space-y-2">
            {signals.map(x => (
              <li key={x.id} className={cx('rounded-xl px-3 py-2 text-sm', x.level === 'achtung' ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-900')}>
                <b>{x.title}</b><br />{x.text}
              </li>
            ))}
          </ul>
        </Card>
      )}
      {reporting && <ReportCard client={client} checkIns={checkIns} workouts={workouts} full={full} cfg={cfg} onClose={() => setReporting(false)} />}
      {sending && <SendSheet client={client} full={full} cfg={cfg} checkIns={checkIns} workouts={workouts} schedule={schedule} onClose={() => setSending(false)} />}

      {suggestion && !dismissed && activePhase && (
        <Card className={cx(suggestion.kcalChange !== 0 ? 'ring-2 ring-amber-400' : '')}>
          <div className="text-base font-semibold">{suggestion.kcalChange !== 0 ? '💡 Anpassung empfohlen' : '✅ Im Plan'}</div>
          {suggestion.kcalChange !== 0 && (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="tabular rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
                <div className="text-xs font-medium text-amber-800">Neue Kalorien</div>
                <div className="text-2xl font-bold text-amber-900">{kcal(activePhase.kcal)} → {kcal(activePhase.kcal + suggestion.kcalChange)} <span className="text-sm font-medium">kcal</span></div>
              </div>
              <div className="tabular text-sm text-slate-600">
                Kohlenhydrate {suggestion.carbsChangeG > 0 ? '+' : ''}{n0(suggestion.carbsChangeG)} g
                {suggestion.fatChangeG !== 0 && <> · Fett {suggestion.fatChangeG > 0 ? '+' : ''}{n0(suggestion.fatChangeG)} g</>} · Protein bleibt
              </div>
            </div>
          )}
          <p className="mt-3 text-sm">{suggestion.reason}</p>
          {adherence && suggestion.kcalChange !== 0 && <p className="mt-2 rounded-xl bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">⚠️ {adherence}</p>}
          {suggestion.extra.map((x, i) => <p key={i} className="mt-1 text-sm text-amber-800">💬 Tipp: {x}</p>)}
          {suggestion.kcalChange !== 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={apply}>Übernehmen ({suggestion.kcalChange > 0 ? '+' : ''}{suggestion.kcalChange} kcal)</Button>
              <Button variant="secondary" onClick={() => setDismissed(true)}>Ignorieren</Button>
            </div>
          )}
        </Card>
      )}
      {lastWeek && lastWeek.targets.length > 0 && (
        <Card title={<>Wochenziele · Check-in {fmtDate(lastWeek.c.date)} <Why text="Erfüllt: kcal ±5 %, Protein ab 90 %, Schritte ab 90 %, Training wie geplant, Gewicht innerhalb der Toleranz der Anpassungen. Knapp: kcal ±10 %, Protein/Schritte ab 80/75 %, eine Einheit weniger, doppelte Toleranz. Ein einzelner Wochenwert beim Gewicht schwankt (Wasser, Salz, Zyklus): kcal-Anpassungen gibt es erst bei 2 Wochen Abweichung." /></>}>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {lastWeek.targets.map(t => (
              <div key={t.key} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2">
                <div>
                  <div className="text-sm font-medium">{t.label}</div>
                  <div className="tabular text-xs text-slate-500">Ziel {t.target} · Ist {t.actual}</div>
                </div>
                <span className={cx('text-sm font-semibold', ST[t.status].cls)}>{ST[t.status].sym} {ST[t.status].txt}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {lastWeek.targets.filter(t => t.status === 'ok').length} von {lastWeek.targets.length} erfüllt.
            {!lastWeek.c.avgProteinG && ' Protein und Trainingseinheiten im Check-in eintragen, dann werden sie mit abgehakt.'}
          </p>
          {adherence && !(suggestion && suggestion.kcalChange !== 0) && <p className="mt-2 text-sm text-rose-700">⚠️ {adherence}</p>}
        </Card>
      )}
      {waterHint && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">ℹ️ Gewicht gestiegen in der Lutealphase: wahrscheinlich Wassereinlagerung.</p>}
      {!activePhase && checkIns.length > 0 && <p className="text-sm text-slate-500">Für Soll/Ist-Vergleich und Anpassungsvorschläge unter „Ergebnis“ eine Phase starten.</p>}

      {checkIns.length === 0 ? <Empty>Noch keine Check-ins. Wöchentlich eintragen: Gewicht (am besten 7 Tageswerte) und Ø Kalorien.</Empty> : <>
        <Card title={<>Gewicht <Why text="Linie: 7-Tage-Schnitt pro Woche. Fläche: niedrigster bis höchster Tageswert. Gestrichelt: Soll-Verlauf der aktiven Phase." /></>}>
          <div className="h-64">
            <ResponsiveContainer>
              <ComposedChart data={data} margin={{ left: -15, right: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                <XAxis dataKey="label" {...axisProps(cc)} />
                <YAxis domain={['dataMin - 1', 'dataMax + 1']} {...axisProps(cc)} tickFormatter={v => n1(v)} />
                <Tooltip {...tooltipProps(cc)} formatter={(v) => Array.isArray(v) ? `${n1(Number(v[0]))}–${n1(Number(v[1]))} kg` : n1(Number(v)) + ' kg'} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {hasAny('range') && <Area isAnimationActive={false} dataKey="range" name="Spanne Tageswerte" fill={cc.mainSoft} stroke="none" fillOpacity={0.5} connectNulls />}
                <Line isAnimationActive={false} dataKey="weight" name="7-Tage-Schnitt" stroke={cc.main} strokeWidth={2.5} dot connectNulls />
                {hasAny('soll') && <Line isAnimationActive={false} dataKey="soll" name="Soll" stroke={cc.accent} strokeDasharray="6 4" dot={false} connectNulls />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {full.adaptive.trendKgPerWeek != null && <p className="mt-2 text-sm">Trend: <b>{full.adaptive.trendKgPerWeek > 0 ? '+' : ''}{n1(full.adaptive.trendKgPerWeek)} kg/Woche</b>{activePhase && activePhase.startWeightKg ? ` · Soll: ${n1(activePhase.startWeightKg * activePhase.targetRatePct / 100)} kg/Woche` : ''}</p>}
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          {hasAny('kcal') && (
            <Card title="Kalorien & Schritte">
              <div className="h-56">
                <ResponsiveContainer>
                  <ComposedChart data={data} margin={{ left: -10, right: -10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                    <XAxis dataKey="label" {...axisProps(cc)} />
                    <YAxis yAxisId="k" {...axisProps(cc)} />
                    <YAxis yAxisId="s" orientation="right" {...axisProps(cc)} />
                    <Tooltip {...tooltipProps(cc)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar isAnimationActive={false} yAxisId="k" dataKey="kcal" name="Ø kcal" fill={cc.sky} />
                    {hasAny('steps') && <Line isAnimationActive={false} yAxisId="s" dataKey="steps" name="Ø Schritte" stroke={cc.accent2} connectNulls />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
          {(hasAny('waist') || hasAny('hip') || hasAny('arm') || hasAny('chest') || hasAny('thigh')) && (
            <Card title="Umfänge (cm)">
              <div className="h-56">
                <ResponsiveContainer>
                  <ComposedChart data={data} margin={{ left: -15, right: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                    <XAxis dataKey="label" {...axisProps(cc)} />
                    <YAxis {...axisProps(cc)} domain={['dataMin - 2', 'dataMax + 2']} />
                    <Tooltip {...tooltipProps(cc)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {hasAny('waist') && <Line isAnimationActive={false} dataKey="waist" name="Taille" stroke={cc.main} connectNulls />}
                    {hasAny('hip') && <Line isAnimationActive={false} dataKey="hip" name="Hüfte" stroke={cc.accent} connectNulls />}
                    {hasAny('chest') && <Line isAnimationActive={false} dataKey="chest" name="Brust" stroke={cc.accent2} connectNulls />}
                    {hasAny('arm') && <Line isAnimationActive={false} dataKey="arm" name="Arm" stroke={cc.accent3} connectNulls />}
                    {hasAny('thigh') && <Line isAnimationActive={false} dataKey="thigh" name="Oberschenkel" stroke={cc.accent4} connectNulls />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
          {hasAny('bf') && (
            <Card title="KFA (%)">
              <div className="h-56">
                <ResponsiveContainer>
                  <ComposedChart data={data} margin={{ left: -15, right: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                    <XAxis dataKey="label" {...axisProps(cc)} />
                    <YAxis {...axisProps(cc)} domain={['dataMin - 1', 'dataMax + 1']} />
                    <Tooltip {...tooltipProps(cc)} />
                    <Line isAnimationActive={false} dataKey="bf" name="KFA" stroke={cc.red} connectNulls />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>

        <Card title="Alle Check-ins">
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Datum</th><th>Gewicht</th><th>Δ</th><th>Ziele</th><th>kcal</th><th>Schritte</th><th>KFA</th><th>H/E</th><th>Leistung</th><th></th></tr></thead>
              <tbody>
                {[...checkIns].reverse().map((c, i, arr) => {
                  const w = weekWeight(c);
                  const pw = arr[i + 1] ? weekWeight(arr[i + 1]) : undefined;
                  return (
                    <tr key={c.id} className="border-t border-slate-100 align-top">
                      <td className="py-1.5 whitespace-nowrap">{fmtDate(c.date)}</td>
                      <td>{w != null ? n1(w) : '–'}</td>
                      <td className={cx(w != null && pw != null && (w - pw < 0 ? 'text-emerald-700' : 'text-rose-700'))}>{w != null && pw != null ? (w - pw > 0 ? '+' : '') + n1(w - pw) : ''}</td>
                      <td><TargetDots t={evalById.get(c.id)?.targets ?? []} /></td>
                      <td>{c.avgKcal ? kcal(c.avgKcal) : '–'}</td>
                      <td>{c.avgSteps ? n0(c.avgSteps) : '–'}</td>
                      <td>{c.bodyFatPct != null ? n1(c.bodyFatPct) : '–'}</td>
                      <td>{c.hunger ?? '–'}/{c.energy ?? '–'}</td>
                      <td>{c.performance ? PERF[c.performance] : '–'}{c.note && <Why text={c.note} />}</td>
                      <td className="whitespace-nowrap text-right">
                        <button className="px-1 text-brand-700" onClick={() => setEditing(c)}>✎</button>
                        <button className="px-1 text-red-600" onClick={() => window.confirm(`Check-in vom ${fmtDate(c.date)} löschen?`) && deleteCheckIn(c.id)}>✕</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </>}
      <p className="text-xs text-slate-500">Adaptiver Verbrauch: {full.adaptive.available ? `${kcal(full.adaptive.tdeeReal!.value)} kcal` : 'noch nicht genug Daten'}. {full.adaptive.notes.join(' ')} (Formel-TDEE: {kcal(full.result.tdeeDetail.main.value)} kcal; Energie je kg: {cfg.kcalPerKg} kcal.)</p>
    </div>
  );
}
