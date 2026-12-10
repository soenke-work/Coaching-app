import { useMemo, useState } from 'react';
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Bar } from 'recharts';
import { deleteCheckIn, newId, saveCheckIn, savePhase, todayIso } from '../../data/db';
import { fmtDate } from '../../data/compute';
import type { CheckInRecord } from '../../data/types';
import { daysBetween, weekWeight } from '../../lib/engine';
import { Button, Card, Empty, Field, NumInput, Segmented, Select, TextArea, TextInput, Why, cx, kcal, n0, n1 } from '../../ui/kit';
import { bfMethodOptions } from '../ClientForm';
import type { TabProps } from './shared';
import { axisProps, tooltipProps, useChartColors } from '../../ui/theme';

const PERF = { besser: '↑', gleich: '→', schlechter: '↓' } as const;
const DAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

function CheckInForm({ initial, onDone, cycle }: { initial: CheckInRecord; onDone: () => void; cycle?: boolean }) {
  const [c, setC] = useState<CheckInRecord>(initial);
  const [daily, setDaily] = useState(!!initial.dailyWeightsKg?.length);
  const set = <K extends keyof CheckInRecord>(k: K, v: CheckInRecord[K]) => setC(p => ({ ...p, [k]: v }));
  const dw = c.dailyWeightsKg ?? [];
  const avg = weekWeight({ ...c, weightKg: daily ? undefined : c.weightKg });
  const save = async () => {
    if (!c.date) return alert('Datum fehlt.');
    const rec = { ...c, dailyWeightsKg: daily ? dw.filter(x => x > 0) : undefined, weightKg: daily ? undefined : c.weightKg };
    await saveCheckIn(rec);
    onDone();
  };
  return (
    <Card title={initial.updatedAt ? 'Check-in bearbeiten' : 'Neuer Check-in'}>
      <div className="space-y-4">
        <Field label="Datum"><TextInput type="date" value={c.date} onChange={v => set('date', v)} /></Field>
        <div className="rounded-xl bg-slate-50 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="font-medium">Gewicht</span>
            <Segmented value={daily} onChange={setDaily} options={[{ value: false, label: 'Ein Wert' }, { value: true, label: '7 Tageswerte' }]} />
          </div>
          {daily ? (
            <>
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-7">
                {DAYS.map((d, i) => (
                  <Field key={d} label={d}><NumInput value={dw[i]} onChange={v => { const a = [...dw]; a[i] = v ?? 0; set('dailyWeightsKg', a); }} /></Field>
                ))}
              </div>
              <p className="mt-2 text-sm">7-Tage-Schnitt: <b>{avg != null ? n1(avg) : '–'} kg</b></p>
            </>
          ) : <NumInput value={c.weightKg} onChange={v => set('weightKg', v)} unit="kg" />}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ø Kalorien letzte Woche" hint="Wichtig für den adaptiven Verbrauch"><NumInput step="int" value={c.avgKcal} onChange={v => set('avgKcal', v)} unit="kcal" /></Field>
          <Field label="Ø Schritte"><NumInput step="int" value={c.avgSteps} onChange={v => set('avgSteps', v)} /></Field>
          <Field label="KFA (optional)"><NumInput value={c.bodyFatPct} onChange={v => set('bodyFatPct', v)} unit="%" /></Field>
          {c.bodyFatPct != null && <Field label="Messmethode"><Select value={c.bodyFatMethod} onChange={v => set('bodyFatMethod', v)} options={bfMethodOptions} /></Field>}
        </div>
        <details className="rounded-xl bg-slate-50 p-3">
          <summary className="cursor-pointer font-medium">Umfänge</summary>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="Taille/Bauch"><NumInput value={c.waistCm} onChange={v => set('waistCm', v)} unit="cm" /></Field>
            <Field label="Hüfte"><NumInput value={c.hipCm} onChange={v => set('hipCm', v)} unit="cm" /></Field>
            <Field label="Hals"><NumInput value={c.neckCm} onChange={v => set('neckCm', v)} unit="cm" /></Field>
            <Field label="Brust"><NumInput value={c.chestCm} onChange={v => set('chestCm', v)} unit="cm" /></Field>
            <Field label="Arm"><NumInput value={c.armCm} onChange={v => set('armCm', v)} unit="cm" /></Field>
            <Field label="Oberschenkel"><NumInput value={c.thighCm} onChange={v => set('thighCm', v)} unit="cm" /></Field>
          </div>
        </details>
        <Field label="Trainingsleistung"><Segmented value={c.performance} onChange={v => set('performance', v)} options={[{ value: 'besser', label: '↑ besser' }, { value: 'gleich', label: '→ gleich' }, { value: 'schlechter', label: '↓ schlechter' }]} /></Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Schlaf Ø"><NumInput value={c.sleepHours} onChange={v => set('sleepHours', v)} unit="Std." /></Field>
          <Field label="Hunger (1–5)"><Segmented value={c.hunger} onChange={v => set('hunger', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
          <Field label="Energie (1–5)"><Segmented value={c.energy} onChange={v => set('energy', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
        </div>
        {cycle && <Field label="Zyklusphase"><Select value={c.cyclePhase} onChange={v => set('cyclePhase', v)} options={[
          { value: 'menstruation', label: 'Menstruation' }, { value: 'follikel', label: 'Follikelphase' }, { value: 'eisprung', label: 'Eisprung' }, { value: 'luteal', label: 'Lutealphase (2. Hälfte)' },
        ]} /></Field>}
        <Field label="Notiz"><TextArea value={c.note} onChange={v => set('note', v)} /></Field>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onDone}>Abbrechen</Button>
          <Button onClick={save}>Speichern</Button>
        </div>
      </div>
    </Card>
  );
}

export default function CheckInTab({ client, checkIns, full, cfg }: TabProps) {
  const [editing, setEditing] = useState<CheckInRecord | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const cc = useChartColors();
  const { activePhase, suggestion } = full;

  const data = useMemo(() => {
    const start = activePhase?.startDate;
    return checkIns.map(c => {
      const w = weekWeight(c);
      let soll: number | undefined;
      if (activePhase && start && c.date >= start && activePhase.startWeightKg) {
        const weeks = daysBetween(start, c.date) / 7;
        soll = activePhase.startWeightKg * (1 + activePhase.targetRatePct / 100) ** weeks;
      }
      return {
        date: c.date, label: fmtDate(c.date).slice(0, 6), weight: w, soll,
        range: c.dailyWeightsKg?.length ? [Math.min(...c.dailyWeightsKg), Math.max(...c.dailyWeightsKg)] as [number, number] : undefined,
        bf: c.bodyFatPct, kcal: c.avgKcal, steps: c.avgSteps,
        waist: c.waistCm, hip: c.hipCm, chest: c.chestCm, arm: c.armCm, thigh: c.thighCm,
      };
    });
  }, [checkIns, activePhase]);
  const startNew = () => setEditing({ id: newId(), clientId: client.id, date: todayIso(), updatedAt: 0 });

  const apply = async () => {
    if (!activePhase || !suggestion) return;
    const fatG = activePhase.fatG + suggestion.fatChangeG;
    const carbsG = Math.max(0, activePhase.carbsG + suggestion.carbsChangeG);
    await savePhase({
      ...activePhase, kcal: activePhase.kcal + suggestion.kcalChange, fatG, carbsG,
      adjustments: [...activePhase.adjustments, { date: todayIso(), kcalChange: suggestion.kcalChange, carbsChangeG: suggestion.carbsChangeG, fatChangeG: suggestion.fatChangeG, reason: suggestion.reason }],
    });
  };

  if (editing) return <CheckInForm initial={editing} onDone={() => setEditing(null)} cycle={client.profile.cycleTracking} />;

  const hasAny = (k: keyof (typeof data)[number]) => data.some(d => d[k] != null);
  const last = checkIns[checkIns.length - 1];
  const prev = checkIns[checkIns.length - 2];
  const waterHint = last && prev && last.cyclePhase === 'luteal' && (weekWeight(last) ?? 0) > (weekWeight(prev) ?? 0);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Check-ins</h2>
        <Button onClick={startNew}>+ Check-in</Button>
      </div>

      {suggestion && !dismissed && activePhase && (
        <Card className={cx(suggestion.kcalChange !== 0 ? 'ring-2 ring-amber-400' : '')}>
          <div className="text-base font-semibold">{suggestion.kcalChange !== 0 ? '💡 Anpassung empfohlen' : '✅ Im Plan'}</div>
          {suggestion.kcalChange !== 0 && (
            <div className="mt-3 grid gap-2.5 sm:grid-cols-[auto_1fr] sm:items-center">
              <div className="tabular rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
                <div className="text-xs font-medium text-amber-800">Neue Kalorien</div>
                <div className="text-2xl font-bold text-amber-900">{kcal(activePhase.kcal)} → {kcal(activePhase.kcal + suggestion.kcalChange)} <span className="text-sm font-medium">kcal</span></div>
              </div>
              <div className="tabular text-sm text-slate-600">
                Kohlenhydrate {suggestion.carbsChangeG > 0 ? '+' : ''}{n0(suggestion.carbsChangeG)} g
                {suggestion.fatChangeG !== 0 && <> · Fett {suggestion.fatChangeG > 0 ? '+' : ''}{n0(suggestion.fatChangeG)} g</>} · Protein bleibt
              </div>
            </div>
          )}
          <p className="mt-3 text-sm">{suggestion.reason}</p>
          {suggestion.extra.map((x, i) => <p key={i} className="mt-1 text-sm text-amber-800">💬 Tipp: {x}</p>)}
          {suggestion.kcalChange !== 0 && (
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={apply}>Übernehmen ({suggestion.kcalChange > 0 ? '+' : ''}{suggestion.kcalChange} kcal)</Button>
              <Button variant="secondary" onClick={() => setDismissed(true)}>Ignorieren</Button>
            </div>
          )}
        </Card>
      )}
      {waterHint && <p className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">ℹ️ Gewicht gestiegen in der Lutealphase: wahrscheinlich Wassereinlagerung.</p>}
      {!activePhase && checkIns.length > 0 && <p className="text-sm text-slate-500">Für Soll/Ist-Vergleich und Anpassungsvorschläge unter „Ergebnis“ eine Phase starten.</p>}

      {checkIns.length === 0 ? <Empty>Noch keine Check-ins. Wöchentlich eintragen: Gewicht (am besten 7 Tageswerte) und Ø Kalorien.</Empty> : <>
        <Card title={<>Gewicht <Why text="Linie: 7-Tage-Schnitt pro Woche. Fläche: niedrigster bis höchster Tageswert. Gestrichelt: Soll-Verlauf der aktiven Phase." /></>}>
          <div className="h-64">
            <ResponsiveContainer>
              <ComposedChart data={data} margin={{ left: -15, right: 5 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                <XAxis dataKey="label" {...axisProps(cc)} />
                <YAxis domain={['dataMin - 1', 'dataMax + 1']} {...axisProps(cc)} tickFormatter={v => n1(v)} />
                <Tooltip {...tooltipProps(cc)} formatter={(v) => Array.isArray(v) ? `${n1(Number(v[0]))}–${n1(Number(v[1]))} kg` : n1(Number(v)) + ' kg'} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                {hasAny('range') && <Area isAnimationActive={false} dataKey="range" name="Spanne Tageswerte" fill={cc.mainSoft} stroke="none" fillOpacity={0.5} connectNulls />}
                <Line isAnimationActive={false} dataKey="weight" name="7-Tage-Schnitt" stroke={cc.main} strokeWidth={2.5} dot connectNulls />
                {hasAny('soll') && <Line isAnimationActive={false} dataKey="soll" name="Soll" stroke={cc.accent} strokeDasharray="6 4" dot={false} connectNulls />}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
          {full.adaptive.trendKgPerWeek != null && <p className="mt-2 text-sm">Trend: <b>{full.adaptive.trendKgPerWeek > 0 ? '+' : ''}{n1(full.adaptive.trendKgPerWeek)} kg/Woche</b>{activePhase && activePhase.startWeightKg ? ` · Soll: ${n1(activePhase.startWeightKg * activePhase.targetRatePct / 100)} kg/Woche` : ''}</p>}
        </Card>
        <div className="grid gap-4 lg:grid-cols-2">
          {hasAny('kcal') && (
            <Card title="Kalorien & Schritte">
              <div className="h-56">
                <ResponsiveContainer>
                  <ComposedChart data={data} margin={{ left: -10, right: -10 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                    <XAxis dataKey="label" {...axisProps(cc)} />
                    <YAxis yAxisId="k" {...axisProps(cc)} />
                    <YAxis yAxisId="s" orientation="right" {...axisProps(cc)} />
                    <Tooltip {...tooltipProps(cc)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar isAnimationActive={false} yAxisId="k" dataKey="kcal" name="Ø kcal" fill={cc.sky} />
                    {hasAny('steps') && <Line isAnimationActive={false} yAxisId="s" dataKey="steps" name="Ø Schritte" stroke={cc.accent2} connectNulls />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
          {(hasAny('waist') || hasAny('hip') || hasAny('arm') || hasAny('chest') || hasAny('thigh')) && (
            <Card title="Umfänge (cm)">
              <div className="h-56">
                <ResponsiveContainer>
                  <ComposedChart data={data} margin={{ left: -15, right: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                    <XAxis dataKey="label" {...axisProps(cc)} />
                    <YAxis {...axisProps(cc)} domain={['dataMin - 2', 'dataMax + 2']} />
                    <Tooltip {...tooltipProps(cc)} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    {hasAny('waist') && <Line isAnimationActive={false} dataKey="waist" name="Taille" stroke={cc.main} connectNulls />}
                    {hasAny('hip') && <Line isAnimationActive={false} dataKey="hip" name="Hüfte" stroke={cc.accent} connectNulls />}
                    {hasAny('chest') && <Line isAnimationActive={false} dataKey="chest" name="Brust" stroke={cc.accent2} connectNulls />}
                    {hasAny('arm') && <Line isAnimationActive={false} dataKey="arm" name="Arm" stroke={cc.accent3} connectNulls />}
                    {hasAny('thigh') && <Line isAnimationActive={false} dataKey="thigh" name="Oberschenkel" stroke={cc.accent4} connectNulls />}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
          {hasAny('bf') && (
            <Card title="KFA (%)">
              <div className="h-56">
                <ResponsiveContainer>
                  <ComposedChart data={data} margin={{ left: -15, right: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={cc.grid} />
                    <XAxis dataKey="label" {...axisProps(cc)} />
                    <YAxis {...axisProps(cc)} domain={['dataMin - 1', 'dataMax + 1']} />
                    <Tooltip {...tooltipProps(cc)} />
                    <Line isAnimationActive={false} dataKey="bf" name="KFA" stroke={cc.red} connectNulls />
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}
        </div>

        <Card title="Alle Check-ins">
          <div className="overflow-x-auto">
            <table className="tabular w-full text-sm">
              <thead><tr className="text-left text-xs text-slate-500"><th className="py-1">Datum</th><th>Gewicht</th><th>Δ</th><th>kcal</th><th>Schritte</th><th>KFA</th><th>H/E</th><th>Leistung</th><th></th></tr></thead>
              <tbody>
                {[...checkIns].reverse().map((c, i, arr) => {
                  const w = weekWeight(c);
                  const pw = arr[i + 1] ? weekWeight(arr[i + 1]) : undefined;
                  return (
                    <tr key={c.id} className="border-t border-slate-100 align-top">
                      <td className="py-1.5 whitespace-nowrap">{fmtDate(c.date)}</td>
                      <td>{w != null ? n1(w) : '–'}</td>
                      <td className={cx(w != null && pw != null && (w - pw < 0 ? 'text-emerald-700' : 'text-rose-700'))}>{w != null && pw != null ? (w - pw > 0 ? '+' : '') + n1(w - pw) : ''}</td>
                      <td>{c.avgKcal ? kcal(c.avgKcal) : '–'}</td>
                      <td>{c.avgSteps ? n0(c.avgSteps) : '–'}</td>
                      <td>{c.bodyFatPct != null ? n1(c.bodyFatPct) : '–'}</td>
                      <td>{c.hunger ?? '–'}/{c.energy ?? '–'}</td>
                      <td>{c.performance ? PERF[c.performance] : '–'}{c.note && <Why text={c.note} />}</td>
                      <td className="whitespace-nowrap text-right">
                        <button className="px-1 text-brand-700" onClick={() => setEditing(c)}>✎</button>
                        <button className="px-1 text-red-600" onClick={() => window.confirm(`Check-in vom ${fmtDate(c.date)} löschen?`) && deleteCheckIn(c.id)}>✕</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </>}
      <p className="text-xs text-slate-500">Adaptiver Verbrauch: {full.adaptive.available ? `${kcal(full.adaptive.tdeeReal!.value)} kcal` : 'noch nicht genug Daten'}. {full.adaptive.notes.join(' ')} (Formel-TDEE: {kcal(full.result.tdeeDetail.main.value)} kcal; Energie je kg: {cfg.kcalPerKg} kcal.)</p>
    </div>
  );
}
