import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar } from 'recharts';
import { db, deleteCheckIn, newId, saveCheckIn, saveClient, savePhase, saveWorkouts, todayIso } from '../../data/db';
import { addDays, checkInSchedule, checkInSignals, type Schedule } from '../../lib/coaching';
import { fmtTarget, trainingOverview, usesHevy } from '../../lib/training';
import { fmtDate, type FullResult } from '../../data/compute';
import type { CheckInRecord, WorkoutRecord } from '../../data/types';
import { adherenceNote, daysBetween, phaseConfig, weekWeight, type TargetStatus, type WeeklyTarget } from '../../lib/engine';
import { Button, Card, Empty, Field, NumInput, Segmented, Select, TextArea, TextInput, Toggle, Why, cx, kcal, n0, n1 } from '../../ui/kit';
import { bfMethodOptions } from '../ClientForm';
import type { TabProps } from './shared';
import { evaluateWeeks } from '../../lib/weeks';
import { stepMiss, stepTargetAt } from '../../lib/steps';
import { ReportCard } from './Reports';
import { useHevyImport } from './useHevyImport';
import { NOT_FILLED } from '../../ui/IntakeButtons';
import { PdfShareButton } from '../../ui/PdfShare';
import { errorText } from '../../ui/staleChunk';
import { useSettings } from '../../ui/hooks';
import type { CheckInImport, WeekSheetInput } from '../../lib/checkinPdf';
import { encodePayload, formLink } from '../../form/link';
import { shareText } from '../../ui/shareText';
import { axisProps, tooltipProps, useChartColors } from '../../ui/theme';

