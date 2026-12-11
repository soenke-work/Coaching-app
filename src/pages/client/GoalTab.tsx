import { useState, type ReactNode } from 'react';
import { CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { saveClient } from '../../data/db';
import { fmtDate, normalizeGoal } from '../../data/compute';
import { WEEKS_PER_MONTH, type GoalPlan, type PlanSegment, type SegmentNutrition } from '../../lib/engine';
import type { GoalSettings } from '../../data/types';
import { AmpelBadge, Button, Card, Empty, Warnings, cx, kcal, n0, n1 } from '../../ui/kit';
import { axisProps, tooltipProps, useChartColors } from '../../ui/theme';
import { GoalEditor } from './GoalEditor';
import type { TabProps } from './shared';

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
  const g = normalizeGoal(goal);
  const d = new Set(g.directions ?? []);
  const parts: string[] = [];
  if (d.has('abnehmen')) parts.push(g.lossMode === 'kg' ? `−${n1(g.lossKg)} kg` : g.lossMode === 'kfa' ? `auf ${n1(g.targetBfPct)} % KFA` : 'Abnehmen (offen)');
  if (d.has('muskel')) parts.push(g.muscleMode === 'kg' ? `+${n1(g.muscleKg)} kg Muskeln` : 'Muskeln so viel wie möglich');
  if (d.has('zunehmen')) parts.push(g.gainMode === 'kg' ? `+${n1(g.gainKg)} kg` : 'Zunehmen (offen)');
  const when = g.mode === 'asap' ? 'so schnell wie möglich' : g.mode === 'datum' ? `bis ${fmtDate(g.eventDate ?? '')}${g.eventName ? ` (${g.eventName})` : ''}` : `in ${n1(g.months)} Monaten`;
  return `${parts.join(' + ')} · ${when}`;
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

/** Ziel-Übersicht (auch auf dem Ergebnis-Tab) */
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
        <Stat label="KFA am Ende" value={n1(plan.end.bfPct)} unit="%" sub={plan.bfEstimated ? 'Start-KFA geschätzt' : `höchstens ${n1(plan.end.maxBfPct)} % unterwegs`} />
        <Stat label="Muskeln" value={signed(plan.end.muscleKg)} unit="kg" />
        <Stat label="Fettmasse" value={signed(plan.end.fatChangeKg)} unit="kg" sub={plan.end.fatGainedKg > 0.4 ? `zwischendurch +${n1(plan.end.fatGainedKg)} kg aufgebaut, in Cuts wieder runter` : undefined} />
      </div>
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

export default function GoalTab({ client, full }: TabProps) {
  const plan = full.goal;
  const [editing, setEditing] = useState(!client.goal);
  const [allStrats, setAllStrats] = useState(false);
  const editor = <GoalEditor goal={client.goal ? normalizeGoal(client.goal) : undefined} sex={client.profile.sex} onChange={g => saveClient({ ...client, goal: g })} />;
  const choose = (name?: string) => client.goal && saveClient({ ...client, goal: { ...normalizeGoal(client.goal), strategy: name } });

  if (!plan) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Card title="Ziel festlegen">{editor}</Card>
        {client.goal && <Empty>Für diese Eingabe ist noch kein Plan möglich: Ziel oder Zeitraum ergänzen.</Empty>}
      </div>
    );
  }
  const strats = allStrats ? plan.strategies : plan.strategies.filter((s, i) => i < 5 || s.chosen);

  return (
    <div className="space-y-5">
      <GoalHero plan={plan} goal={client.goal}
        action={<Button small variant={editing ? 'primary' : 'secondary'} onClick={() => setEditing(!editing)}>{editing ? 'Fertig' : '✏️ Ziel ändern'}</Button>} />
      {editing && <Card title="Ziel festlegen">{editor}</Card>}
      <Warnings items={plan.warnings.map(text => ({ level: 'warnung' as const, text }))} />

      <Card title="Fahrplan">
        <Timeline plan={plan} compact />
        <div className="mt-4"><Roadmap plan={plan} nutrition={full.goalNutrition} /></div>
        <p className="mt-3 text-xs text-slate-500">kcal und Makros sind Startwerte je Phase. Die Phase „Jetzt“ startest du im Ergebnis-Tab, dort wird sie dann über die Check-ins nachgesteuert.</p>
      </Card>

      <Card title="Prognose-Verlauf">
        <Projection plan={plan} />
        <p className="mt-2 text-xs text-slate-500">Hintergrundfarbe = Phase. Modellrechnung, keine Garantie: die echten Werte kommen über die Check-ins.</p>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title="Warum dieser Weg">
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">{plan.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          {plan.alternatives.length > 0 && <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-500">{plan.alternatives.map((a, i) => <li key={i}>{a}</li>)}</ul>}
        </Card>
        <Card title="Verglichene Wege" action={plan.overridden && <Button small variant="ghost" onClick={() => choose(undefined)}>Zur Empfehlung</Button>}>
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">Weg</th><th>Dauer</th><th>Muskeln</th><th>KFA max</th><th>Fett auf/ab</th><th /></tr></thead>
              <tbody>
                {strats.map(s => (
                  <tr key={s.name} className={cx('border-t border-slate-100', s.chosen && 'font-semibold text-brand-700')}>
                    <td className="py-2">{s.recommended ? '★ ' : ''}{s.name}</td>
                    <td className="py-2">{months(s.weeks)} M{!s.reached && ' ✗'}</td>
                    <td className="py-2">{signed(s.muscleKg)} kg</td>
                    <td className="py-2">{n1(s.maxBfPct)} %</td>
                    <td className="py-2">+{n1(s.fatGainedKg)} / {signed(s.fatChangeKg)}</td>
                    <td className="py-2">{s.chosen ? <span className="text-xs">gewählt</span> : <Button small variant="ghost" onClick={() => choose(s.name)}>Wählen</Button>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-slate-500">★ = Empfehlung. „Fett auf/ab“: zwischendurch aufgebaut / Änderung am Ende.{plan.strategies.some(s => !s.reached) && ' ✗ = Ziel nicht erreicht.'}</p>
          {plan.strategies.length > strats.length && <Button small variant="ghost" onClick={() => setAllStrats(true)}>Alle {plan.strategies.length} Wege zeigen</Button>}
        </Card>
      </div>
    </div>
  );
}
