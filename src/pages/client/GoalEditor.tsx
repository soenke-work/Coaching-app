import type { ReactNode } from 'react';
import type { GoalSettings, MainGoal } from '../../data/types';
import { WISHES, defaultConfig, type Wish } from '../../lib/engine';
import { Button, Field, NumInput, Segmented, TextInput, cx } from '../../ui/kit';

export const MAIN_GOALS: { id: MainGoal; label: string; short: string; text: string }[] = [
  { id: 'abnehmen', label: '🔥 Abnehmen', short: 'Abnehmen',
    text: 'Fett verlieren, so schnell es muskelschonend geht. Muskeln werden gehalten, bei viel Körperfett oder als Einsteiger oft sogar etwas aufgebaut.' },
  { id: 'formen', label: '🔥💪 Abnehmen + Muskeln aufbauen', short: 'Abnehmen + Muskeln',
    text: 'Definierter werden: moderates Defizit, damit nebenbei Muskeln wachsen. Ist ein Mindestgewicht erreicht, geht es mit Rekomposition weiter.' },
  { id: 'aufbau', label: '💪 Muskeln aufbauen', short: 'Muskelaufbau',
    text: 'Lean Bulk mit kleinem Überschuss; ein Bulk nur bei Untergewicht oder auf Wunsch. Wird der KFA zu hoch, plant die App kurze Mini-Cuts ein.' },
  { id: 'halten', label: '⚖️ Halten / Rekomposition', short: 'Halten / Rekomposition',
    text: 'Gewicht etwa halten und Fett gegen Muskeln tauschen. Langsam, aber ohne echte Diät.' },
];

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-pressed={on} onClick={onClick}
      className={cx('rounded-xl px-3 py-2 text-sm ring-1 transition', on ? 'bg-brand-700 text-on-brand ring-brand-700' : 'bg-card text-slate-700 ring-slate-300 hover:bg-slate-50')}>
      {on ? '✓ ' : ''}{children}
    </button>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-brand-100 text-xs text-brand-800">{n}</span>{title}
      </h3>
      <div className="space-y-3 pl-8">{children}</div>
    </section>
  );
}

const wishesFor = (main?: MainGoal) => WISHES.filter(w => (w.for === 'aufbau' && main === 'aufbau') || (w.for === 'abnehmen' && (main === 'abnehmen' || main === 'formen')));

