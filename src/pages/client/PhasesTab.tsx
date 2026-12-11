import { deletePhase, savePhase, todayIso } from '../../data/db';
import { fmtDate } from '../../data/compute';
import { daysBetween, phaseConfig } from '../../lib/engine';
import { Button, Card, Empty, Row, kcal, n0, n1 } from '../../ui/kit';
import { phaseDays, type TabProps } from './shared';

export default function PhasesTab({ phases, full, cfg, client }: TabProps) {
  const { activePhase: a, cur, result } = full;
  const days = a ? phaseDays(a, result.tdeeDetail.strengthKcalPerSession, client.profile.strengthSessionsPerWeek ?? 0) : null;
  const end = async () => {
    if (!a || !window.confirm('Aktuelle Phase heute beenden?')) return;
    await savePhase({ ...a, endDate: todayIso(), endWeightKg: cur.weightKg, endBfPct: cur.bodyFatPct });
  };
  const history = [...phases].reverse();
  return (
    <div className="space-y-4">
      {a ? (
        <Card info="Die laufende Phase mit ihren aktuellen Zielen. Jede Anpassung (kcal oder Schritt-Ziel) steht mit Datum und Grund in der Liste." title={`Aktive Phase: ${phaseConfig(a.phase, cfg).label}`} action={<Button small variant="secondary" onClick={end}>Phase beenden</Button>}>
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <Row label="Seit" value={`${fmtDate(a.startDate)} (${n0(daysBetween(a.startDate, todayIso()) / 7)} Wochen)`} />
              <Row label="Kalorien" value={kcal(a.kcal)} unit="kcal" strong why={a.adjustments.length ? `Start ${kcal(a.kcal - a.adjustments.reduce((s, x) => s + x.kcalChange, 0))} kcal, angepasst um ${a.adjustments.reduce((s, x) => s + x.kcalChange, 0)} kcal.` : 'Wert beim Start der Phase.'} />
              <Row label="Protein" value={a.proteinG} unit="g" />
              <Row label="Fett" value={a.fatG} unit="g" />
              <Row label="Kohlenhydrate" value={a.carbsG} unit="g" />
              <Row label="Zielrate" value={`${a.targetRatePct > 0 ? '+' : ''}${a.targetRatePct.toLocaleString('de-DE')} %`} unit="KG/Woche" />
              {days && <>
                <Row label="Trainingstag" value={`${kcal(days.training.kcal)} kcal · ${n0(days.training.carbsG)} g KH`} />
                <Row label="Ruhetag" value={`${kcal(days.rest.kcal)} kcal · ${n0(days.rest.carbsG)} g KH`} />
              </>}
            </div>
            <div>
              <div className="mb-2 text-sm font-medium">Start → jetzt</div>
              <p className="tabular text-sm">Gewicht: {n1(a.startWeightKg)} → <b>{n1(cur.weightKg)} kg</b> ({cur.weightKg - (a.startWeightKg ?? cur.weightKg) > 0 ? '+' : ''}{n1(cur.weightKg - (a.startWeightKg ?? cur.weightKg))})</p>
              {a.startBfPct != null && <p className="tabular text-sm">KFA: {n1(a.startBfPct)} → <b>{n1(cur.bodyFatPct)} %</b></p>}
              <div className="mt-4 text-sm font-medium">Anpassungen</div>
              {a.adjustments.length === 0 ? <p className="text-sm text-slate-500">Keine.</p> : (
                <ul className="mt-1 space-y-2 text-sm">
                  {a.adjustments.map((x, i) => <li key={i} className="rounded-lg bg-slate-50 p-2"><b>{fmtDate(x.date)}: {x.kcalChange === 0 ? 'kcal unverändert' : `${x.kcalChange > 0 ? '+' : ''}${x.kcalChange} kcal`}</b><br /><span className="text-slate-600">{x.reason}</span></li>)}
                </ul>
              )}
              {a.phase.endsWith('_cut') && daysBetween(a.startDate, todayIso()) / 7 >= cfg.plan.dietBreak.afterWeeks &&
                <p className="mt-3 rounded-xl bg-sky-50 p-2 text-sm text-sky-900">ℹ️ Schon {cfg.plan.dietBreak.afterWeeks}+ Wochen im Defizit. Wenn Hunger, Energie oder Leistung leiden: Diet Break oder Refeeds.</p>}
            </div>
          </div>
        </Card>
      ) : <Empty>Keine aktive Phase. Oben den Plan starten oder in der Übersicht eine Phase-Karte öffnen und starten.</Empty>}

      {history.filter(p => p.endDate).length > 0 && (
        <Card info="Alle abgeschlossenen Phasen mit Zeitraum sowie Start- und Endwerten. Daraus entstehen auch Phasen-Teil und Kurven in den Berichten." title="Phasen-Historie">
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Phase</th><th>Zeitraum</th><th>Wochen</th><th>Gewicht</th><th>KFA</th><th>kcal</th><th></th></tr></thead>
              <tbody>
                {history.filter(p => p.endDate).map(p => (
                  <tr key={p.id} className="border-t border-slate-100">
                    <td className="py-1.5">{phaseConfig(p.phase, cfg).label}</td>
                    <td className="whitespace-nowrap">{fmtDate(p.startDate)} – {fmtDate(p.endDate!)}</td>
                    <td>{n0(daysBetween(p.startDate, p.endDate!) / 7)}</td>
                    <td className="whitespace-nowrap">{n1(p.startWeightKg)} → {n1(p.endWeightKg)}</td>
                    <td className="whitespace-nowrap">{p.startBfPct != null ? `${n1(p.startBfPct)} → ${n1(p.endBfPct)}` : '–'}</td>
                    <td>{kcal(p.kcal)}</td>
                    <td><button className="text-red-600" onClick={() => window.confirm('Eintrag löschen?') && deletePhase(p.id)}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
