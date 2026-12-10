import { saveClient } from '../../data/db';
import { fmtDate } from '../../data/compute';
import type { GoalPlan } from '../../lib/engine';
import { AmpelBadge, Card, Empty, Warnings, cx, n1 } from '../../ui/kit';
import { GoalEditor } from '../ClientForm';
import type { TabProps } from './shared';

const phaseColor: Record<string, string> = {
  harter_cut: 'bg-red-400', normaler_cut: 'bg-orange-400', leichter_cut: 'bg-amber-300', erhalt: 'bg-slate-300',
  diet_break: 'bg-slate-300', rekomp: 'bg-teal-300', lean_bulk: 'bg-emerald-400', bulk: 'bg-emerald-600',
};

const addWeeks = (w: number) => {
  const d = new Date(); d.setDate(d.getDate() + Math.round(w * 7));
  return d.toISOString().slice(0, 10);
};

export function Timeline({ plan }: { plan: GoalPlan }) {
  const total = plan.timeline.reduce((a, t) => a + t.weeks, 0) || 1;
  return (
    <div>
      <div className="flex h-8 overflow-hidden rounded-lg">
        {plan.timeline.map((t, i) => (
          <div key={i} className={cx(phaseColor[t.phase], 'flex items-center justify-center border-r border-white text-[10px] font-medium text-slate-900 last:border-0')}
            style={{ width: `${(t.weeks / total) * 100}%` }} title={`${t.label}: ${t.weeks} Wochen`}>
            {t.weeks / total > 0.08 ? `${t.weeks} W` : ''}
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-xs text-slate-500"><span>heute</span><span>{fmtDate(addWeeks(total))}</span></div>
      <div className="mt-3 overflow-x-auto">
        <table className="tabular w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Phase</th><th>Zeitraum</th><th>Wochen</th><th>Gewicht</th><th>KFA</th></tr></thead>
          <tbody>
            {plan.timeline.map((t, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="py-1.5"><span className={cx('mr-1.5 inline-block h-2.5 w-2.5 rounded-full', phaseColor[t.phase])} />{t.label}</td>
                <td className="whitespace-nowrap">{fmtDate(addWeeks(t.startWeek))} – {fmtDate(addWeeks(t.startWeek + t.weeks))}</td>
                <td>{t.weeks}</td>
                <td className="whitespace-nowrap">{n1(t.startWeight)} → <b>{n1(t.endWeight)}</b> kg</td>
                <td className="whitespace-nowrap">{n1(t.startBf)} → <b>{n1(t.endBf)}</b> %</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function GoalTab({ client, full }: TabProps) {
  const plan = full.goal;
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_2fr] [&>*]:min-w-0">
      <Card title="Ziel festlegen">
        <GoalEditor goal={client.goal} sex={client.profile.sex} onChange={g => saveClient({ ...client, goal: g })} />
      </Card>
      <div className="space-y-4">
        {!plan && <Empty>Ziel links eintragen, dann erscheint hier die Auswertung.</Empty>}
        {plan && <>
          <Card>
            <div className="flex flex-wrap items-center gap-3">
              <AmpelBadge ampel={plan.ampel} />
              {client.goal?.eventName && <span className="text-sm text-slate-500">Anlass: {client.goal.eventName} ({fmtDate(client.goal.eventDate ?? '')})</span>}
            </div>
            <p className="mt-3 text-lg font-semibold">{plan.headline}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">{plan.reasons.map((r, i) => <li key={i}>{r}</li>)}</ul>
          </Card>
          <Card title="Empfohlene Phasenabfolge"><Timeline plan={plan} /></Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Card title="Am Ende (Prognose)">
              <div className="tabular space-y-1 text-sm">
                <div>Gewicht: <b>{n1(plan.end.weightKg)} kg</b></div>
                <div>KFA: <b>{n1(plan.end.bfPct)} %</b>{plan.bfEstimated && ' (geschätzt)'}</div>
                <div>Muskelzuwachs: <b>{n1(plan.end.muscleKg)} kg</b></div>
                <div>Fettmasse: <b>{plan.end.fatChangeKg > 0 ? '+' : ''}{n1(plan.end.fatChangeKg)} kg</b></div>
              </div>
            </Card>
            <Card title="Alternativen">
              <ul className="list-disc space-y-1 pl-5 text-sm">{plan.alternatives.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </Card>
          </div>
          <Warnings items={plan.warnings.map(text => ({ level: 'warnung' as const, text }))} />
        </>}
      </div>
    </div>
  );
}
