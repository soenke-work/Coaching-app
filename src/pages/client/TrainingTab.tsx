import { useMemo, useRef, useState } from 'react';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { deleteWorkout, newId, saveClient, saveWorkouts, todayIso } from '../../data/db';
import { fmtDate } from '../../data/compute';
import type { TrainingSettings, WorkoutRecord, WorkoutSet } from '../../data/types';
import { DEFAULT_REPS, fmtSet, fmtTarget, repRange, trainingOverview, type ExerciseProgress, type ProgressStatus } from '../../lib/training';
import { Button, Card, Empty, Field, NumInput, TextInput, Why, cx, n1 } from '../../ui/kit';
import { axisProps, tooltipProps, useChartColors } from '../../ui/theme';
import type { TabProps } from './shared';
import { errorText, isStaleChunk } from '../../ui/staleChunk';

const STATUS: Record<ProgressStatus, { label: string; cls: string }> = {
  neu: { label: 'neu', cls: 'bg-slate-100 text-slate-600' },
  steigt: { label: '↑ steigt', cls: 'bg-emerald-50 text-emerald-700' },
  gleich: { label: '→ gleich', cls: 'bg-slate-100 text-slate-600' },
  stagniert: { label: '⏸ stagniert', cls: 'bg-amber-50 text-amber-800' },
  faellt: { label: '↓ fällt', cls: 'bg-rose-50 text-rose-700' },
};
const dateOf = (start: string) => fmtDate(start.slice(0, 10));
const SOURCE = { hevy: 'Hevy', bogen: 'Wochen-Bogen', manuell: 'manuell' } as const;

function RangeEditor({ value, onSave, onReset, label }: { value: [number, number]; onSave: (v: [number, number]) => void; onReset?: () => void; label: string }) {
  const [a, setA] = useState<number | undefined>(value[0]);
  const [b, setB] = useState<number | undefined>(value[1]);
  const ok = a != null && b != null && a >= 1 && b > a && b <= 50;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <span className="w-full text-sm font-medium">{label}</span>
      <div className="w-20"><Field label="von"><NumInput step="int" value={a} onChange={setA} /></Field></div>
      <div className="w-20"><Field label="bis"><NumInput step="int" value={b} onChange={setB} /></Field></div>
      <Button small disabled={!ok || (a === value[0] && b === value[1])} onClick={() => ok && onSave([a!, b!])}>Übernehmen</Button>
      {onReset && <Button small variant="ghost" onClick={onReset}>Standard</Button>}
    </div>
  );
}

