import type { ReactNode } from 'react';
import type { GoalLook, GoalSettings, GoalWant, MainGoal } from '../../data/types';
import { MAIN_LABEL, mainFromWants } from '../../data/compute';
import { LOOKS, defaultConfig } from '../../lib/engine';
import { Button, Field, NumInput, Segmented, TextInput, cx } from '../../ui/kit';

/** Häkchen in Alltagssprache; mehrere möglich, die Priorität setzt die App */
export const WANTS: { id: GoalWant; label: string }[] = [
  { id: 'aussehen', label: '✨ Einfach besser aussehen' },
  { id: 'abnehmen', label: '🔥 Abnehmen' },
  { id: 'muskeln', label: '💪 Muskeln aufbauen' },
  { id: 'halten', label: '⚖️ Gewicht halten' },
];

/** Was die App daraus macht (kurz erklärt) */
export const MAIN_TEXT: Record<MainGoal, string> = {
  aussehen: 'Die App wählt nach dem KFA: bei viel Körperfett erst abnehmen, dann Abnehmen + Muskeln, wer schlank ist, baut Muskeln auf. Der nächste Schritt wird vorgeschlagen, sobald er fällig ist.',
  abnehmen: 'Fett verlieren, so schnell es muskelschonend geht. Muskeln werden gehalten. Der Plan endet am Ziel.',
  formen: 'Moderates Defizit, damit nebenbei Muskeln wachsen; ggf. danach Rekomposition. Der Plan endet am Ziel.',
  aufbau: 'Lean Bulk mit kleinem Überschuss (Bulk nur bei Untergewicht). Bei hohem KFA ohne Cut vorneweg.',
  halten: 'Gewicht etwa halten, Fett gegen Muskeln tauschen (Rekomposition).',
};

export const MAIN_SHORT = MAIN_LABEL;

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

/** Zielfigur in Alltagssprache (mehrere möglich) oder KFA-Zahl (für Kunden mit Ahnung) */
function LookField({ g, up, sex }: { g: GoalSettings; up: (p: Partial<GoalSettings>) => void; sex: 'm' | 'f' }) {
  const l = defaultConfig.plan.look;
  const sel = new Set(g.looks ?? []);
  const hint: Partial<Record<GoalLook, string>> = {
    schlanker: `ca. ${l.schlankerPts} %-Punkte weniger KFA`, flach: `ca. ${l.flach[sex]} % KFA`, bauchmuskeln: `ca. ${l.bauchmuskeln[sex]} % KFA`,
    straffer: `bis athletisch, ca. ${defaultConfig.plan.athleticBf[sex]} % KFA`, muskuloeser: 'Muskelaufbau mit drin',
    breiter: 'Muskelaufbau, Training: Oberkörper priorisieren', po_beine: 'Muskelaufbau, Training: Unterkörper priorisieren',
  };
  const toggle = (id: GoalLook) => { const s = new Set(sel); if (s.has(id)) s.delete(id); else s.add(id); up({ looks: LOOKS.map(o => o.id).filter(x => s.has(x)) }); };
  return (
    <Field label="Wie möchte der Kunde aussehen? (mehrere möglich)" info="Alltagssprache; die App übersetzt das in Ziel-KFA bzw. Muskelaufbau [Praxis]. Bei mehreren KFA-Zielen zählt das niedrigste. Eine eingetragene KFA-Zahl schlägt die KFA-Optionen." group>
      <div className="flex flex-wrap gap-2">
        {LOOKS.map(o => <Chip key={o.id} on={sel.has(o.id)} onClick={() => toggle(o.id)}>{o.label}</Chip>)}
      </div>
      {sel.size > 0 && <p className="mt-1 text-xs text-slate-500">{[...sel].map(x => `${LOOKS.find(o => o.id === x)?.label}: ${hint[x]}`).join(' · ')}</p>}
      <div className="mt-2 max-w-48"><NumInput value={g.targetBfPct} onChange={v => up({ targetBfPct: v })} unit="% KFA" placeholder="oder Zahl" /></div>
    </Field>
  );
}

