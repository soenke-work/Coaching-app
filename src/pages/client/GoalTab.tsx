import { useState } from 'react';
import { CartesianGrid, ComposedChart, Legend, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { saveClient } from '../../data/db';
import { fmtDate } from '../../data/compute';
import { WEEKS_PER_MONTH, type GoalPlan } from '../../lib/engine';
import type { GoalSettings } from '../../data/types';
import { AmpelBadge, Button, Card, Empty, Warnings, cx, n1 } from '../../ui/kit';
import { axisProps, tooltipProps, useChartColors } from '../../ui/theme';
import { GoalEditor } from '../ClientForm';
import type { TabProps } from './shared';

const phaseColor: Record<string, string> = {
  harter_cut: 'bg-red-400', normaler_cut: 'bg-orange-400', leichter_cut: 'bg-amber-300', erhalt: 'bg-slate-400',
  diet_break: 'bg-slate-400', rekomp: 'bg-teal-300', lean_bulk: 'bg-emerald-400', bulk: 'bg-emerald-600',
};
const phaseHex: Record<string, string> = {
  harter_cut: '#f87171', normaler_cut: '#fb923c', leichter_cut: '#fcd34d', erhalt: '#94a3b8',
  diet_break: '#94a3b8', rekomp: '#5eead4', lean_bulk: '#34d399', bulk: '#059669',
};

const addWeeks = (w: number) => {
  const d = new Date(); d.setDate(d.getDate() + Math.round(w * 7));
  return d.toISOString().slice(0, 10);
};
const months = (w: number) => n1(w / WEEKS_PER_MONTH);

export function goalLabel(g?: GoalSettings) {
  if (!g) return '';
  const what = g.type === 'muskel' ? `+${n1(g.amountKg)} kg Muskeln` : g.type === 'gewicht_zu' ? `+${n1(g.amountKg)} kg` : g.type === 'kfa' ? `${n1(g.targetBfPct)} % KFA` : `−${n1(g.amountKg)} kg`;
  const when = g.mode === 'asap' ? 'so schnell wie möglich' : g.mode === 'datum' ? `bis ${fmtDate(g.eventDate ?? '')}${g.eventName ? ` (${g.eventName})` : ''}` : `in ${n1(g.months)} Monaten`;
  return `${what}, ${when}`;
}

export function Timeline({ plan, compact }: { plan: GoalPlan; compact?: boolean }) {
  const total = plan.totalWeeks || plan.timeline.reduce((a, t) => a + t.weeks, 0) || 1;
  return (
    <div>
      <div className={cx('flex overflow-hidden rounded-xl', compact ? 'h-8' : 'h-12')}>
        {plan.timeline.map((t, i) => (
          <div key={i} className={cx(phaseColor[t.phase], 'flex items-center justify-center border-r-2 border-card text-[11px] font-semibold text-[#0f172a] last:border-0')}
            style={{ width: `${(t.weeks / total) * 100}%` }} title={`${t.label}: ${t.weeks} Wochen`}>
            {t.weeks / total > 0.07 ? `${t.weeks} W` : ''}
          </div>
        ))}
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-slate-500"><span>heute</span><span>{fmtDate(addWeeks(total))}</span></div>
      {!compact && (
        <div className="mt-4 overflow-x-auto">
          <table className="tabular w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">Phase</th><th>Zeitraum</th><th>Wochen</th><th>Gewicht</th><th>KFA</th></tr></thead>
            <tbody>
              {plan.timeline.map((t, i) => (
                <tr key={i} className="border-t border-slate-100">
                  <td className="py-2.5"><span className={cx('mr-2 inline-block h-3 w-3 rounded-full align-middle', phaseColor[t.phase])} />{t.label}</td>
                  <td className="py-2.5">{fmtDate(addWeeks(t.startWeek))} – {fmtDate(addWeeks(t.startWeek + t.weeks))}</td>
                  <td className="py-2.5">{t.weeks}</td>
                  <td className="py-2.5">{n1(t.startWeight)} → <b>{n1(t.endWeight)}</b> kg</td>
                  <td className="py-2.5">{n1(t.startBf)} → <b>{n1(t.endBf)}</b> %</td>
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

/** Kompakte Ziel-Übersicht (auch auf dem Ergebnis-Tab) */
export function GoalHero({ plan, goal, action }: { plan: GoalPlan; goal?: GoalSettings; action?: React.ReactNode }) {
  const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${n1(Math.abs(v))}`;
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
        <Stat accent label="Dauer" value={months(plan.totalWeeks)} unit="Monate" sub={`${plan.totalWeeks} Wochen · bis ${fmtDate(addWeeks(plan.totalWeeks))}`} />
        <Stat label="Gewicht am Ende" value={n1(plan.end.weightKg)} unit="kg" sub={`${signed(plan.series.length ? plan.end.weightKg - plan.series[0].weightKg : 0)} kg`} />
        <Stat label="KFA am Ende" value={n1(plan.end.bfPct)} unit="%" sub={plan.bfEstimated ? 'Start-KFA geschätzt' : plan.series.length ? `Start ${n1(plan.series[0].bfPct)} %` : undefined} />
        <Stat label="Muskeln" value={signed(plan.end.muscleKg)} unit="kg" />
        <Stat label="Fettmasse" value={signed(plan.end.fatChangeKg)} unit="kg" />
      </div>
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
              fill={phaseHex[t.phase]} fillOpacity={0.13} stroke="none" ifOverflow="hidden" />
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

export default function GoalTab({ client, full }: TabProps) {
  const plan = full.goal;
  const [editing, setEditing] = useState(!client.goal);
  const editor = <GoalEditor goal={client.goal} sex={client.profile.sex} onChange={g => saveClient({ ...client, goal: g })} />;

  if (!plan) {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <Card title="Ziel festlegen">{editor}</Card>
        {client.goal && <Empty>Für diese Eingabe ist noch kein Plan möglich: Menge bzw. Zeitraum ergänzen.</Empty>}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <GoalHero plan={plan} goal={client.goal}
        action={<Button small variant={editing ? 'primary' : 'secondary'} onClick={() => setEditing(!editing)}>{editing ? 'Fertig' : '✏️ Ziel ändern'}</Button>} />
      {editing && <Card title="Ziel festlegen">{editor}</Card>}
      <Warnings items={plan.warnings.map(text => ({ level: 'warnung' as const, text }))} />

      <Card title="Prognose-Verlauf">
        <Projection plan={plan} />
        <p className="mt-2 text-xs text-slate-500">Hintergrundfarbe = Phase. Modellrechnung, keine Garantie: die echten Werte kommen über die Check-ins.</p>
      </Card>

      <Card title="Empfohlene Phasenabfolge"><Timeline plan={plan} /></Card>

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        <Card title="Warum dieser Weg">
          <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed text-slate-700">{plan.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
        </Card>
        <div className="space-y-5">
          {plan.strategies && plan.strategies.length > 1 && (
            <Card title="Verglichene Strategien">
              <div className="overflow-x-auto">
                <table className="tabular w-full text-sm">
                  <thead><tr className="text-left text-xs text-slate-500"><th className="py-1.5">Strategie</th><th>Dauer</th><th>Muskeln</th><th>Fett</th><th>KFA Ende</th></tr></thead>
                  <tbody>
                    {plan.strategies.map((s, i) => (
                      <tr key={i} className={cx('border-t border-slate-100', s.chosen && 'font-semibold text-brand-700')}>
                        <td className="py-2">{s.chosen ? '★ ' : ''}{s.name}</td>
                        <td className="py-2">{months(s.weeks)} M{!s.reached && ' ✗'}</td>
                        <td className="py-2">{n1(s.muscleKg)} kg</td>
                        <td className="py-2">{s.fatChangeKg > 0 ? '+' : ''}{n1(s.fatChangeKg)} kg</td>
                        <td className="py-2">{n1(s.endBfPct)} %</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {plan.strategies.some(s => !s.reached) && <p className="mt-2 text-xs text-slate-500">✗ = Ziel im Zeitraum nicht erreicht</p>}
            </Card>
          )}
          {plan.alternatives.length > 0 && (
            <Card title="Alternativen">
              <ul className="list-disc space-y-2 pl-5 text-sm leading-relaxed">{plan.alternatives.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
