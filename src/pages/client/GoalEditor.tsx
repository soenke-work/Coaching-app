import type { ReactNode } from 'react';
import type { GoalDirection, GoalSettings } from '../../data/types';
import { WISHES, defaultConfig, type Wish } from '../../lib/engine';
import { Button, Field, NumInput, Segmented, TextInput, cx } from '../../ui/kit';

const DIRS: { id: GoalDirection; label: string }[] = [
  { id: 'muskel', label: '💪 Muskeln aufbauen' },
  { id: 'abnehmen', label: '🔥 Abnehmen' },
  { id: 'zunehmen', label: '⬆️ Zunehmen' },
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

/** Ziel in Schritten: Richtung (mehrere) → Zahl (optional) → Zeit → Wünsche */
export function GoalEditor({ goal, onChange, sex }: { goal?: GoalSettings; onChange: (g?: GoalSettings) => void; sex?: 'm' | 'f' }) {
  const g: GoalSettings = goal ?? { mode: 'asap', directions: [] };
  const dirs = new Set(g.directions ?? []);
  const up = (patch: Partial<GoalSettings>) => {
    const n = { ...g, ...patch, strategy: undefined, startedAt: undefined, startWeightKg: undefined, startBfPct: undefined };
    onChange(n.directions?.length ? n : undefined);
  };
  const toggleDir = (d: GoalDirection) => {
    const s = new Set(dirs);
    if (s.has(d)) s.delete(d);
    else {
      s.add(d);
      if (d === 'abnehmen') s.delete('zunehmen');
      if (d === 'zunehmen') s.delete('abnehmen');
    }
    up({ directions: DIRS.map(x => x.id).filter(x => s.has(x)) });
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
  const athletic = defaultConfig.plan.athleticBf[sex ?? 'm'];
  const allOpen = (!dirs.has('muskel') || g.muscleMode !== 'kg') && (!dirs.has('zunehmen') || g.gainMode !== 'kg') && !dirs.has('abnehmen');
  const showWishes = WISHES.filter(w => (w.for === 'aufbau' && (dirs.has('muskel') || dirs.has('zunehmen'))) || (w.for === 'abnehmen' && dirs.has('abnehmen')));

  return (
    <div className="space-y-6">
      <Step n={1} title="Was will der Kunde? (mehrere möglich)">
        <div className="flex flex-wrap gap-2">
          {DIRS.map(d => <Chip key={d.id} on={dirs.has(d.id)} onClick={() => toggleDir(d.id)}>{d.label}</Chip>)}
        </div>
        {dirs.has('muskel') && dirs.has('abnehmen') && <p className="text-xs text-slate-500">Kombi: Die App vergleicht Rekomposition, „erst Cut, dann Aufbau“ und „Aufbau, dann Cut“.</p>}
      </Step>

      {dirs.size > 0 && <>
        <Step n={2} title="Wie viel? (optional)">
          {dirs.has('muskel') && (
            <Field label="Muskeln" info="Leer = so viel wie realistisch möglich. Wie viel in der Zeit drin ist, rechnet die App aus Trainingserfahrung und Geschlecht [Modell]." group>
              <Segmented value={g.muscleMode ?? 'offen'} onChange={v => up({ muscleMode: v })} options={[{ value: 'offen', label: 'So viel wie möglich' }, { value: 'kg', label: 'Bestimmte Menge' }]} />
              {g.muscleMode === 'kg' && <div className="mt-2 max-w-48"><NumInput value={g.muscleKg} onChange={v => up({ muscleKg: v })} unit="kg" /></div>}
            </Field>
          )}
          {dirs.has('abnehmen') && (
            <Field label="Abnehmen" info="In kg oder als Ziel-Körperfett, leer = offen. Wer mehr Körperfett hat, kann schneller abnehmen, ohne viel Muskulatur zu verlieren [Studie]." group>
              <Segmented value={g.lossMode ?? 'offen'} onChange={v => up({ lossMode: v })} options={[
                { value: 'offen', label: `Offen (athletisch, ca. ${athletic} % KFA)` }, { value: 'kg', label: 'Kilo' }, { value: 'kfa', label: 'Bis KFA' },
              ]} />
              {g.lossMode === 'kg' && <div className="mt-2 max-w-48"><NumInput value={g.lossKg} onChange={v => up({ lossKg: v })} unit="kg" /></div>}
              {g.lossMode === 'kfa' && <div className="mt-2 max-w-48"><NumInput value={g.targetBfPct} onChange={v => up({ targetBfPct: v })} unit="% KFA" /></div>}
              <p className="mt-2 text-xs text-slate-500">Muskelerhalt ist immer eingeplant: Abnehm-Tempo nach Fettmasse begrenzt, Protein hoch, Krafttraining schwer weiter.{!dirs.has('muskel') && ' Wer noch deutlich Fett hat oder Anfänger ist, baut im Cut oft sogar etwas Muskeln auf – das rechnet die App mit ein.'}</p>
            </Field>
          )}
          {dirs.has('zunehmen') && (
            <Field label="Zunehmen" info="Gewicht zulegen, z. B. bei Untergewicht. Für Muskelaufbau lieber „Muskeln“ wählen." group>
              <Segmented value={g.gainMode ?? 'offen'} onChange={v => up({ gainMode: v })} options={[{ value: 'offen', label: 'Offen' }, { value: 'kg', label: 'Bestimmte Menge' }]} />
              {g.gainMode === 'kg' && <div className="mt-2 max-w-48"><NumInput value={g.gainKg} onChange={v => up({ gainKg: v })} unit="kg" /></div>}
            </Field>
          )}
        </Step>

        <Step n={3} title="Bis wann?">
          <Segmented value={g.mode} onChange={v => up({ mode: v })} options={[{ value: 'asap', label: 'So schnell wie möglich' }, { value: 'monate', label: 'In X Monaten' }, { value: 'datum', label: 'Bis Datum (Event)' }]} />
          {g.mode === 'asap' && <p className="text-xs text-slate-500">{allOpen ? 'Alles offen: Die App plant die nächsten 12 Monate und zeigt, was realistisch drin ist.' : 'Die App sucht den schnellsten sinnvollen Weg und berechnet die Dauer.'}</p>}
          {g.mode === 'monate' && <div className="max-w-48"><NumInput value={g.months} onChange={v => up({ months: v })} unit="Monate" /></div>}
          {g.mode === 'datum' && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Datum"><TextInput type="date" value={g.eventDate} onChange={v => up({ eventDate: v })} /></Field>
              <Field label="Anlass"><TextInput value={g.eventName} onChange={v => up({ eventName: v })} placeholder="z. B. Urlaub, Shooting" /></Field>
            </div>
          )}
        </Step>

        {showWishes.length > 0 && (
          <Step n={4} title="Wünsche des Kunden (optional)">
            <div className="flex flex-wrap gap-2">
              {showWishes.map(w => <Chip key={w.id} on={wishes.has(w.id)} onClick={() => toggleWish(w.id)}>{w.label}</Chip>)}
            </div>
            {showWishes.filter(w => wishes.has(w.id)).map(w => <p key={w.id} className="text-xs text-slate-500"><b>{w.label}:</b> {w.hint}</p>)}
          </Step>
        )}

        {(dirs.has('muskel') || dirs.has('zunehmen')) && (
          <Step n={showWishes.length > 0 ? 5 : 4} title="Wo soll es enden? (optional)">
            <Segmented value={g.endMode ?? 'offen'} onChange={v => up({ endMode: v })} options={[{ value: 'offen', label: 'Wie es kommt' }, { value: 'kfa', label: 'KFA' }, { value: 'kg', label: 'Gewicht' }]} />
            {g.endMode === 'kfa' && <div className="max-w-48"><NumInput value={g.endBfPct} onChange={v => up({ endBfPct: v })} unit="% KFA" /></div>}
            {g.endMode === 'kg' && <div className="max-w-48"><NumInput value={g.endWeightKg} onChange={v => up({ endWeightKg: v })} unit="kg" /></div>}
            <p className="text-xs text-slate-500">
                {g.endMode === 'kfa' || g.endMode === 'kg'
                  ? 'Die App plant am Ende einen Abschluss-Cut ein, damit der Endpunkt erreicht ist (bei festem Zeitraum genau zum Ende).'
                  : `Der Plan endet dort, wo er gerade ist (beim Lean Bulk bis ca. ${defaultConfig.plan.corridor.lean.ceiling[sex ?? 'm']} % KFA). Für ein Ende in Form z. B. ${defaultConfig.plan.corridor.lean.floor[sex ?? 'm']} % KFA eintragen.`}
              </p>
          </Step>
        )}

        <Button variant="ghost" small onClick={() => onChange(undefined)}>Ziel entfernen</Button>
      </>}
    </div>
  );
}