function ExerciseRow({ e, settings, onSettings }: { e: ExerciseProgress; settings: TrainingSettings; onSettings: (s: TrainingSettings) => void }) {
  const [open, setOpen] = useState(false);
  const cc = useChartColors();
  const own = settings.exerciseReps?.[e.exercise];
  return (
    <li className="border-t border-slate-100 py-2 first:border-t-0">
      <button className="flex w-full items-start justify-between gap-2 text-left" onClick={() => setOpen(o => !o)}>
        <div className="min-w-0">
          <div className="font-medium">{e.exercise}</div>
          <div className="tabular text-xs text-slate-500">Zuletzt {dateOf(e.lastStart)}: {e.last.map(fmtSet).join(' · ')}</div>
          <div className="tabular text-sm">
            Ziel: {e.targets.map((t, i) => <span key={i} className={cx(t.up && 'font-semibold text-emerald-700')}>{i > 0 && ' · '}{t.up && '↑ '}{fmtTarget(t)}</span>)}
            <span className="text-xs text-slate-500"> ({e.bodyweight ? 'Wiederholungen' : `${e.range[0]}–${e.range[1]} Wdh.`})</span>
          </div>
        </div>
        <span className={cx('shrink-0 rounded-full px-2 py-0.5 text-xs font-medium', STATUS[e.status].cls)}>{STATUS[e.status].label}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-3 rounded-xl bg-slate-50 p-3">
          {e.sessions.length > 1 && (
            <div className="h-40">
              <ResponsiveContainer>
                <LineChart data={e.sessions.map(s => ({ label: dateOf(s.start).slice(0, 6), score: Math.round(s.score * 10) / 10, sets: s.sets.map(fmtSet).join(' · ') }))} margin={{ left: -20, right: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                  <XAxis dataKey="label" {...axisProps(cc)} />
                  <YAxis {...axisProps(cc)} domain={['dataMin - 2', 'dataMax + 2']} tickFormatter={v => String(Math.round(v))} />
                  <Tooltip {...tooltipProps(cc)} formatter={(v, _n, p) => [`${n1(Number(v))}${e.bodyweight ? ' Wdh.' : ' kg'} (${(p.payload as { sets: string }).sets})`, e.bodyweight ? 'Beste Wdh.' : 'Geschätztes 1RM']} />
                  <Line isAnimationActive={false} dataKey="score" stroke={cc.main} strokeWidth={2} dot={{ r: 2 }} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="text-xs text-slate-500">{e.bodyweight ? 'Ohne Gewicht: Verlauf der besten Wiederholungszahl.' : 'Kurve: geschätztes Maximalgewicht für 1 Wiederholung (Epley) aus dem besten Arbeitssatz, nur zum Vergleichen der Einheiten.'} Stagniert = in den letzten 3 Einheiten nicht besser als davor.</p>
          {!e.bodyweight && (
            <RangeEditor label="Wiederholungen für diese Übung" value={e.range}
              onSave={r => onSettings({ ...settings, exerciseReps: { ...settings.exerciseReps, [e.exercise]: r } })}
              onReset={own ? () => { const x = { ...settings.exerciseReps }; delete x[e.exercise]; onSettings({ ...settings, exerciseReps: x }); } : undefined} />
          )}
        </div>
      )}
    </li>
  );
}

interface FormEx { exercise: string; sets: { kg?: number; reps?: number }[] }

function WorkoutForm({ clientId, workouts, onDone }: { clientId: string; workouts: WorkoutRecord[]; onDone: () => void }) {
  const [date, setDate] = useState(todayIso());
  const [day, setDay] = useState('');
  const [items, setItems] = useState<FormEx[]>([{ exercise: '', sets: [{}, {}] }]);
  const days = useMemo(() => [...new Set(workouts.map(w => w.day))], [workouts]);
  const exercises = useMemo(() => [...new Set(workouts.flatMap(w => w.sets.map(s => s.exercise)))].sort(), [workouts]);
  const overview = useMemo(() => trainingOverview(workouts), [workouts]);
  const pickDay = (d: string) => {
    setDay(d);
    const td = overview.find(x => x.day === d);
    if (td && items.every(i => !i.exercise)) setItems(td.exercises.map(e => ({ exercise: e.exercise, sets: e.last.map(() => ({})) })));
  };
  const upd = (i: number, f: (x: FormEx) => FormEx) => setItems(a => a.map((x, j) => (j === i ? f(x) : x)));
  const save = async () => {
    const sets: WorkoutSet[] = items.filter(x => x.exercise.trim()).flatMap(x => x.sets.filter(s => (s.reps ?? 0) > 0).map((s, i) => ({ exercise: x.exercise.trim(), set: i, type: 'normal' as const, kg: s.kg, reps: s.reps })));
    if (!day.trim()) return alert('Bitte den Trainingstag angeben (z. B. „Push“).');
    if (!sets.length) return alert('Mindestens einen Satz mit Wiederholungen eintragen.');
    const key = `manuell|${newId()}`;
    await saveWorkouts([{ id: `${clientId}:${key}`, clientId, key, day: day.trim(), start: `${date}T12:00`, source: 'manuell', sets, updatedAt: 0 }]);
    onDone();
  };
  const placeholder = (ex: string, i: number) => overview.find(x => x.day === day)?.exercises.find(e => e.exercise === ex)?.targets[i];
  return (
    <Card info="Für Klienten ohne Hevy: Sätze von Hand eintragen. Mit Hevy einfach den CSV-Export einlesen. Übungen, die 2 Wochen nicht mehr gemacht werden, fallen aus dem Plan und kommen zurück, sobald sie wieder gemacht werden." title="Training eintragen">
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Datum"><TextInput type="date" value={date} onChange={setDate} /></Field>
          <Field label="Trainingstag" hint="Gleicher Name wie sonst, z. B. „Push“: so wird pro Tag verglichen">
            <TextInput list="tr-days" value={day} onChange={pickDay} placeholder="z. B. Push" />
          </Field>
        </div>
        <datalist id="tr-days">{days.map(d => <option key={d} value={d} />)}</datalist>
        <datalist id="tr-ex">{exercises.map(d => <option key={d} value={d} />)}</datalist>
        {items.map((x, i) => (
          <div key={i} className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1"><Field label="Übung"><TextInput list="tr-ex" value={x.exercise} onChange={v => upd(i, y => ({ ...y, exercise: v }))} /></Field></div>
              <button className="px-2 pb-3 text-red-600" aria-label="Übung entfernen" onClick={() => setItems(a => a.filter((_, j) => j !== i))}>✕</button>
            </div>
            {x.sets.map((s, k) => {
              const ph = placeholder(x.exercise, k);
              return (
                <div key={k} className="grid grid-cols-[3.5rem_1fr_1fr] items-center gap-2">
                  <span className="text-sm text-slate-500">Satz {k + 1}</span>
                  <NumInput value={s.kg} unit="kg" placeholder={ph?.kg != null ? String(ph.kg).replace('.', ',') : ''} onChange={v => upd(i, y => ({ ...y, sets: y.sets.map((z, m) => (m === k ? { ...z, kg: v } : z)) }))} />
                  <NumInput step="int" value={s.reps} unit="Wdh." placeholder={ph ? String(ph.reps) : ''} onChange={v => upd(i, y => ({ ...y, sets: y.sets.map((z, m) => (m === k ? { ...z, reps: v } : z)) }))} />
                </div>
              );
            })}
            <Button small variant="ghost" onClick={() => upd(i, y => ({ ...y, sets: [...y.sets, {}] }))}>+ Satz</Button>
          </div>
        ))}
        <Button small variant="secondary" onClick={() => setItems(a => [...a, { exercise: '', sets: [{}, {}] }])}>+ Übung</Button>
        <p className="text-xs text-slate-500">Nur Arbeitssätze eintragen (kein Aufwärmen, keine Dropsätze). Ohne Gewicht (z. B. Klimmzug) kg leer lassen. Grau: Ziel laut Plan.</p>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onDone}>Abbrechen</Button>
          <Button onClick={save}>Speichern</Button>
        </div>
      </div>
    </Card>
  );
}

export default function TrainingTab({ client, workouts }: TabProps) {
  const settings: TrainingSettings = client.training ?? {};
  const days = useMemo(() => trainingOverview(workouts, client.training), [workouts, client.training]);
  const active = days.filter(d => d.active), old = days.filter(d => !d.active);
  const [adding, setAdding] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [showRange, setShowRange] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const saveSettings = (t: TrainingSettings) => saveClient({ ...client, training: t });

  const onFile = async (f?: File) => {
    if (!f) return;
    setMsg(undefined);
    try {
      const { parseHevyCsv } = await import('../../lib/hevy');
      const r = parseHevyCsv(await f.text(), client.id);
      const added = await saveWorkouts(r.workouts.map(w => ({ ...w, updatedAt: 0 })));
      const last = r.workouts[r.workouts.length - 1];
      setMsg({ ok: true, text: `${added} neue Training${added === 1 ? '' : 's'} übernommen, ${r.workouts.length - added} waren schon da${last ? ` (neuestes: ${dateOf(last.start)})` : ''}.${r.warnings.length ? ' ' + r.warnings.join(' ') : ''}` });
    } catch (e) {
      setMsg({ ok: false, text: isStaleChunk(e) ? errorText(e, '') : (e as Error).message || 'Die Datei konnte nicht gelesen werden.' });
    } finally {
      if (file.current) file.current.value = '';
    }
  };

  if (adding) return <WorkoutForm clientId={client.id} workouts={workouts} onDone={() => setAdding(false)} />;
  const range = repRange(settings, '');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Training</h2>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" small onClick={() => file.current?.click()}>📥 Hevy-Datei einlesen</Button>
          <Button small onClick={() => setAdding(true)}>+ Training</Button>
        </div>
        <input ref={file} type="file" accept=".csv,text/csv,text/comma-separated-values" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      </div>
      {msg && <p className={cx('rounded-xl px-3 py-2 text-sm', msg.ok ? 'bg-emerald-50 text-emerald-800' : 'bg-red-50 text-red-700')}>{msg.text}</p>}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm">
            Wiederholungsbereich: <b>{range[0]}–{range[1]}</b>{!settings.repMin && ' (Standard)'}
            <Why text={`Doppelte Progression je Satz: gleiches Gewicht, bis der Satz das obere Ende (${range[1]}) erreicht, dann nächstes Gewicht ab ${range[0]} Wiederholungen. Die nächste Gewichtsstufe kommt aus dem eigenen Verlauf (passt zu Maschinen), sonst +2,5 kg. Für den Muskelaufbau sind Bereiche von etwa 6 bis 30 Wiederholungen ähnlich wirksam, wenn nah am Muskelversagen trainiert wird.`} />
          </p>
          <Button small variant="ghost" onClick={() => setShowRange(s => !s)}>{showRange ? 'Schließen' : 'Ändern'}</Button>
        </div>
        {showRange && <div className="mt-3"><RangeEditor label="Wiederholungen für alle Übungen" value={range}
          onSave={r => { saveSettings({ ...settings, repMin: r[0], repMax: r[1] }); setShowRange(false); }}
          onReset={settings.repMin ? () => { saveSettings({ ...settings, repMin: undefined, repMax: undefined }); setShowRange(false); } : undefined} /></div>}
      </Card>

      {workouts.length === 0 ? (
        <Empty>
          Noch keine Trainings. In Hevy: <b>Profil → Einstellungen → Daten exportieren → Workouts exportieren</b>. Die Datei (CSV) einmal pro Woche schicken lassen und hier einlesen; schon vorhandene Trainings werden übersprungen. Ohne Hevy: „+ Training“ oder die Trainings-Tabelle im Wochen-Bogen.
          <br /><span className="text-xs">Standard: {DEFAULT_REPS[0]}–{DEFAULT_REPS[1]} Wiederholungen.</span>
        </Empty>
      ) : <>
        {(() => {
          const stuck = active.flatMap(d => d.exercises.filter(e => e.status === 'stagniert' || e.status === 'faellt'));
          const all = active.reduce((a, d) => a + d.exercises.length, 0);
          return stuck.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">💬 Fürs Telefonat: {stuck.length} von {all} Übungen ohne Fortschritt in den letzten 3 Einheiten (⏸/↓). Mögliche Gründe: Schlaf, Kaloriendefizit, Technik, Erholung; eine sichere Ursache gibt es nicht.</p>;
        })()}
        {active.map((d, i) => {
          const cnt = (st: ProgressStatus[]) => d.exercises.filter(e => st.includes(e.status)).length;
          const up = cnt(['steigt']), stuck = cnt(['stagniert', 'faellt']);
          return (
            <details key={d.day} open={i === 0 || undefined} className="group rounded-2xl bg-card px-4 py-3 shadow-sm ring-1 ring-slate-200">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2">
                <span><b>{d.day}</b> <span className="text-sm text-slate-500">· {dateOf(d.lastStart)} · {d.exercises.length} Übungen</span></span>
                <span className="flex shrink-0 items-center gap-1.5 text-xs">
                  {up > 0 && <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">↑ {up}</span>}
                  {stuck > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">⏸ {stuck}</span>}
                  <span className="text-slate-400 transition group-open:rotate-90">›</span>
                </span>
              </summary>
              <ul className="mt-2">{d.exercises.map(e => <ExerciseRow key={e.exercise} e={e} settings={settings} onSettings={saveSettings} />)}</ul>
            </details>
          );
        })}
        {old.length > 0 && (
          <details className="rounded-2xl bg-card p-4 ring-1 ring-slate-200">
            <summary className="cursor-pointer font-medium">Frühere Trainingstage ({old.length})</summary>
            <ul className="mt-2 space-y-1 text-sm">{old.map(d => <li key={d.day}>{d.day} <span className="text-slate-500">· zuletzt {dateOf(d.lastStart)} · {d.sessionCount}×</span></li>)}</ul>
          </details>
        )}
        <details className="rounded-2xl bg-card p-4 ring-1 ring-slate-200">
          <summary className="cursor-pointer font-medium">Alle Trainings ({workouts.length})</summary>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {[...workouts].reverse().slice(0, 60).map(w => (
              <li key={w.id} className="flex items-center justify-between gap-2 py-1.5">
                <span>{dateOf(w.start)} · <b>{w.day}</b> <span className="text-slate-500">· {new Set(w.sets.map(s => s.exercise)).size} Übungen · {SOURCE[w.source]}</span></span>
                <button className="px-1 text-red-600" aria-label="Training löschen" onClick={() => window.confirm(`Training „${w.day}“ vom ${dateOf(w.start)} löschen?`) && deleteWorkout(w.id)}>✕</button>
              </li>
            ))}
          </ul>
          {workouts.length > 60 && <p className="mt-1 text-xs text-slate-500">Die neuesten 60 von {workouts.length}.</p>}
        </details>
      </>}
    </div>
  );
}