/** Ziel in Schritten: Hauptziel → Zielwerte (optional) → Zeit → Wünsche. Die Reihenfolge der Phasen wählt die App. */
export function GoalEditor({ goal, onChange, sex }: { goal?: GoalSettings; onChange: (g?: GoalSettings) => void; sex?: 'm' | 'f' }) {
  const g: GoalSettings = goal ?? { mode: 'asap' };
  const main = g.main;
  const up = (patch: Partial<GoalSettings>) => {
    const n: GoalSettings = { ...g, ...patch, directions: undefined, strategy: undefined, startedAt: undefined, startWeightKg: undefined, startBfPct: undefined };
    onChange(n.main ? n : undefined);
  };
  const pickMain = (m: MainGoal) => {
    if (m === main) return;
    const allowed = new Set(wishesFor(m).map(w => w.id));
    up({
      main: m,
      // Zielgewicht bedeutet je Hauptziel etwas anderes → zurücksetzen
      targetWeightKg: undefined,
      targetBfPct: m === 'aufbau' ? undefined : g.targetBfPct,
      muscleKg: m === 'aufbau' ? g.muscleKg : undefined,
      endMode: m === 'aufbau' ? g.endMode : undefined, endBfPct: m === 'aufbau' ? g.endBfPct : undefined, endWeightKg: m === 'aufbau' ? g.endWeightKg : undefined,
      wishes: (g.wishes ?? []).filter(w => allowed.has(w)),
    });
  };
  const wishes = new Set(g.wishes ?? []);
  const toggleWish = (w: Wish) => {
    const s = new Set(wishes);
    if (s.has(w)) s.delete(w);
    else {
      s.add(w);
      WISHES.find(x => x.id === w)?.excludes?.forEach(e => s.delete(e));
    }
    up({ wishes: [...s] });
  };
  const sx = sex ?? 'm';
  const athletic = defaultConfig.plan.athleticBf[sx];
  const open = main === 'halten' ? !g.targetBfPct : main === 'aufbau' ? !g.muscleKg && !g.targetWeightKg : false;
  const showWishes = wishesFor(main);
  const horizon = defaultConfig.plan.horizonWeeks;
  let n = 1;

  return (
    <div className="space-y-6">
      <Step n={n++} title="Hauptziel">
        <div className="grid gap-2 sm:grid-cols-2">
          {MAIN_GOALS.map(m => (
            <button key={m.id} type="button" aria-pressed={main === m.id} onClick={() => pickMain(m.id)}
              className={cx('rounded-xl p-3 text-left ring-1 transition', main === m.id ? 'bg-brand-50 ring-2 ring-brand-600' : 'bg-card ring-slate-300 hover:bg-slate-50')}>
              <div className="text-sm font-semibold text-slate-800">{main === m.id ? '✓ ' : ''}{m.label}</div>
              <div className="mt-1 text-xs text-slate-500">{m.text}</div>
            </button>
          ))}
        </div>
        {main && <p className="text-xs text-slate-500">Die Reihenfolge der Phasen (Cut, Rekomposition, Lean Bulk, Mini-Cut) wählt die App selbst: der schnellste Weg, bei dem möglichst viel Muskulatur erhalten bzw. aufgebaut wird.</p>}
      </Step>

      {main && <>
        <Step n={n++} title="Zielwerte (optional)">
          {main === 'abnehmen' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Zielgewicht" info="Leer lassen, wenn nur der KFA zählt."><NumInput value={g.targetWeightKg} onChange={v => up({ targetWeightKg: v })} unit="kg" /></Field>
              <Field label="Ziel-KFA" info={`Leer = athletisch (ca. ${athletic} % KFA), wenn auch kein Zielgewicht eingetragen ist.`}><NumInput value={g.targetBfPct} onChange={v => up({ targetBfPct: v })} unit="% KFA" /></Field>
              <p className="text-xs text-slate-500 sm:col-span-2">Beides eingetragen: der Plan läuft, bis beides erreicht ist. Das Tempo richtet sich nach der Fettmasse (wer mehr Fett hat, kann schneller abnehmen, ohne Muskeln zu verlieren) [Studie].</p>
            </div>
          )}
          {main === 'formen' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Ziel-KFA" info={`Leer = athletisch (ca. ${athletic} % KFA).`}><NumInput value={g.targetBfPct} onChange={v => up({ targetBfPct: v })} unit="% KFA" /></Field>
              <Field label="Nicht unter Gewicht" info="Optional. Ist dieses Gewicht erreicht, aber der KFA noch nicht, plant die App Rekomposition (Gewicht hält). Das ist deutlich langsamer; die App zeigt dann, wie schnell es ohne Grenze ginge."><NumInput value={g.targetWeightKg} onChange={v => up({ targetWeightKg: v })} unit="kg" /></Field>
            </div>
          )}
          {main === 'aufbau' && <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Muskeln" info="Leer = so viel wie realistisch möglich. Wie viel drin ist, rechnet die App aus Trainingserfahrung und Geschlecht [Modell]."><NumInput value={g.muscleKg} onChange={v => up({ muscleKg: v })} unit="kg" /></Field>
              <Field label="Zielgewicht" info="Optional, z. B. bei Untergewicht. Für reinen Muskelaufbau lieber „Muskeln“ eintragen."><NumInput value={g.targetWeightKg} onChange={v => up({ targetWeightKg: v })} unit="kg" /></Field>
            </div>
            <Field label="Wo soll es enden?" group>
              <Segmented value={g.endMode ?? 'offen'} onChange={v => up({ endMode: v })} options={[{ value: 'offen', label: 'Wie es kommt' }, { value: 'kfa', label: 'KFA' }, { value: 'kg', label: 'Gewicht' }]} />
              {g.endMode === 'kfa' && <div className="mt-2 max-w-48"><NumInput value={g.endBfPct} onChange={v => up({ endBfPct: v })} unit="% KFA" /></div>}
              {g.endMode === 'kg' && <div className="mt-2 max-w-48"><NumInput value={g.endWeightKg} onChange={v => up({ endWeightKg: v })} unit="kg" /></div>}
              <p className="mt-2 text-xs text-slate-500">
                {g.endMode === 'kfa' || g.endMode === 'kg'
                  ? 'Am Ende plant die App einen Abschluss-Cut ein, damit der Endpunkt erreicht ist.'
                  : `Der Plan endet dort, wo er gerade ist (beim Lean Bulk bis ca. ${defaultConfig.plan.corridor.lean.ceiling[sx]} % KFA).`}
              </p>
            </Field>
          </>}
          {main === 'halten' && (
            <div className="max-w-60">
              <Field label="Ziel-KFA" info="Optional. Leer = die App zeigt, was in den nächsten Wochen realistisch ist."><NumInput value={g.targetBfPct} onChange={v => up({ targetBfPct: v })} unit="% KFA" /></Field>
            </div>
          )}
        </Step>

        <Step n={n++} title="Bis wann?">
          <Segmented value={g.mode} onChange={v => up({ mode: v })} options={[{ value: 'asap', label: 'So schnell wie sinnvoll' }, { value: 'monate', label: 'In X Monaten' }, { value: 'datum', label: 'Bis Datum (Event)' }]} />
          {g.mode === 'asap' && <p className="text-xs text-slate-500">{open
            ? `Ohne Zielwert plant die App die nächsten ${horizon} Wochen und rechnet nach jedem Check-in weiter.`
            : 'Die App sucht den schnellsten sinnvollen Weg, berechnet die Dauer und hört beim Ziel auf.'}</p>}
          {g.mode === 'monate' && <div className="max-w-48"><NumInput value={g.months} onChange={v => up({ months: v })} unit="Monate" /></div>}
          {g.mode === 'datum' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Datum"><TextInput type="date" value={g.eventDate} onChange={v => up({ eventDate: v })} /></Field>
              <Field label="Anlass"><TextInput value={g.eventName} onChange={v => up({ eventName: v })} placeholder="z. B. Urlaub, Shooting" /></Field>
            </div>
          )}
        </Step>

        {showWishes.length > 0 && (
          <Step n={n++} title="Wünsche des Kunden (optional)">
            <div className="flex flex-wrap gap-2">
              {showWishes.map(w => <Chip key={w.id} on={wishes.has(w.id)} onClick={() => toggleWish(w.id)}>{w.label}</Chip>)}
            </div>
            {showWishes.filter(w => wishes.has(w.id)).map(w => <p key={w.id} className="text-xs text-slate-500"><b>{w.label}:</b> {w.hint}</p>)}
          </Step>
        )}

        <Button variant="ghost" small onClick={() => onChange(undefined)}>Ziel entfernen</Button>
      </>}
    </div>
  );
}