const PERF = { besser: '↑', gleich: '→', schlechter: '↓' } as const;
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
    <Card info="Die Wochenwerte des Klienten. Am wichtigsten sind die Tagesgewichte (daraus der 7-Tage-Schnitt) und die Ø kcal: Daraus rechnet die App den echten Verbrauch. Alles andere ist optional, hilft aber bei Wochenzielen und Berichten." title={notice ? 'Check-in aus PDF prüfen' : initial.updatedAt ? 'Check-in bearbeiten' : 'Neuer Check-in'}>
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
          <Field label="Ø Kalorien letzte Woche" info="Durchschnitt der 7 Tage. Zusammen mit dem Gewichtsverlauf rechnet die App daraus den echten Verbrauch." hint="Wichtig für den adaptiven Verbrauch"><NumInput step="int" value={c.avgKcal} onChange={v => set('avgKcal', v)} unit="kcal" /></Field>
          <Field label="Ø Schritte" info="Wochenschnitt. Wird mit dem Schritt-Ziel verglichen und ersetzt im Verbrauch den Wert aus dem Fragebogen."><NumInput step="int" value={c.avgSteps} onChange={v => set('avgSteps', v)} /></Field>
          <Field label="Ø Protein pro Tag" info="Wird mit dem Protein-Ziel verglichen: erfüllt ab 90 %, knapp ab 80 %." hint="Optional, für die Wochenziele"><NumInput step="int" value={c.avgProteinG} onChange={v => set('avgProteinG', v)} unit="g" /></Field>
          <Field label="Ø Fett / Kohlenhydrate pro Tag" info="Nur zur Info, fließt nicht in die Berechnung ein. Kommt aus dem Wochen-Bogen." group><div className="grid grid-cols-2 gap-2"><NumInput step="int" value={c.avgFatG} onChange={v => set('avgFatG', v)} unit="g F" /><NumInput step="int" value={c.avgCarbsG} onChange={v => set('avgCarbsG', v)} unit="g KH" /></div></Field>
          <Field label="Krafttraining diese Woche" info="Anzahl Einheiten, verglichen mit dem Plan. Eine weniger zählt als knapp." hint="Anzahl Einheiten"><NumInput step="int" value={c.trainingSessions} onChange={v => set('trainingSessions', v)} unit="×" /></Field>
          <Field label="KFA (optional)" info="Nur mit derselben Methode wie zu Beginn vergleichbar. Für Berichte zählt Fettmasse nur bei gleicher Methode."><NumInput value={c.bodyFatPct} onChange={v => set('bodyFatPct', v)} unit="%" /></Field>
          {c.bodyFatPct != null && <Field label="Messmethode" info="Am besten immer dieselbe wie zu Beginn. Andere Methoden weichen um mehrere %-Punkte voneinander ab [Studie]."><Select value={c.bodyFatMethod} onChange={v => set('bodyFatMethod', v)} options={bfMethodOptions} /></Field>}
        </div>
        <details className="rounded-xl bg-slate-50 p-3" open={[initial.waistCm, initial.hipCm, initial.neckCm, initial.chestCm, initial.armCm, initial.thighCm].some(x => x != null) || undefined}>
          <summary className="cursor-pointer font-medium">Umfänge</summary>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Taille/Bauch" info="Auf Höhe des Bauchnabels, morgens, entspannt. Sinkt der Bauch bei gleichem Gewicht, geht Fett runter, auch wenn die Waage stagniert."><NumInput value={c.waistCm} onChange={v => set('waistCm', v)} unit="cm" /></Field>
            <Field label="Hüfte"><NumInput value={c.hipCm} onChange={v => set('hipCm', v)} unit="cm" /></Field>
            <Field label="Hals"><NumInput value={c.neckCm} onChange={v => set('neckCm', v)} unit="cm" /></Field>
            <Field label="Brust"><NumInput value={c.chestCm} onChange={v => set('chestCm', v)} unit="cm" /></Field>
            <Field label="Arm"><NumInput value={c.armCm} onChange={v => set('armCm', v)} unit="cm" /></Field>
            <Field label="Oberschenkel"><NumInput value={c.thighCm} onChange={v => set('thighCm', v)} unit="cm" /></Field>
          </div>
        </details>
        <Field label="Trainingsleistung" info="Gewichte und Wiederholungen besser, gleich oder schlechter als zuletzt. Wird es in der Diät über Wochen schlechter, ist das ein Warnsignal."><Segmented value={c.performance} onChange={v => set('performance', v)} options={[{ value: 'besser', label: '↑ besser' }, { value: 'gleich', label: '→ gleich' }, { value: 'schlechter', label: '↓ schlechter' }]} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Schlaf Ø" info="Stunden pro Nacht. Wenig Schlaf erhöht Hunger und erschwert Fortschritt [Studie]. Unter 6 Stunden 2 Wochen in Folge zeigt die App ein Warnsignal."><NumInput value={c.sleepHours} onChange={v => set('sleepHours', v)} unit="Std." /></Field>
          <Field label="Hunger (1–5)" info="1 = kaum Hunger, 5 = ständig Hunger. Hoher Hunger und wenig Energie über Wochen: Diätpause erwägen [Praxis]."><Segmented value={c.hunger} onChange={v => set('hunger', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
          <Field label="Energie (1–5)" info="1 = sehr müde, 5 = topfit. Sinkt die Energie in der Diät über Wochen, ist das Defizit evtl. zu groß."><Segmented value={c.energy} onChange={v => set('energy', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
        </div>
        {cycle && <Field label="Periode in dieser Woche?" info="Um die Periode herum schwankt das Gewicht oft durch Wasser. So wird ein Anstieg nicht falsch gedeutet."><Segmented value={c.period} onChange={v => set('period', v)} options={[{ value: false, label: 'Nein' }, { value: true, label: 'Ja' }]} /></Field>}
        {cycle && <Field label="Zyklusphase" info="In der zweiten Zyklushälfte (Lutealphase) lagert der Körper oft Wasser ein [Studie]. So wird ein Anstieg auf der Waage nicht falsch gedeutet."><Select value={c.cyclePhase} onChange={v => set('cyclePhase', v)} options={[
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
  const hevy = usesHevy(client.profile, workouts);
  const setHevy = async (v: boolean) => {
    const fresh = await db.clients.get(client.id);
    if (fresh) await saveClient({ ...fresh, profile: { ...fresh.profile, trainingTracking: v ? 'hevy' : 'bogen' } });
  };
  const p = full.activePhase;
  const steps = stepTargetAt(full.steps, date, cfg);
  const sessions = client.profile.strengthSessionsPerWeek;
  const pending = full.suggestion && full.suggestion.kcalChange !== 0;
  const input = (): WeekSheetInput => ({
      coachName: settings?.coachName, clientId: client.id, clientName: client.name, checkInDate: date, note, cycle: client.profile.sex === 'f' && client.profile.cycleTracking,
      goals: p ? {
        phaseLabel: p.planLabel ?? phaseConfig(p.phase, cfg).label, kcal: p.kcal, proteinG: p.proteinG, fatG: p.fatG, carbsG: p.carbsG,
        steps, sessions, ratePct: p.targetRatePct, weightKg: full.cur.weightKg,
      } : undefined,
      measure,
      hevy,
      training: withTraining ? days.map(d => ({ day: d.day, exercises: d.exercises.map(e => ({ exercise: e.exercise, target: e.targets.map(fmtTarget).join(' / '), sets: e.targets.length })) })) : undefined,
  });
  const make = async () => {
    const { generateCheckInPdf, checkInFileName } = await import('../../lib/checkinPdf');
    const bytes = await generateCheckInPdf({ ...input(), logo: settings?.logoDataUrl });
    return { bytes, fileName: checkInFileName(client.name, date), title: 'Wochen-Check-in' };
  };
  const onShared = async () => {
    const fresh = await db.clients.get(client.id);
    if (fresh) await saveClient({ ...fresh, sheetSentFor: date > (fresh.sheetSentFor ?? '') ? date : fresh.sheetSentFor });
    onClose();
  };
  return (
    <Card info="Eine PDF mit den Zielen bis zum nächsten Check-in und Feldern zum täglichen Ausfüllen. Der Klient füllt sie am Handy oder PC aus und schickt sie zurück. Du liest sie mit „Check-in aus PDF“ ein und musst nichts abtippen." title="Wochen-Bogen senden" action={<button className="px-1 text-slate-500" onClick={onClose} aria-label="Schließen">✕</button>}>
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
          <Toggle checked={hevy} onChange={v => void setHevy(v)} label={hevy ? 'Training wird in Hevy getrackt' : 'Ohne Hevy: Sätze werden im Bogen eingetragen'} />
        </div>
        <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
          <Field label="Nächster Check-in am" info="Bis zu diesem Tag gelten die Ziele im Bogen. Das Datum steht oben in der PDF."><TextInput type="date" value={date} onChange={setDate} /></Field>
          <Field label="Notiz für den Klienten (optional)" info="Steht in der PDF unter „Von mir für dich“."><TextArea value={note} onChange={setNote} placeholder="z. B. Fokus diese Woche: Protein zum Frühstück" /></Field>
        </div>
        <div className="flex flex-wrap items-start justify-end gap-2">
          {settings?.formUrl && <LinkShareButton key={JSON.stringify(['l', date, note, measure, withTraining, hevy])} disabled={!date} base={settings.formUrl} input={input} onShared={onShared} />}
          <PdfShareButton key={JSON.stringify([date, note, measure, withTraining, hevy])} disabled={!date} label="📄 PDF erstellen" make={make} onShared={onShared} />
        </div>
        {!settings?.formUrl && <p className="text-right text-xs text-slate-500">Tipp: Mit einer Formular-Adresse in den Einstellungen kannst du statt der PDF einen Link schicken, der sich am Handy leichter ausfüllen lässt.</p>}
      </div>
    </Card>
  );
}

/** Link zum Handy-Formular: wird beim Anzeigen vorbereitet, damit das Teilen-Menü direkt nach dem Tippen aufgeht */
function LinkShareButton({ base, input, onShared, disabled }: { base: string; input: () => WeekSheetInput; onShared: () => void; disabled?: boolean }) {
  const [link, setLink] = useState<string>();
  const [msg, setMsg] = useState<string>();
  useEffect(() => {
    let alive = true;
    void encodePayload(input()).then(p => { if (alive) setLink(formLink(base, 'w', p)); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base]);
  const text = (l: string) => `Hier ist dein Wochen-Check-in. Einfach antippen, jeden Tag kurz ausfüllen und vor unserem Termin abschicken:\n${l}`;
  const share = () => {
    if (!link) return;
    void shareText(text(link)).then(r => {
      if (r === 'geteilt') onShared();
      else if (r === 'kopiert') { setMsg('Text mit Link kopiert. Jetzt in WhatsApp einfügen.'); setTimeout(onShared, 2500); }
      else if (r === 'fehler') setMsg('Teilen ging nicht. Bitte nochmal versuchen.');
    });
  };
  return (
    <div className="flex flex-col items-end gap-1">
      <Button variant="secondary" disabled={disabled || !link} onClick={share}>🔗 Link senden</Button>
      {msg && <p className="text-right text-xs text-slate-500">{msg}</p>}
    </div>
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

/** Schritte 2 Wochen unter Ziel: Hinweis + Ziel ändern */
function StepMissCard({ miss, onSet }: { miss: NonNullable<ReturnType<typeof stepMiss>>; weightKg: number; onSet: (n: number) => Promise<void> }) {
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState<number | undefined>(Math.min(miss.target, Math.ceil(miss.avg / 500) * 500 + 500));
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  return (
    <Card title={<>🚶 Schritte 2 Wochen unter Ziel <Why text="Die kcal wurden mit den Schritten zu Beginn gerechnet. Unter dem Ziel zu bleiben heißt: Der zusätzliche Verbrauch fehlt, der Plan funktioniert aber trotzdem, nur langsamer. Läuft der Klient weniger als zu Beginn, wird das Defizit kleiner. Das zeigen dann auch die nächsten Check-ins (Gewichtsverlauf)." /></>}>
      <p className="tabular text-sm">Ø <b>{n0(miss.avg)}</b> statt {n0(miss.target)} pro Tag. Das sind ca. <b>{n0(miss.missedKcal)} kcal</b> weniger Verbrauch als mit Ziel.</p>
      {miss.belowStartKcal != null && <p className="mt-1 text-sm text-amber-800">Weniger als zu Beginn ({n0(miss.base!)}): Das Defizit ist ca. {n0(miss.belowStartKcal)} kcal kleiner als geplant.</p>}
      <p className="mt-2 text-sm text-slate-600">Möglichkeiten: ansprechen und dranbleiben · Schritt-Ziel senken · kcal anpassen (Tab Plan).</p>
      {edit ? (
        <div className="mt-3 flex flex-wrap items-end gap-2">
          <Field label="Neues Schritt-Ziel" info="Gilt ab sofort, ohne schrittweise Steigerung. Wieder automatisch: im Profil das Feld leeren."><NumInput step="int" value={val} onChange={setVal} unit="Schritte" /></Field>
          <Button small disabled={!val} onClick={() => val && onSet(val).then(() => setEdit(false))}>Speichern</Button>
          <Button small variant="secondary" onClick={() => setEdit(false)}>Abbrechen</Button>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <Button small variant="secondary" onClick={() => setEdit(true)}>Schritt-Ziel ändern</Button>
          <Button small variant="secondary" onClick={() => setHidden(true)}>Ausblenden</Button>
        </div>
      )}
    </Card>
  );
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
          <div className="w-44"><Field label="Nächster Check-in am" info="Bis zu diesem Tag gelten die Ziele im Bogen. Das Datum steht oben in der PDF."><TextInput type="date" value={next} onChange={setNext} /></Field></div>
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
  /** PDF und Hevy-Datei gern zusammen auswählen: erst die Trainings übernehmen, dann den Bogen öffnen */
  const onFiles = async (list: FileList | null) => {
    const files = [...(list ?? [])];
    const isCsv = (f: File) => /\.csv$/i.test(f.name) || f.type.includes('csv');
    for (const f of files.filter(isCsv)) await hevyImp.importFile(f);
    const pdf = files.find(f => !isCsv(f));
    if (pdf) await onFile(pdf);
    else if (fileInput.current) fileInput.current.value = '';
  };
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
    } catch (e) {
      setImportError(errorText(e, 'Die Datei konnte nicht gelesen werden.'));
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
  const weeks = useMemo(() => evaluateWeeks(checkIns, phases, d => stepTargetAt(full.steps, d, cfg), client.profile.strengthSessionsPerWeek, cfg, workouts),
    [checkIns, phases, full.steps, client.profile.strengthSessionsPerWeek, cfg, workouts]);
  const lastWeek = weeks[weeks.length - 1];
  const adherence = activePhase ? adherenceNote(weeks.filter(w => w.phase?.id === activePhase.id).map(w => ({ kcal: w.c.avgKcal, targetKcal: w.targetKcal }))) : undefined;
  const evalById = new Map(weeks.map(w => [w.c.id, w]));
  const startNew = () => setEditing({ id: newId(), clientId: client.id, date: todayIso(), updatedAt: 0 });
  const schedule = checkInSchedule(client, checkIns, todayIso());
  const signals = useMemo(() => checkInSignals({
    checkIns, phases, sex: client.profile.sex, cycleTracking: client.profile.cycleTracking, ffmKg: full.result.ffm?.value, exerciseKcalPerDay: full.result.tdeeDetail.exerciseKcalPerDay, today: todayIso(),
  }), [checkIns, phases, client.profile.sex, client.profile.cycleTracking, full.result.bmr.main.value]);
  const [editRhythm, setEditRhythm] = useState(false);
  const [reporting, setReporting] = useState(false);

  /** kcal-Anpassung übernehmen; mit `steps` zusätzlich (oder statt) Schritt-Ziel setzen. share = Anteil der kcal-Änderung (1 = ganz, 0 = nur Schritte) */
  const apply = async (share = 1, steps?: number) => {
    if (!activePhase || !suggestion) return;
    const k = Math.round(suggestion.kcalChange * share / 10) * 10;
    const fatC = Math.round(suggestion.fatChangeG * share), carbsC = Math.round((k - fatC * 9) / 4);
    const fatG = activePhase.fatG + (share === 1 ? suggestion.fatChangeG : fatC);
    const carbsG = Math.max(0, activePhase.carbsG + (share === 1 ? suggestion.carbsChangeG : carbsC));
    const kc = share === 1 ? suggestion.kcalChange : k;
    const head = suggestion.reason.split(' (Ist')[0];
    const why = steps ? `${head}: Schritt-Ziel auf ${n0(steps)}${kc ? ` und ${kc} kcal` : ' statt weniger kcal'}.`
      : share === 0 ? `${head}: kcal bleiben, erst das Schritt-Ziel umsetzen.` : suggestion.reason;
    await savePhase({
      ...activePhase, kcal: activePhase.kcal + kc, fatG, carbsG,
      adjustments: [...activePhase.adjustments, { date: todayIso(), kcalChange: kc, carbsChangeG: share === 1 ? suggestion.carbsChangeG : carbsC, fatChangeG: share === 1 ? suggestion.fatChangeG : fatC, reason: why }],
    });
    if (steps) await setStepGoal(steps);
  };
  const setStepGoal = async (n: number) => {
    const fresh = await db.clients.get(client.id);
    if (fresh) await saveClient({ ...fresh, profile: { ...fresh.profile, stepGoal: n, stepRamp: false } });
  };
  const miss = useMemo(() => stepMiss(weeks.map(w => ({ c: w.c, target: w.targetSteps })), full.steps, full.cur.weightKg, client.profile.heightCm, cfg),
    [weeks, full.steps, full.cur.weightKg, client.profile.heightCm, cfg]);
  const so = full.stepOption;
  const hevyImp = useHevyImport(client.id);
  const trainDays = useMemo(() => trainingOverview(workouts, client.training).filter(d => d.active), [workouts, client.training]);
  const hevy = usesHevy(client.profile, workouts);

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
          {!hevy && <Button variant="secondary" small onClick={hevyImp.open}>📥 Hevy-Datei</Button>}
          {checkIns.length > 0 && <Button variant="secondary" small onClick={() => setReporting(r => !r)}>📊 Bericht</Button>}
          <Button small onClick={startNew}>+ Check-in</Button>
        </div>
        <input ref={fileInput} type="file" multiple accept="application/pdf,.pdf,.csv,text/csv,text/comma-separated-values" className="hidden" onChange={e => void onFiles(e.target.files)} />
      </div>
      <StepGuide
        hevy={hevy}
        done={{
          checkIn: !!last && daysBetween(last.date, todayIso()) <= 4,
          hevyFile: workouts.some(w => !w.deletedAt && w.source === 'hevy' && w.start.slice(0, 10) > addDays(todayIso(), -7)),
          adjust: !!last && daysBetween(last.date, todayIso()) <= 4 && !(suggestion && suggestion.kcalChange !== 0 && !dismissed),
          sheet: !schedule.sheetMissing && schedule.status !== 'ueberfaellig' && schedule.status !== 'heute',
        }}
        hasSuggestion={!!(suggestion && suggestion.kcalChange !== 0 && !dismissed)}
        onPdf={() => fileInput.current?.click()} onHevy={hevyImp.open}
        onAdjust={() => document.getElementById('vorschlag')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        onSend={() => setSending(s => !s)}
      />
      {hevyImp.input}
      {importError && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{importError}</p>}
      {hevyImp.msg && <p className={cx('rounded-xl px-3 py-2 text-sm', hevyImp.msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700')}>{hevyImp.msg.text}</p>}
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
      {reporting && <ReportCard client={client} checkIns={checkIns} phases={phases} workouts={workouts} full={full} cfg={cfg} onClose={() => setReporting(false)} />}
      {sending && <SendSheet client={client} full={full} cfg={cfg} checkIns={checkIns} workouts={workouts} schedule={schedule} onClose={() => setSending(false)} />}

      {full.track && <PlanTrackLine t={full.track} />}

      {suggestion && !dismissed && activePhase && (
        <Card id="vorschlag" className={cx('scroll-mt-4', suggestion.kcalChange !== 0 ? 'ring-2 ring-amber-400' : '')}>
          <div className="text-base font-semibold">{suggestion.kcalChange !== 0 ? '💡 Anpassung empfohlen' : suggestion.deferred ? '⏸ Noch abwarten (Zyklus)' : '✅ Im Plan'}</div>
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
          {so && (
            <div className="mt-3 space-y-1.5 rounded-xl bg-slate-50 px-3 py-2 text-sm">
              <div className="font-medium">Oder über Schritte <Why text={`Statt weniger zu essen mehr bewegen: ${n0(so.extraSteps)} Schritte mehr pro Tag verbrauchen etwa so viel wie die ${n0(-suggestion.kcalChange)} kcal [Modell: Schrittlänge × Gewicht]. Schrittzähler weichen oft 10–20 % ab, und ein Teil wird im Alltag unbewusst ausgeglichen. Ob es wirkt, zeigen die nächsten Check-ins.`} /></div>
              <div className="tabular">A · kcal: {kcal(activePhase.kcal)} → {kcal(activePhase.kcal + suggestion.kcalChange)} kcal</div>
              <div className="tabular">B · Schritte: {so.newGoal > so.target ? <>Ziel {n0(so.target)} → <b>{n0(so.newGoal)}</b> pro Tag</> : <>Ziel {n0(so.target)} bleibt, erst umsetzen{so.avgSteps != null ? <> (Ø {n0(so.avgSteps)})</> : null}</>}</div>
              <div className="tabular">C · Beides: {so.combo.kcal} kcal{so.combo.newGoal > so.target ? <> und Ziel {n0(so.combo.newGoal)} Schritte</> : <> und Schritt-Ziel {n0(so.target)} umsetzen</>}</div>
              <p className="font-medium text-brand-700">👉 Empfehlung: {so.recommend === 'schritte' ? 'B (Schritte)' : so.recommend === 'kombi' ? 'C (beides)' : 'A (kcal)'}. {so.why}</p>
            </div>
          )}
          {suggestion.kcalChange !== 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant={so && so.recommend !== 'kcal' ? 'secondary' : 'primary'} onClick={() => apply()}>{so ? 'A: ' : ''}Übernehmen ({suggestion.kcalChange > 0 ? '+' : ''}{suggestion.kcalChange} kcal)</Button>
              {so && <Button variant={so.recommend === 'schritte' ? 'primary' : 'secondary'} onClick={() => apply(0, so.newGoal > so.target ? so.newGoal : undefined).then(() => so.newGoal > so.target ? undefined : setDismissed(true))}>
                {so.newGoal > so.target ? `B: Schritt-Ziel ${n0(so.newGoal)}` : 'B: Ziel bleibt, ansprechen'}
              </Button>}
              {so && <Button variant={so.recommend === 'kombi' ? 'primary' : 'secondary'} onClick={() => apply(so.combo.kcal / suggestion.kcalChange, so.combo.newGoal > so.target ? so.combo.newGoal : undefined)}>C: Beides</Button>}
              <Button variant="secondary" onClick={() => setDismissed(true)}>Ignorieren</Button>
            </div>
          )}
        </Card>
      )}
      {miss && !(so && suggestion && !dismissed) && <StepMissCard miss={miss} weightKg={full.cur.weightKg} onSet={setStepGoal} />}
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
      {trainDays.length > 0 && (
        <Card title="Trainingsziele bis zum nächsten Check-in" info="Das Ziel für jeden Satz (kg × Wiederholungen) nach doppelter Progression, berechnet aus dem letzten Training. Genau so steht es im Wochen-Bogen. Verlauf je Übung und Wiederholungsbereiche im Tab Training.">
          <div className="grid gap-3 sm:grid-cols-2">
            {trainDays.map(d => (
              <div key={d.day} className="rounded-xl bg-slate-50 px-3 py-2">
                <div className="text-sm font-semibold">{d.day} <span className="font-normal text-slate-500">· zuletzt {fmtDate(d.lastStart.slice(0, 10))}</span></div>
                <ul className="mt-1 space-y-0.5 text-sm">
                  {d.exercises.map(e => <li key={e.exercise} className="flex justify-between gap-3"><span className="min-w-0 truncate">{e.exercise}</span><span className="tabular shrink-0 text-slate-700">{e.targets.map(fmtTarget).join(' / ')}</span></li>)}
                </ul>
              </div>
            ))}
          </div>
          <Link to={`/klient/${client.id}/training`} className="mt-2 inline-block text-sm font-medium text-brand-700">Verlauf je Übung →</Link>
        </Card>
      )}
      {waterHint && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">ℹ️ Gewicht gestiegen in der Lutealphase: wahrscheinlich Wassereinlagerung.</p>}
      {!activePhase && checkIns.length > 0 && <p className="text-sm text-slate-500">Für Soll/Ist-Vergleich und Anpassungsvorschläge unter „Plan“ den Plan oder unter „Übersicht“ eine Phase starten.</p>}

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
            <Card info="Ø pro Woche aus den Check-ins. Je gleichmäßiger kcal und Schritte, desto aussagekräftiger ist der Gewichtsverlauf und desto genauer der berechnete Verbrauch." title="Kalorien & Schritte">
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
            <Card info="Zeigt Fortschritt, wenn die Waage stagniert: Sinkt die Taille bei gleichem Gewicht, geht meist Fett runter und Muskeln kommen dazu [Praxis]. Gemessen wird alle 4 Wochen." title="Umfänge (cm)">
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
            <Card info="Körperfett im Verlauf. Nur Werte mit derselben Methode sind vergleichbar. Einzelmessungen schwanken (Wasser, Tageszeit), aussagekräftig ist der Trend über Wochen." title="KFA (%)">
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

        <Card info="Alle eingetragenen Wochen. Spalte „Ziele“: ✓ erfüllt, ≈ knapp, ✗ verfehlt, je ein Zeichen pro Wochenziel (Gewicht, kcal, Protein, Schritte, Training)." title="Alle Check-ins">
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

/** Ablauf am Check-in-Tag: nummerierte Schritte in der richtigen Reihenfolge, mit Häkchen wenn erledigt */
function StepGuide({ hevy, done, hasSuggestion, onPdf, onHevy, onAdjust, onSend }: {
  hevy: boolean;
  done: { checkIn: boolean; hevyFile: boolean; adjust: boolean; sheet: boolean };
  hasSuggestion: boolean;
  onPdf: () => void; onHevy: () => void; onAdjust: () => void; onSend: () => void;
}) {
  const steps = [
    { key: 'pdf', title: hevy ? 'Check-in einlesen' : 'Check-in-PDF einlesen', text: hevy ? 'Bogen-PDF und Hevy-Datei, gern beide zusammen auswählen' : 'Ausgefüllter Bogen', ok: done.checkIn, button: hevy ? '📥 Dateien' : '📥 PDF', on: onPdf },
    ...(hevy ? [{ key: 'hevy', title: 'Hevy-Datei einlesen', text: done.hevyFile ? 'Für die neuen Trainingsziele' : 'Falls nicht schon oben mit ausgewählt', ok: done.hevyFile, button: '📥 Hevy', on: onHevy }] : []),
    { key: 'adjust', title: 'Anpassung prüfen', text: hasSuggestion ? 'A, B oder C antippen' : done.checkIn ? 'Keine offen' : 'Nach dem Einlesen', ok: done.adjust, button: hasSuggestion ? '💡 Ansehen' : undefined, on: onAdjust },
    { key: 'send', title: 'Wochen-Bogen senden', text: 'Mit den neuen Zielen', ok: done.sheet, button: '📤 Senden', on: onSend },
  ];
  const next = steps.findIndex(x => !x.ok);
  return (
    <Card title="Ablauf am Check-in-Tag" info="In dieser Reihenfolge, damit der neue Wochen-Bogen die aktuellen Werte enthält: angepasste Kalorien, aktuelles Schritt-Ziel und neue Trainingsziele. Ein Häkchen heißt: für diese Woche erledigt.">
      <ol className="space-y-1.5">
        {steps.map((x, i) => (
          <li key={x.key} className={cx('flex items-center gap-2.5 rounded-xl px-2.5 py-1.5', i === next ? 'bg-brand-50 ring-1 ring-brand-500' : 'bg-slate-50')}>
            <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-sm font-bold', x.ok ? 'bg-emerald-500 text-white' : i === next ? 'bg-brand-600 text-white' : 'bg-slate-200 text-slate-600')} aria-label={x.ok ? `Schritt ${i + 1} erledigt` : `Schritt ${i + 1}`}>{x.ok ? '✓' : i + 1}</span>
            <div className="min-w-0 flex-1">
              <div className={cx('text-sm font-semibold', x.ok && 'text-slate-500')}>{i + 1}. {x.title}</div>
              <div className="text-xs text-slate-500">{x.text}</div>
            </div>
            {x.button && <Button small variant={i === next ? 'primary' : 'secondary'} onClick={x.on}>{x.button}</Button>}
          </li>
        ))}
      </ol>
    </Card>
  );
}

/** Soll/Ist gegenüber dem Plan beim Start: summiert sich über die Wochen, Woche für Woche schwer zu sehen */
function PlanTrackLine({ t }: { t: NonNullable<FullResult['track']> }) {
  const w = t.weeksAhead;
  const status = Math.abs(w) < 1 ? 'im Plan' : w > 0 ? `ca. ${n1(w)} Wochen voraus` : `ca. ${n1(-w)} Wochen hinter Plan`;
  const tone = Math.abs(w) < 1 ? 'bg-emerald-50 ring-emerald-200 text-emerald-900' : w > 0 ? 'bg-emerald-50 ring-emerald-200 text-emerald-900' : 'bg-amber-50 ring-amber-200 text-amber-900';
  const shift = t.expectedEnd && t.expectedEnd !== t.plannedEnd ? ` Ziel voraussichtlich am ${fmtDate(t.expectedEnd)} (geplant beim Start: ${fmtDate(t.plannedEnd)}).` : ` Geplantes Ziel: ${fmtDate(t.plannedEnd)}.`;
  return (
    <div className={cx('rounded-2xl px-4 py-3 text-sm ring-1', tone)}>
      <b>Soll/Ist:</b> Laut Plan heute {n1(t.sollKg)} kg · Ist {n1(t.istKg)} kg → {status}.{shift}
      <span className="block text-xs opacity-75">Nur für dich. Der Kunde sieht im Bericht weiterhin nur das Positive.</span>
    </div>
  );
}