/** Ziel in Schritten: Häkchen → Zielwerte (optional) → Zeit → Was danach. Die Reihenfolge der Phasen wählt die App. */
export function GoalEditor({ goal, onChange, sex }: { goal?: GoalSettings; onChange: (g?: GoalSettings) => void; sex?: 'm' | 'f' }) {
  const g: GoalSettings = goal ?? { mode: 'asap' };
  const wants = new Set(g.wants ?? []);
  const main = g.wants?.length ? mainFromWants(g.wants, g.looks) : undefined;
  const sx = sex ?? 'm';
  const up = (patch: Partial<GoalSettings>) => {
    const n: GoalSettings = { ...g, ...patch, directions: undefined, wishes: undefined, strategy: undefined, startedAt: undefined, startWeightKg: undefined, startBfPct: undefined, startSeries: undefined, startTotalWeeks: undefined };
    if (n.wants?.length) n.main = mainFromWants(n.wants, n.looks);
    onChange(n.wants?.length ? n : undefined);
  };
  const toggle = (w: GoalWant) => {
    const s = new Set(wants);
    if (s.has(w)) s.delete(w); else s.add(w);
    const list = WANTS.map(x => x.id).filter(x => s.has(x));
    const nextMain = list.length ? mainFromWants(list, g.looks) : undefined;
    // Zielgewicht bedeutet je Hauptziel etwas anderes → beim Wechsel zurücksetzen
    const reset = nextMain !== main ? { targetWeightKg: undefined } : {};
    up({ wants: list, ...reset, ...(nextMain !== 'aufbau' ? { muscleKg: undefined, endMode: undefined, endBfPct: undefined, endWeightKg: undefined } : {}) });
  };
  const open = main === 'aufbau' ? !g.muscleKg && !g.targetWeightKg : main === 'aussehen' || main === 'halten' ? !g.targetBfPct && !g.looks?.length : false;
  const horizon = defaultConfig.plan.horizonWeeks;
  let n = 1;

  return (
    <div className="space-y-6">
      <Step n={n++} title="Was will der Kunde? (mehrere möglich)">
        <div className="flex flex-wrap gap-2">
          {WANTS.map(w => <Chip key={w.id} on={wants.has(w.id)} onClick={() => toggle(w.id)}>{w.label}</Chip>)}
        </div>
        {main && (
          <div className="rounded-xl bg-brand-50 px-3 py-2 text-sm ring-1 ring-brand-200">
            → Die App plant: <b>{MAIN_LABEL[main]}</b>
            <p className="mt-1 text-xs text-slate-600">{MAIN_TEXT[main]}</p>
            {wants.has('abnehmen') && wants.has('halten') && <p className="mt-1 text-xs text-amber-700">Abnehmen und Gewicht halten widersprechen sich: Abnehmen zählt.</p>}
          </div>
        )}
      </Step>

      {main && <>
        <Step n={n++} title="Zielwerte (optional)">
          {main === 'abnehmen' && <>
            <div className="max-w-60"><Field label="Zielgewicht" info="Leer lassen, wenn nur die Figur bzw. der KFA zählt."><NumInput value={g.targetWeightKg} onChange={v => up({ targetWeightKg: v })} unit="kg" /></Field></div>
            <LookField g={g} up={up} sex={sx} />
            <p className="text-xs text-slate-500">Nichts eingetragen: bis athletisch (ca. {defaultConfig.plan.athleticBf[sx]} % KFA). Beides eingetragen: der Plan läuft, bis beides erreicht ist.</p>
          </>}
          {main === 'formen' && <>
            <LookField g={g} up={up} sex={sx} />
            <div className="max-w-60"><Field label="Nicht unter Gewicht" info="Optional. Ginge das nur über eine lange Rekomposition, zählt der KFA (Zeit geht vor) und die App zeigt das an."><NumInput value={g.targetWeightKg} onChange={v => up({ targetWeightKg: v })} unit="kg" /></Field></div>
          </>}
          {(main === 'halten' || main === 'aussehen') && <LookField g={g} up={up} sex={sx} />}
          {main === 'aufbau' && <>
            <LookField g={g} up={up} sex={sx} />
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Muskeln" info="Leer = so viel wie realistisch möglich [Modell]."><NumInput value={g.muscleKg} onChange={v => up({ muscleKg: v })} unit="kg" /></Field>
              <Field label="Zielgewicht" info="Optional, z. B. bei Untergewicht."><NumInput value={g.targetWeightKg} onChange={v => up({ targetWeightKg: v })} unit="kg" /></Field>
            </div>
            <Field label="Wo soll es enden?" group>
              <Segmented value={g.endMode ?? 'offen'} onChange={v => up({ endMode: v })} options={[{ value: 'offen', label: 'Wie es kommt' }, { value: 'kfa', label: 'KFA' }, { value: 'kg', label: 'Gewicht' }]} />
              {g.endMode === 'kfa' && <div className="mt-2 max-w-48"><NumInput value={g.endBfPct} onChange={v => up({ endBfPct: v })} unit="% KFA" /></div>}
              {g.endMode === 'kg' && <div className="mt-2 max-w-48"><NumInput value={g.endWeightKg} onChange={v => up({ endWeightKg: v })} unit="kg" /></div>}
            </Field>
          </>}
        </Step>

        <Step n={n++} title="Wie viel Zeit hat der Kunde?">
          <Segmented value={g.mode} onChange={v => up({ mode: v })} options={[{ value: 'asap', label: 'So schnell wie sinnvoll' }, { value: 'monate', label: 'In X Monaten' }, { value: 'datum', label: 'Bis Datum' }]} />
          {g.mode === 'asap' && <p className="text-xs text-slate-500">{open
            ? `Ohne Zielwert plant die App die nächsten ${horizon} Wochen und rechnet nach jedem Check-in weiter.`
            : 'Die App nimmt den schnellsten sinnvollen Weg und hört beim Ziel auf. Dauert es lange, zeigt sie, was in 6 Monaten realistisch ist.'}</p>}
          {g.mode === 'monate' && <div className="max-w-48"><NumInput value={g.months} onChange={v => up({ months: v })} unit="Monate" /></div>}
          {g.mode === 'datum' && <div className="max-w-60"><Field label="Datum"><TextInput type="date" value={g.eventDate} onChange={v => up({ eventDate: v })} /></Field></div>}
          {g.mode !== 'asap' && <div className="max-w-80"><Field label="Anlass (optional)"><TextInput value={g.eventName} onChange={v => up({ eventName: v })} placeholder="z. B. Sommer, Hochzeit, Urlaub" /></Field></div>}
        </Step>

        <Button variant="ghost" small onClick={() => onChange(undefined)}>Ziel entfernen</Button>
      </>}
    </div>
  );
}
