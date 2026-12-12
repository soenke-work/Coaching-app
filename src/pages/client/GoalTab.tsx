import { useState, type ReactNode } from 'react';
import { CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { saveClient } from '../../data/db';
import { MAIN_LABEL, fmtDate, normalizeGoal } from '../../data/compute';
import { LOOKS } from '../../lib/engine';
import { WEEKS_PER_MONTH, segmentNutrition, type EngineConfig, type GoalPlan, type PlanSegment, type SegmentNutrition, type StrategyResult } from '../../lib/engine';
import type { FullResult } from '../../data/compute';
import type { ClientRecord } from '../../data/types';
import { PhaseDueBanner, startPlanSegment } from './planStart';
import type { GoalSettings } from '../../data/types';
import { AmpelBadge, Button, Card, Empty, Warnings, cx, kcal, n0, n1 } from '../../ui/kit';
import { axisProps, tooltipProps, useChartColors } from '../../ui/theme';
import { GoalEditor } from './GoalEditor';
import { BfMissingCard } from './BfMissing';
import type { TabProps } from './shared';
import { StartPlanCard } from './StartPlan';
import PhasesTab from './PhasesTab';

const roleColor: Record<string, string> = {
  aufbau: 'bg-emerald-400', mini_cut: 'bg-orange-400', cut: 'bg-red-400', rekomp: 'bg-teal-300', diet_break: 'bg-slate-400',
};
const roleHex: Record<string, string> = {
  aufbau: '#34d399', mini_cut: '#fb923c', cut: '#f87171', rekomp: '#5eead4', diet_break: '#94a3b8',
};
const segColor = (s: PlanSegment) => (s.role === 'aufbau' && s.phase === 'bulk' ? 'bg-emerald-600' : roleColor[s.role]);

export const addWeeks = (w: number) => {
  const d = new Date(); d.setDate(d.getDate() + Math.round(w * 7));
  return d.toISOString().slice(0, 10);
};
const months = (w: number) => n1(w / WEEKS_PER_MONTH);
const signed = (v: number) => `${v > 0.04 ? '+' : v < -0.04 ? '−' : ''}${n1(Math.abs(v))}`;

/** Kurzbeschreibung des Ziels */
export function goalLabel(goal?: GoalSettings) {
  if (!goal) return '';
  const g = normalizeGoal(goal, goal.startWeightKg);
  const parts: string[] = [g.main ? MAIN_LABEL[g.main] : 'Ziel'];
  const tw = g.targetWeightKg;
  const bf = g.targetBfPct;
  const look = !bf && g.look ? LOOKS.find(l => l.id === g.look)?.label : undefined;
  if (look) parts.push(look);
  if (g.main === 'abnehmen') { if (tw) parts.push(`auf ${n1(tw)} kg`); if (bf) parts.push(`${n1(bf)} % KFA`); }
  if (g.main === 'formen') { if (bf) parts.push(`${n1(bf)} % KFA`); if (tw) parts.push(`nicht unter ${n1(tw)} kg`); }
  if (g.main === 'aufbau') { if (g.muscleKg) parts.push(`+${n1(g.muscleKg)} kg Muskeln`); if (tw) parts.push(`auf ${n1(tw)} kg`); }
  if ((g.main === 'halten' || g.main === 'aussehen') && bf) parts.push(`${n1(bf)} % KFA`);
  const when = g.mode === 'asap' ? 'so schnell wie sinnvoll' : g.mode === 'datum' ? `bis ${fmtDate(g.eventDate ?? '')}${g.eventName ? ` (${g.eventName})` : ''}` : `in ${n1(g.months)} Monaten${g.eventName ? ` (${g.eventName})` : ''}`;
  return `${parts[0]}${parts.length > 1 ? `: ${parts.slice(1).join(', ')}` : ''} · ${when}`;
}

/** Phasen-Balken (auch für die PDF) */
export function Timeline({ plan, nutrition, compact }: { plan: GoalPlan; nutrition?: SegmentNutrition[]; compact?: boolean }) {
  const total = plan.totalWeeks || 1;
  return (
    <div>
      <div className={cx('flex overflow-hidden rounded-xl', compact ? 'h-8' : 'h-11')}>
        {plan.timeline.map((t, i) => (
          <div key={i} className={cx(segColor(t), 'flex items-center justify-center border-r-2 border-card text-[11px] font-semibold text-[#0f172a] last:border-0')}
            style={{ width: `${(t.weeks / total) * 100}%` }} title={`${t.label}: ${t.weeks} Wochen`}>
            {t.weeks / total > 0.07 ? `${t.weeks} W` : ''}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-slate-500"><span>heute</span><span>{fmtDate(addWeeks(total))}</span></div>
      {!compact && (
        <div className="mt-3 overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">Phase</th><th>Zeitraum</th><th>Wochen</th>{nutrition && <th>kcal</th>}<th>Gewicht</th><th>KFA</th></tr></thead>
            <tbody>
              {plan.timeline.map((t, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-2"><span className={cx('mr-2 inline-block h-3 w-3 rounded-full align-middle', segColor(t))} />{t.label}</td>
                  <td className="py-2">{fmtDate(addWeeks(t.startWeek))} – {fmtDate(addWeeks(t.startWeek + t.weeks))}</td>
                  <td className="py-2">{t.weeks}</td>
                  {nutrition && <td className="py-2 font-semibold">{kcal(nutrition[i]?.kcal)}</td>}
                  <td className="py-2">{n1(t.startWeight)} → <b>{n1(t.endWeight)}</b> kg</td>
                  <td className="py-2">{n1(t.startBf)} → <b>{n1(t.endBf)}</b> %</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, unit, sub, accent }: { label: string; value: string; unit?: string; sub?: string; accent?: boolean }) {
  return (
    <div className={cx('rounded-2xl p-3 ring-1', accent ? 'bg-brand-50 ring-brand-100' : 'bg-slate-50 ring-slate-200')}>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={cx('tabular mt-1 text-2xl font-bold', accent ? 'text-brand-700' : 'text-slate-900')}>{value}{unit && <span className="ml-1 text-sm font-medium text-slate-500">{unit}</span>}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

/** Ziel-Übersicht (auch im Tab Übersicht) */
export function GoalHero({ plan, goal, action, showCost = true }: { plan: GoalPlan; goal?: GoalSettings; action?: ReactNode; showCost?: boolean }) {
  const start = plan.series[0];
  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <AmpelBadge ampel={plan.ampel} />
          <span className="text-sm text-slate-500">{goalLabel(goal)}</span>
        </div>
        {action}
      </div>
      <p className="mt-3 text-xl font-bold leading-snug text-slate-900 sm:text-2xl">{plan.headline}</p>
      <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
        <Stat accent label={plan.horizon ? 'Zeitraum' : 'Dauer'} value={months(plan.totalWeeks)} unit="Monate" sub={`${plan.totalWeeks} Wochen · bis ${fmtDate(addWeeks(plan.totalWeeks))}`} />
        <Stat label="Gewicht am Ende" value={n1(plan.end.weightKg)} unit="kg" sub={start ? `${signed(plan.end.weightKg - start.weightKg)} kg` : undefined} />
        <Stat label="KFA am Ende" value={n1(plan.end.bfPct)} unit="%" sub={[plan.endTarget?.bfPct != null && `Ziel ${n1(plan.endTarget.bfPct)} % (Abschluss-Cut)`, plan.endTarget?.weightKg != null && `Ziel ${n1(plan.endTarget.weightKg)} kg (Abschluss-Cut)`, plan.bfEstimated ? 'Start-KFA geschätzt' : `höchstens ${n1(plan.end.maxBfPct)} % unterwegs`].filter(Boolean).join(' · ')} />
        <Stat label="Muskeln" value={signed(plan.end.muscleKg)} unit="kg" />
        <Stat label="Fettmasse" value={signed(plan.end.fatChangeKg)} unit="kg" sub={plan.end.fatGainedKg > 0.4 ? `zwischendurch +${n1(plan.end.fatGainedKg)} kg aufgebaut, in Cuts wieder runter` : undefined} />
      </div>
      {plan.endHint && <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">📍 {plan.endHint}</p>}
      {showCost && plan.wishCost && <p className="mt-3 rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900 ring-1 ring-sky-200">💡 {plan.wishCost}</p>}
    </Card>
  );
}

function Projection({ plan }: { plan: GoalPlan }) {
  const cc = useChartColors();
  const data = plan.series.map(p => ({ m: Math.round((p.week / WEEKS_PER_MONTH) * 10) / 10, w: p.weightKg, bf: p.bfPct }));
  if (data.length < 2) return null;
  return (
    <div className="h-72 sm:h-80">
      <ResponsiveContainer>
        <ComposedChart data={data} margin={{ left: -10, right: -5, top: 5 }}>
          {plan.timeline.map((t, i) => (
            <ReferenceArea key={i} yAxisId="w" x1={t.startWeek / WEEKS_PER_MONTH} x2={(t.startWeek + t.weeks) / WEEKS_PER_MONTH}
              fill={roleHex[t.role]} fillOpacity={0.13} stroke="none" ifOverflow="hidden" />
          ))}
          <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
          <XAxis dataKey="m" type="number" domain={[0, 'dataMax']} {...axisProps(cc)} tickFormatter={v => `${n1(v).replace(',0', '')} M`} />
          <YAxis yAxisId="w" domain={['dataMin - 1', 'dataMax + 1']} {...axisProps(cc)} tickFormatter={v => n1(v).replace(',0', '')} />
          <YAxis yAxisId="bf" orientation="right" domain={['dataMin - 1', 'dataMax + 1']} {...axisProps(cc)} tickFormatter={v => `${Math.round(v)} %`} />
          <Tooltip {...tooltipProps(cc)} labelFormatter={v => `Monat ${n1(Number(v))}`}
            formatter={(v, name) => [name === 'KFA' ? `${n1(Number(v))} %` : `${n1(Number(v))} kg`, name]} />
          <Legend wrapperStyle={{ fontSize: 12 }} />
          <Line yAxisId="w" dataKey="w" name="Gewicht" stroke={cc.main} strokeWidth={2.5} dot={false} isAnimationActive={false} />
          <Line yAxisId="bf" dataKey="bf" name="KFA" stroke={cc.accent} strokeWidth={2} dot={false} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Fahrplan: jede Phase mit Zeitraum, kcal, Makros und wann sie endet */
function Roadmap({ plan, nutrition }: { plan: GoalPlan; nutrition: SegmentNutrition[] }) {
  return (
    <ol className="space-y-2.5">
      {plan.timeline.map((t, i) => {
        const n = nutrition[i];
        return (
          <li key={i} className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-2 font-semibold"><span className={cx('inline-block h-3 w-3 shrink-0 rounded-full', segColor(t))} />{i === 0 ? 'Jetzt: ' : ''}{t.label}</div>
                <div className="mt-0.5 text-xs text-slate-500">Woche {t.startWeek + 1}–{t.startWeek + t.weeks} · {fmtDate(addWeeks(t.startWeek))} – {fmtDate(addWeeks(t.startWeek + t.weeks))} · {t.weeks} Wo.</div>
              </div>
              {n && <div className="tabular text-right"><span className="text-xl font-bold text-slate-900">{kcal(n.kcal)}</span> <span className="text-xs text-slate-500">kcal</span></div>}
            </div>
            <div className="tabular mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
              {n && <span>P <b className="text-slate-800">{n0(n.macros.protein.value)} g</b> · F <b className="text-slate-800">{n0(n.macros.fat.value)} g</b> · KH <b className="text-slate-800">{n0(n.macros.carbs.value)} g</b></span>}
              <span>{n1(t.startWeight)} → {n1(t.endWeight)} kg ({signed(t.ratePct)} %/Wo.)</span>
              <span>KFA {n1(t.startBf)} → {n1(t.endBf)} %</span>
            </div>
            {t.until && <div className="mt-1 text-xs font-medium text-brand-700">↳ {t.until}</div>}
          </li>
        );
      })}
    </ol>
  );
}

/** Vergleich eines Wegs mit dem Hauptweg in Worten */
function diffText(s: StrategyResult, top: StrategyResult) {
  const bits: string[] = [];
  const dw = s.weeks - top.weeks;
  if (Math.abs(dw) >= 2) bits.push(`${dw > 0 ? '+' : '−'}${n0(Math.abs(dw))} Wochen`);
  const dm = s.muscleKg - top.muscleKg;
  if (Math.abs(dm) >= 0.2) bits.push(`${dm > 0 ? '+' : '−'}${n1(Math.abs(dm))} kg Muskeln`);
  const df = s.fatGainedKg - top.fatGainedKg;
  if (Math.abs(df) >= 0.5) bits.push(`${df > 0 ? '+' : '−'}${n1(Math.abs(df))} kg Fett zwischendurch`);
  const db = s.maxBfPct - top.maxBfPct;
  if (Math.abs(db) >= 0.5) bits.push(`KFA max ${db > 0 ? '+' : '−'}${n1(Math.abs(db))} %-Pkt.`);
  return bits.length ? bits.join(' · ') : 'praktisch gleich';
}

function OptionCard({ s, top, rank, client, full, cfg, running }: {
  s: StrategyResult; top?: StrategyResult; rank: number; client: ClientRecord; full: FullResult; cfg: EngineConfig; running: boolean;
}) {
  const [open, setOpen] = useState(false);
  const base = full.goalBase;
  const nuts = base ? s.timeline.map(seg => segmentNutrition(seg, base, cfg)) : [];
  const first = s.timeline[0], nut0 = nuts[0];
  const isTop = !top;
  return (
    <div className={cx('rounded-xl p-3 ring-1', isTop ? 'bg-brand-50 ring-2 ring-brand-600' : 'bg-card ring-slate-200')}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-xs font-medium text-slate-500">{isTop ? (s.recommended ? '★ Empfehlung' : 'Dein gewählter Weg') : `${rank}. ${s.recommended ? '★ Empfehlung' : 'Option'}`}</div>
          <div className="font-semibold">{s.name}</div>
          <div className="tabular text-xs text-slate-600">
            {months(s.weeks)} Monate · Muskeln {signed(s.muscleKg)} kg · KFA max {n1(s.maxBfPct)} % · Ende {n1(s.endBfPct)} %{s.fatGainedKg >= 0.5 ? ` · zwischendurch +${n1(s.fatGainedKg)} kg Fett` : ''}
          </div>
          {top && <div className="text-xs text-slate-500">ggü. oben: {diffText(s, top)}</div>}
          {!s.reached && <div className="text-xs font-medium text-red-700">Ziel wird damit nicht erreicht</div>}
        </div>
        {running && <span className="shrink-0 rounded-full bg-brand-600 px-2 py-0.5 text-xs font-medium text-on-brand">läuft</span>}
      </div>
      {first && nut0 && (
        <div className="mt-2 text-sm">Start: <b>{first.label}</b> · {kcal(nut0.kcal)} kcal · P {n0(nut0.macros.protein.value)} / F {n0(nut0.macros.fat.value)} / KH {n0(nut0.macros.carbs.value)} g</div>
      )}
      {open && (
        <ol className="mt-2 space-y-0.5 text-xs text-slate-600">
          {s.timeline.map((seg, i) => (
            <li key={i}><span className={cx('mr-1.5 inline-block size-2 rounded-full', segColor(seg))} />{seg.label} · {seg.weeks} W · {nuts[i] ? `${kcal(nuts[i].kcal)} kcal · ` : ''}{n1(seg.startWeight)} → {n1(seg.endWeight)} kg · KFA {n1(seg.endBf)} %</li>
          ))}
        </ol>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {!running && first && nut0 && (
          <Button small variant={isTop ? 'primary' : 'secondary'} onClick={() => startPlanSegment({ client, full, seg: first, nut: nut0, strategy: s.name, cfg })}>
            {isTop ? (full.activePhase ? 'Diesen Plan starten (ersetzt laufende Phase)' : 'Diesen Plan starten') : 'Diesen Weg starten'}
          </Button>
        )}
        <Button small variant="ghost" onClick={() => setOpen(!open)}>{open ? 'Phasen ausblenden' : `Alle ${s.timeline.length} Phasen`}</Button>
      </div>
    </div>
  );
}

/** Empfohlener Plan + gerankte Alternativen, jeweils direkt startbar */
function PlanChooser({ plan, client, full, cfg }: { plan: GoalPlan; client: ClientRecord; full: FullResult; cfg: EngineConfig }) {
  const top = plan.strategies.find(s => s.chosen) ?? plan.strategies[0];
  const rest = plan.strategies.filter(s => s !== top);
  const ranked = [...rest.filter(s => s.reached), ...rest.filter(s => !s.reached)];
  // echte Alternativen: je Art der beste Weg (andere Überschuss-Stufen derselben Art sind nur Optionen)
  const seen = new Set([top.family]);
  const alts: StrategyResult[] = [];
  for (const r of ranked) if (alts.length < 2 && !seen.has(r.family)) { seen.add(r.family); alts.push(r); }
  // die 2 besten Alternativen: notfalls mit Varianten derselben Art auffüllen
  for (const r of ranked) if (alts.length < 2 && !alts.includes(r)) alts.push(r);
  const runningPlan = !!full.activePhase?.planRole && !full.phaseDue;
  const g = client.goal ? normalizeGoal(client.goal, client.goal.startWeightKg ?? full.cur.weightKg) : undefined;
  const opt = (s: StrategyResult, i: number) => (
    <OptionCard key={s.name} s={s} top={top} rank={i + 2} client={client} full={full} cfg={cfg} running={false} />
  );
  return (
    <Card info="Startet die erste Phase des Plans mit ihren kcal und Makros. Ab dann zählen Check-ins, Wochenziele und Anpassungs-Vorschläge. Danach den Start-Fahrplan an den Klienten schicken." title="Plan starten" action={plan.overridden && <Button small variant="ghost" onClick={() => client.goal && saveClient({ ...client, goal: { ...normalizeGoal(client.goal, client.goal.startWeightKg ?? full.cur.weightKg), strategy: undefined } })}>Zur Empfehlung</Button>}>
      <OptionCard s={top} rank={1} client={client} full={full} cfg={cfg} running={runningPlan} />
      {runningPlan && g?.startedAt && <p className="mt-2 text-xs text-slate-500">Plan läuft seit {fmtDate(g.startedAt)}. Die Check-ins steuern kcal nach; ist der nächste Schritt fällig, erscheint hier und in der Übersicht ein Hinweis.</p>}
      {alts.length > 0 && (
        <>
          <h3 className="mt-4 mb-2 text-sm font-semibold">Beste Alternativen <span className="font-normal text-slate-500">(andere Herangehensweise)</span></h3>
          <div className="space-y-2">{alts.map(opt)}</div>
        </>
      )}
      <p className="mt-3 text-xs text-slate-500">Gerankt nach Tempo, dann Ziel, dann Muskeln und Fett. Ein Weg startet mit seiner ersten Phase; die weiteren Phasen schlägt die App vor, wenn sie fällig sind.</p>
    </Card>
  );
}

export default function GoalTab(props: TabProps) {
  const { client, full, cfg } = props;
  const plan = full.goal;
  const [editing, setEditing] = useState(!client.goal);
  const editor = <GoalEditor goal={client.goal ? normalizeGoal(client.goal, client.goal.startWeightKg ?? full.cur.weightKg) : undefined} sex={client.profile.sex} onChange={g => saveClient({ ...client, goal: g })} />;

  if (!plan) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Card info="Was der Klient erreichen will und bis wann. Daraus plant die App den Weg: welche Phasen in welcher Reihenfolge und in welchem Tempo." title="Ziel festlegen">{editor}</Card>
        {full.bfMissing && <BfMissingCard client={client} />}
        {client.goal && !full.bfMissing && <Empty>{full.goalExpired ? 'Der Zeitraum des Ziels ist abgelaufen: Ziel neu festlegen.' : 'Für diese Eingabe ist noch kein Plan möglich: Ziel oder Zeitraum ergänzen.'}</Empty>}
        {full.activePhase && <StartPlanCard {...props} />}
        <PhasesTab {...props} />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <GoalHero plan={plan} goal={client.goal}
        action={<Button small variant={editing ? 'primary' : 'secondary'} onClick={() => setEditing(!editing)}>{editing ? 'Fertig' : '✏️ Ziel ändern'}</Button>} />
      {editing && <Card info="Was der Klient erreichen will und bis wann. Daraus plant die App den Weg: welche Phasen in welcher Reihenfolge und in welchem Tempo." title="Ziel festlegen">{editor}</Card>}
      <PhaseDueBanner client={client} full={full} cfg={cfg} />
      <Warnings items={plan.warnings.map(text => ({ level: 'warnung' as const, text }))} />
      {plan.reality && (
        <Card title="🧭 Realitäts-Check" info="Ist das Ziel in der Zeit nicht machbar oder dauert es lange, steht hier, was realistisch ist, plus ein Vorschlag, wie du es dem Kunden sagst. Nur für dich.">
          <p className="text-sm text-slate-700">{plan.reality.text}</p>
          <p className="mt-2 rounded-xl bg-slate-50 px-3 py-2 text-sm italic text-slate-600">So kannst du es sagen: {plan.reality.talk}</p>
        </Card>
      )}
      <PlanChooser plan={plan} client={client} full={full} cfg={cfg} />
      <StartPlanCard {...props} />

      <Card info="Die geplanten Phasen nacheinander mit Dauer, Tempo und kcal. Der Plan wird mit jedem Check-in aus dem echten Stand neu gerechnet, die Abfolge kann sich also ändern." title="Ablauf der Phasen">
        <Timeline plan={plan} compact />
        <div className="mt-4"><Roadmap plan={plan} nutrition={full.goalNutrition} /></div>
        <p className="mt-3 text-xs text-slate-500">kcal und Makros sind Startwerte je Phase; die laufende Phase wird über die Check-ins nachgesteuert.</p>
      </Card>

      <Card info="Erwarteter Verlauf von Gewicht und Körperfett laut Modell. Eine Schätzung, keine Garantie [Modell]: Wasser, Zyklus und Umsetzung sorgen für Abweichungen." title="Prognose-Verlauf">
        <Projection plan={plan} />
        <p className="mt-2 text-xs text-slate-500">Hintergrundfarbe = Phase. Modellrechnung, keine Garantie: die echten Werte kommen über die Check-ins.</p>
      </Card>

      {(plan.outlook || client.goal?.nextNote) && (
        <Card title="🔭 Ausblick: nächste Etappe" info="Was nach diesem Ziel kommt. Nur für dich, z. B. fürs Verlängerungsgespräch; nicht im Plan des Kunden.">
          {plan.outlook && <p className="text-sm text-slate-700">{plan.outlook}</p>}
          {client.goal?.nextNote && <p className={cx('text-sm text-slate-700', plan.outlook && 'mt-2')}>Kunde sagt dazu: „{client.goal.nextNote}“</p>}
          {!plan.outlook && plan.horizon === false && <p className="mt-2 text-xs text-slate-500">Ist das Ziel erreicht, meldet die App „Ziel erreicht“. Dann einfach das nächste Ziel festlegen.</p>}
        </Card>
      )}
      <div className="[&>*]:min-w-0">
        <Card info="Erst der Entscheidungsweg (welche Regel gegriffen hat), dann die Begründung von Reihenfolge und Tempo. Nur für dich." title="Warum dieser Plan?">
          <ol className="mb-4 list-decimal space-y-1 rounded-xl bg-slate-50 py-3 pr-3 pl-8 text-sm text-slate-700">{plan.decision.map((d, i) => <li key={i}>{d}</li>)}</ol>
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">{plan.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          {plan.alternatives.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-500">{plan.alternatives.map((a, i) => <li key={i}>{a}</li>)}</ul>}
        </Card>
      </div>
      <PhasesTab {...props} />
    </div>
  );
}
