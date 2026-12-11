import { useState } from 'react';
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { fmtDate } from '../../data/compute';
import { phaseConfig, weekWeight, ALL_PHASES, type PhaseId } from '../../lib/engine';
import { useSettings } from '../../ui/hooks';
import { Button, Card, Segmented, Toggle, kcal, n0, n1 } from '../../ui/kit';
import { Timeline } from './GoalTab';
import { stepGoalText } from '../../lib/steps';
import { phaseDays, type TabProps } from './shared';

function Line2({ label, value, why, coach }: { label: string; value: string; why?: string; coach: boolean }) {
  return (
    <div className="border-b border-slate-200 py-1.5">
      <div className="flex justify-between gap-4"><span>{label}</span><b className="tabular">{value}</b></div>
      {coach && why && <div className="mt-0.5 text-[11px] leading-snug text-slate-500">{why}</div>}
    </div>
  );
}

export default function PdfTab({ client, checkIns, full, cfg }: TabProps) {
  const settings = useSettings();
  const [coach, setCoach] = useState(false);
  const [phase, setPhase] = useState<PhaseId>(full.activePhase?.phase ?? 'erhalt');
  const [withGoal, setWithGoal] = useState(!!full.goal);
  const [withChart, setWithChart] = useState(checkIns.length >= 2);
  const r = full.result;
  const pr = r.phases[phase];
  const active = full.activePhase?.phase === phase ? full.activePhase : undefined;
  // Bei aktiver Phase gelten die gespeicherten (ggf. angepassten) Werte
  const kc = active ? active.kcal : pr.target.kcal.value;
  const P = active ? active.proteinG : pr.macros.protein.value;
  const F = active ? active.fatG : pr.macros.fat.value;
  const K = active ? active.carbsG : pr.macros.carbs.value;
  const days = active ? phaseDays(active, r.tdeeDetail.strengthKcalPerSession, client.profile.strengthSessionsPerWeek ?? 0) : {
    training: pr.macros.trainingDay, rest: pr.macros.restDay,
  };
  const chartData = checkIns.map(c => ({ label: fmtDate(c.date).slice(0, 6), w: weekWeight(c) }));

  return (
    <div className="space-y-4">
      <Card className="print:hidden">
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <Segmented value={coach} onChange={setCoach} options={[{ value: false, label: 'Klienten-Version' }, { value: true, label: 'Coach-Version (mit Herleitungen)' }]} />
            <div className="flex flex-wrap gap-1.5">
              {ALL_PHASES.map(id => (
                <button key={id} onClick={() => setPhase(id)} className={`rounded-lg px-2 py-1 text-xs ring-1 ${phase === id ? 'bg-brand-700 text-on-brand ring-brand-700' : 'ring-slate-300'}`}>
                  {phaseConfig(id, cfg).label}{full.activePhase?.phase === id ? ' (aktiv)' : ''}
                </button>
              ))}
            </div>
          </div>
          <div>
            <Toggle checked={withGoal} onChange={setWithGoal} label="Ziel & Zeitstrahl" />
            <Toggle checked={withChart} onChange={setWithChart} label="Verlaufsdiagramm" />
            <Button className="mt-2 w-full" onClick={() => window.print()}>PDF erstellen / drucken</Button>
            <p className="mt-1 text-xs text-slate-500">Im Druckdialog „Als PDF sichern“ wählen (iPhone: Teilen → Drucken, dann mit zwei Fingern aufziehen → Teilen → In Dateien sichern).</p>
          </div>
        </div>
      </Card>

      <div id="print-area" className="light-scope mx-auto max-w-[210mm] overflow-x-auto bg-card p-5 sm:p-8 text-[13px] text-slate-900 shadow-sm ring-1 ring-slate-200 print:max-w-none print:p-0 print:shadow-none print:ring-0">
        <div className="flex items-start justify-between border-b-2 border-brand-700 pb-3">
          <div>
            <div className="text-xl font-bold">Dein Plan: {client.name}</div>
            <div className="text-slate-500">Stand {fmtDate(new Date().toISOString().slice(0, 10))}</div>
          </div>
          <div className="text-right">
            {settings?.logoDataUrl && <img src={settings.logoDataUrl} className="ml-auto max-h-14 max-w-40 object-contain" alt="" />}
            {settings?.coachName && <div className="text-sm font-medium">{settings.coachName}</div>}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-6">
          <div>
            <div className="mb-1 text-sm font-semibold text-brand-700">Ausgangslage</div>
            <Line2 coach={coach} label="Alter / Größe" value={`${r.age} J / ${client.profile.heightCm} cm`} />
            <Line2 coach={coach} label="Gewicht" value={`${n1(full.cur.weightKg)} kg`} />
            {full.cur.bodyFatPct != null && <Line2 coach={coach} label="Körperfett" value={`${n1(full.cur.bodyFatPct)} %`} why={r.bfAccuracy && `Methode ${r.bfAccuracy.label}, ±${r.bfAccuracy.errorPct} %-Pkt.`} />}
            {coach && <Line2 coach={coach} label="Grundumsatz" value={`${kcal(r.bmr.main.value)} kcal`} why={r.bmr.main.why} />}
            {coach && <Line2 coach={coach} label="Gesamtumsatz" value={`${kcal(r.tdee.value)} kcal`} why={r.tdee.why} />}
          </div>
          <div>
            <div className="mb-1 text-sm font-semibold text-brand-700">Aktuelle Phase: {pr.target.label}</div>
            <Line2 coach={coach} label="Ziel pro Woche" value={pr.target.ratePctPerWeek === 0 ? 'Gewicht halten' : `${pr.target.rateKgPerWeek > 0 ? '+' : ''}${n1(pr.target.rateKgPerWeek)} kg`} />
            {active && <Line2 coach={coach} label="Start" value={fmtDate(active.startDate)} />}
            <Line2 coach={coach} label="Schritte pro Tag" value={stepGoalText(full.steps, cfg)} />
            <Line2 coach={coach} label="Cardio" value="" />
            <div className="text-[12px] text-slate-700">{pr.split.cardio}</div>
          </div>
        </div>

        <div className="mt-5 text-sm font-semibold text-brand-700">Ernährung</div>
        <table className="tabular mt-1 w-full text-left">
          <thead><tr className="border-b-2 border-slate-300 text-xs text-slate-500"><th className="py-1"></th><th>Kalorien</th><th>Protein</th><th>Fett</th><th>Kohlenhydrate</th></tr></thead>
          <tbody>
            <tr className="border-b border-slate-200 font-semibold"><td className="py-1.5">Ø pro Tag</td><td>{kcal(kc)} kcal</td><td>{n0(P)} g</td><td>{n0(F)} g</td><td>{n0(K)} g</td></tr>
            {days && <>
              <tr className="border-b border-slate-200"><td className="py-1.5">Trainingstag</td><td>{kcal(days.training.kcal)} kcal</td><td>{n0(P)} g</td><td>{n0(F)} g</td><td>{n0(days.training.carbsG)} g</td></tr>
              <tr className="border-b border-slate-200"><td className="py-1.5">Ruhetag</td><td>{kcal(days.rest.kcal)} kcal</td><td>{n0(P)} g</td><td>{n0(F)} g</td><td>{n0(days.rest.carbsG)} g</td></tr>
            </>}
          </tbody>
        </table>
        <div className="mt-2 grid grid-cols-3 gap-4">
          <Line2 coach={coach} label="Ballaststoffe" value={`mind. ${n0(pr.macros.fiber.value)} g`} why={pr.macros.fiber.why} />
          <Line2 coach={coach} label="Wasser" value={`${n1(pr.macros.waterRestDay.value)}–${n1(pr.macros.waterTrainingDay.value)} l`} why={pr.macros.waterRestDay.why} />
          {pr.macros.perMeal && <Line2 coach={coach} label={`Protein/Mahlzeit (${pr.macros.perMeal.meals}×)`} value={`ca. ${n0(P / pr.macros.perMeal.meals)} g`} why={pr.macros.perMeal.why} />}
        </div>
        {coach && <div className="mt-2 space-y-1 text-[11px] text-slate-500"><p><b>Kalorien:</b> {pr.target.kcal.why}</p><p><b>Protein:</b> {pr.macros.protein.why}</p><p><b>Fett:</b> {pr.macros.fat.why}</p><p><b>Trainingstag/Ruhetag:</b> {pr.macros.trainingSplitWhy}</p></div>}

        <div className="mt-5 text-sm font-semibold text-brand-700">Training</div>
        <Line2 coach={coach} label="Split" value={pr.split.name} why={pr.split.why} />
        <Line2 coach={coach} label="Frequenz pro Muskel" value={pr.split.frequencyPerMuscle} />
        <Line2 coach={coach} label="Volumen" value="" />
        <div className="text-[12px] text-slate-700">{pr.split.setsPerMuscleWeek}</div>

        {withGoal && full.goal && (
          <div className="mt-5 break-inside-avoid">
            <div className="text-sm font-semibold text-brand-700">Ziel & Zeitplan</div>
            <p className="mt-1 font-medium">{full.goal.headline}</p>
            {coach && <ul className="list-disc pl-5 text-[12px] text-slate-600">{full.goal.reasons.map((x, i) => <li key={i}>{x}</li>)}</ul>}
            <div className="mt-2"><Timeline plan={full.goal} nutrition={full.goalNutrition} /></div>
          </div>
        )}

        {withChart && chartData.length >= 2 && (
          <div className="mt-5 break-inside-avoid">
            <div className="text-sm font-semibold text-brand-700">Gewichtsverlauf (7-Tage-Schnitt)</div>
            <div className="h-[200px] w-full"><ResponsiveContainer><ComposedChart data={chartData} margin={{ left: -10, right: 10, top: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="label" fontSize={10} />
              <YAxis domain={['dataMin - 1', 'dataMax + 1']} fontSize={10} tickFormatter={v => n1(v)} />
              <Line dataKey="w" stroke="#0f766e" strokeWidth={2} dot isAnimationActive={false} connectNulls />
            </ComposedChart></ResponsiveContainer></div>
          </div>
        )}
        <div className="mt-6 border-t border-slate-200 pt-2 text-[10px] text-slate-400">Richtwerte, werden anhand der wöchentlichen Check-ins angepasst. {settings?.coachName ?? ''}</div>
      </div>
    </div>
  );
}
