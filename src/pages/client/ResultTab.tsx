import { useState } from 'react';
import { ALL_PHASES, phaseConfig, experienceLabel, type PhaseId } from '../../lib/engine';
import { newId, saveClient, savePhase, todayIso } from '../../data/db';
import { Link } from 'react-router-dom';
import { GoalHero } from './GoalTab';
import { PhaseDueBanner, startPlanSegment } from './planStart';
import type { PhaseRecord } from '../../data/types';
import { Button, Card, Field, NumInput, Row, TextInput, Warnings, Why, cx, kcal, n0, n1 } from '../../ui/kit';
import type { TabProps } from './shared';
import { stepGoalText } from '../../lib/steps';

export default function ResultTab({ client, full, phases, cfg }: TabProps) {
  const { result: r, cur, adaptive, activePhase, suggestion, goal, goalNutrition } = full;
  const [open, setOpen] = useState<PhaseId | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showBmr, setShowBmr] = useState(false);
  const p = client.profile;
  const [editTdee, setEditTdee] = useState(false);
  const [tdeeDraft, setTdeeDraft] = useState<number | undefined>(p.tdeeManualKcal);
  const [noteDraft, setNoteDraft] = useState(p.tdeeManualNote ?? '');
  const saveTdee = async () => {
    await saveClient({ ...client, profile: { ...p, tdeeManualKcal: tdeeDraft && tdeeDraft > 800 ? Math.round(tdeeDraft) : undefined, tdeeManualNote: noteDraft.trim() || undefined } });
    setEditTdee(false);
  };
  const e = r.experienceDetail;

  const startPhase = async (id: PhaseId) => {
    const pr = r.phases[id];
    const label = phaseConfig(id, cfg).label;
    if (!window.confirm(`Phase „${label}“ mit ${kcal(pr.target.kcal.value)} kcal starten?${activePhase ? ` Die laufende Phase „${phaseConfig(activePhase.phase, cfg).label}“ wird beendet.` : ''}`)) return;
    const today = todayIso();
    if (activePhase) await savePhase({ ...activePhase, endDate: today, endWeightKg: cur.weightKg, endBfPct: cur.bodyFatPct });
    const m = pr.macros;
    const rec: PhaseRecord = {
      id: newId(), clientId: client.id, phase: id, startDate: today, updatedAt: 0,
      startWeightKg: cur.weightKg, startBfPct: cur.bodyFatPct,
      kcal: Math.round(pr.target.kcal.value / 10) * 10, proteinG: Math.round(m.protein.value), fatG: Math.round(m.fat.value),
      carbsG: 0, targetRatePct: pr.target.ratePctPerWeek, adjustments: [],
    };
    rec.carbsG = Math.max(0, Math.round((rec.kcal - rec.proteinG * 4 - rec.fatG * 9) / 4));
    await savePhase(rec);
  };

  const planSeg = goal?.timeline[0];
  const planNut = goalNutrition[0];
  const planRunning = !!activePhase?.planRole && !full.phaseDue;
  const startPlanPhase = () => planSeg && planNut && startPlanSegment({ client, full, seg: planSeg, nut: planNut, cfg });

  return (
    <div className="space-y-4">
      {suggestion && suggestion.kcalChange !== 0 && (
        <Link to={`/klient/${client.id}/checkins`} className="flex items-center justify-between gap-3 rounded-2xl bg-amber-50 px-4 py-3 ring-1 ring-amber-200">
          <span className="text-sm text-amber-900"><b>Anpassung empfohlen: {suggestion.kcalChange > 0 ? '+' : ''}{n0(suggestion.kcalChange)} kcal/Tag.</b> {suggestion.reason.split(" (Ist")[0]}.</span>
          <span className="shrink-0 text-sm font-semibold text-amber-800">Ansehen →</span>
        </Link>
      )}
      <PhaseDueBanner client={client} full={full} cfg={cfg} showLink />
      {goal && planSeg && planNut && !full.phaseDue && (
        <Card className="ring-2 ring-brand-600">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-xs font-medium uppercase tracking-wide text-brand-700">Das empfiehlt der Plan jetzt</div>
              <div className="mt-0.5 text-lg font-semibold">{planSeg.label}</div>
              <div className="text-xs text-slate-500">
                {planSeg.weeks} Wochen · {planSeg.ratePct === 0 ? 'Gewicht halten' : `${planSeg.ratePct > 0 ? '+' : ''}${planSeg.ratePct.toLocaleString('de-DE', { maximumFractionDigits: 2 })} %/Woche`} · {n1(planSeg.startWeight)} → {n1(planSeg.endWeight)} kg
              </div>
            </div>
            {planRunning && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-medium text-on-brand">läuft</span>}
          </div>
          <div className="tabular mt-3 text-3xl font-bold">{kcal(planNut.kcal)}<span className="ml-1 text-base font-normal text-slate-500">kcal</span></div>
          <div className="tabular mt-2 grid grid-cols-3 gap-1 text-center text-sm">
            <div className="rounded-lg bg-rose-50 py-1"><div className="font-semibold">{n0(planNut.macros.protein.value)} g</div><div className="text-xs text-slate-500">Protein</div></div>
            <div className="rounded-lg bg-amber-50 py-1"><div className="font-semibold">{n0(planNut.macros.fat.value)} g</div><div className="text-xs text-slate-500">Fett</div></div>
            <div className="rounded-lg bg-sky-50 py-1"><div className="font-semibold">{n0(planNut.macros.carbs.value)} g</div><div className="text-xs text-slate-500">KH</div></div>
          </div>
          {planSeg.until && <p className="mt-2 text-sm text-slate-600">↳ {planSeg.until}</p>}
          <p className="mt-1 text-xs text-slate-500">{planNut.why}</p>
          {planRunning && <p className="mt-2 text-sm text-slate-600">Läuft mit {kcal(activePhase!.kcal)} kcal (inkl. Anpassungen aus den Check-ins).</p>}
          {!planRunning && activePhase && <p className="mt-2 text-sm text-amber-800">Aktuell läuft „{phaseConfig(activePhase.phase, cfg).label}“ (manuell gestartet) mit {kcal(activePhase.kcal)} kcal. Laut Plan jetzt: {planSeg.label}.</p>}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {!planRunning && <Button onClick={startPlanPhase}>{activePhase ? 'Auf Plan umstellen' : 'Plan starten'}</Button>}
            <Link to={`/klient/${client.id}/ziel`} className="text-sm font-medium text-brand-700">Ganzer Fahrplan →</Link>
          </div>
        </Card>
      )}
      {goal && <GoalHero plan={goal} goal={client.goal} showCost={false} action={<Link to={`/klient/${client.id}/ziel`} className="text-sm font-medium text-brand-700">Plan →</Link>} />}
      <Warnings items={r.warnings} />

      <div className="grid gap-4 lg:grid-cols-3">
        <Card info="Aktuelle Werte: Gewicht als 7-Tage-Schnitt aus dem letzten Check-in, sonst aus dem Profil. Über das i bei jedem Wert siehst du, wie er berechnet ist." title="Körper">
          <Row label="Gewicht" value={n1(cur.weightKg)} unit="kg" why={`Quelle: ${cur.source}. Bei Tageswerten der 7-Tage-Schnitt.`} />
          <Row label="KFA" value={cur.bodyFatPct != null ? n1(cur.bodyFatPct) : '–'} unit="%" why={r.bfAccuracy ? `Messmethode ${r.bfAccuracy.label}: Genauigkeit ${r.bfAccuracy.grade} (ca. ±${r.bfAccuracy.errorPct} %-Punkte).` : 'Kein KFA erfasst.'} />
          {r.ffm && <Row label="Fettfreie Masse" value={n1(r.ffm.value)} unit="kg" why={r.ffm.why} />}
          {r.referenceWeight.value !== cur.weightKg && <Row label="Referenzgewicht" value={n1(r.referenceWeight.value)} unit="kg" why={r.referenceWeight.why} />}
          <Row label="Erfahrung" value={experienceLabel[e.level] + (e.potential != null ? ` · ${n0(Math.min(1, e.potential) * 100)} %` : '')} why={e.why} />
          <Row label="Alter" value={r.age} unit="J" />
        </Card>

        <Card info="Was der Körper in völliger Ruhe verbraucht. Mit gemessenem KFA (DEXA, Caliper, Navy) über die fettfreie Masse (Cunningham), bei BIA-Waage der Mittelwert aus beiden, sonst Mifflin-St Jeor. Beide liegen bei den meisten Menschen etwa ±10 % neben dem gemessenen Wert [Studie]." title="Grundumsatz" action={<Button small variant="ghost" onClick={() => setShowBmr(!showBmr)}>{showBmr ? 'weniger' : 'alle Formeln'}</Button>}>
          <Row label="Hauptwert" value={n0(r.bmr.main.value)} unit="kcal" why={r.bmr.main.why} strong />
          {showBmr && r.bmr.all.map(b => <Row key={b.label} label={b.label} value={n0(b.value)} unit="kcal" why={b.why} />)}
          <Row label="Spanne der Formeln" value={`± ${n0(r.bmr.spread.value / 2)}`} unit="kcal" why={r.bmr.spread.why} />
        </Card>

        <Card info="Grundumsatz plus Alltag, Schritte, Training, Cardio und Verdauung. Ab 2 Wochen Check-ins mischt die App den echten Verbrauch aus Gewichtsverlauf und kcal dazu, ab 4 Wochen zählt nur noch dieser." title="Gesamtumsatz (TDEE)" action={<Button small variant="ghost" onClick={() => setEditTdee(!editTdee)}>{editTdee ? 'Schließen' : '✏️ Anpassen'}</Button>}>
          <Row label="Verwendet" value={kcal(r.tdee.value)} unit="kcal" why={r.tdee.why} strong />
          {r.tdeeDetail.components.slice(1).map(c => <Row key={c.label} label={'+ ' + c.label} value={n0(c.value)} unit="kcal" why={c.why} />)}
          {(adaptive.available || p.tdeeManualKcal) && <Row label="Formel ohne Check-ins" value={kcal(r.tdeeDetail.main.value)} unit="kcal" why={r.tdeeDetail.main.why} />}
          {p.tdeeManualKcal && <Row label="Manueller Startwert" value={kcal(p.tdeeManualKcal)} unit="kcal" why={p.tdeeManualNote} />}
          <p className="mt-2 text-xs text-slate-500">
            {adaptive.available ? `Passt sich automatisch an: ${n0(adaptive.blend * 100)} % aus den Check-ins (echte Gewichtsentwicklung + Kalorien).` : adaptive.notes[adaptive.notes.length - 1]}
          </p>
          {full.stepsFromCheckIns != null && <p className="mt-1 text-xs text-slate-500">Schritte: Ø {n0(full.stepsFromCheckIns)} aus den letzten Check-ins statt {n0(p.stepsPerDay ?? 0)} aus dem Fragebogen.</p>}
          {editTdee && (
            <div className="mt-3 space-y-3 rounded-xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <p className="text-xs text-slate-600">Eigenen TDEE festlegen, z. B. wenn du aus Erfahrung weißt, dass die Formel nicht passt. Er ersetzt die Formel als Startwert, die Check-ins passen ihn danach weiter an. Leer lassen = Formel.</p>
              <Field label="Manueller TDEE"><NumInput value={tdeeDraft} onChange={setTdeeDraft} unit="kcal" placeholder={kcal(r.tdeeDetail.main.value)} step="int" /></Field>
              <Field label="Grund (optional)"><TextInput value={noteDraft} onChange={setNoteDraft} placeholder="z. B. hält Gewicht bei 2.600 kcal" /></Field>
              <div className="flex gap-2">
                <Button small onClick={saveTdee}>Speichern</Button>
                {p.tdeeManualKcal && <Button small variant="secondary" onClick={() => { setTdeeDraft(undefined); setNoteDraft(''); void saveClient({ ...client, profile: { ...p, tdeeManualKcal: undefined, tdeeManualNote: undefined } }); setEditTdee(false); }}>Zurück zur Formel</Button>}
              </div>
            </div>
          )}
        </Card>
      </div>

      <div className="flex items-end justify-between">
        <h2 className="text-lg font-semibold">{goal ? 'Alle Phasen (manuell)' : 'Phasen'}</h2>
        {goal && !showAll
          ? <button className="text-sm font-medium text-brand-700" onClick={() => setShowAll(true)}>Anzeigen</button>
          : <span className="text-xs text-slate-500">Tippen für Details · kcal auf 10 gerundet</span>}
      </div>
      {(!goal || showAll) && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {ALL_PHASES.map(id => {
          const pr = r.phases[id];
          const m = pr.macros;
          const active = activePhase?.phase === id;
          const isOpen = open === id;
          return (
            <div key={id} className={cx('rounded-2xl bg-card p-4 shadow-sm ring-1 transition', active ? 'ring-2 ring-brand-600' : 'ring-slate-200', isOpen && 'sm:col-span-2')}>
              <button className="w-full text-left" onClick={() => setOpen(isOpen ? null : id)}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-semibold">{pr.target.label}</div>
                    <div className="text-xs text-slate-500">{pr.target.ratePctPerWeek === 0 ? 'Gewicht halten' : `${pr.target.ratePctPerWeek > 0 ? '+' : ''}${n1(pr.target.rateKgPerWeek)} kg/Woche (${pr.target.ratePctPerWeek > 0 ? '+' : ''}${pr.target.ratePctPerWeek.toLocaleString('de-DE')} %)`}</div>
                  </div>
                  {active && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-medium text-on-brand">aktiv</span>}
                </div>
                <div className="tabular mt-3 text-3xl font-bold">{kcal(pr.target.kcal.value)}<span className="ml-1 text-base font-normal text-slate-500">kcal</span></div>
                <div className="tabular mt-2 grid grid-cols-3 gap-1 text-center text-sm">
                  <div className="rounded-lg bg-rose-50 py-1"><div className="font-semibold">{n0(m.protein.value)} g</div><div className="text-xs text-slate-500">Protein</div></div>
                  <div className="rounded-lg bg-amber-50 py-1"><div className="font-semibold">{n0(m.fat.value)} g</div><div className="text-xs text-slate-500">Fett</div></div>
                  <div className="rounded-lg bg-sky-50 py-1"><div className="font-semibold">{n0(m.carbs.value)} g</div><div className="text-xs text-slate-500">KH</div></div>
                </div>
                {pr.warnings.some(w => w.level !== 'info') && <div className="mt-2 text-xs text-amber-700">⚠️ {pr.warnings.filter(w => w.level !== 'info').length} Hinweis(e)</div>}
              </button>
              {isOpen && (
                <div className="mt-4 space-y-4 border-t border-slate-100 pt-3">
                  <div>
                    <Row label="Kalorien" value={kcal(pr.target.kcal.value)} unit="kcal" why={pr.target.kcal.why} />
                    <Row label="Protein" value={n0(m.protein.value)} unit="g" why={m.protein.why} />
                    <Row label="Fett" value={n0(m.fat.value)} unit="g" why={m.fat.why} />
                    <Row label="Kohlenhydrate" value={n0(m.carbs.value)} unit="g" why={m.carbs.why} />
                    <Row label="Ballaststoffe" value={n0(m.fiber.value)} unit="g" why={m.fiber.why} />
                    <Row label="Trinken Ruhe-/Trainingstag" value={`${n1(m.waterRestDay.value)} / ${n1(m.waterTrainingDay.value)}`} unit="l" why={m.waterRestDay.why + ' ' + m.waterTrainingDay.why} />
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3">
                    <div className="mb-1 text-sm font-medium">Trainingstag / Ruhetag <Why text={m.trainingSplitWhy} /></div>
                    <table className="tabular w-full text-sm">
                      <thead><tr className="text-left text-xs text-slate-500"><th></th><th>kcal</th><th>P</th><th>F</th><th>KH</th></tr></thead>
                      <tbody>
                        <tr><td>Training</td><td>{kcal(m.trainingDay.kcal)}</td><td>{n0(m.trainingDay.proteinG)}</td><td>{n0(m.trainingDay.fatG)}</td><td>{n0(m.trainingDay.carbsG)}</td></tr>
                        <tr><td>Ruhe</td><td>{kcal(m.restDay.kcal)}</td><td>{n0(m.restDay.proteinG)}</td><td>{n0(m.restDay.fatG)}</td><td>{n0(m.restDay.carbsG)}</td></tr>
                      </tbody>
                    </table>
                  </div>
                  {m.perMeal && (
                    <div className="text-sm">
                      <span className="font-medium">Pro Mahlzeit ({m.perMeal.meals}×):</span> {n0(m.perMeal.proteinG)} g P · {n0(m.perMeal.fatG)} g F · {n0(m.perMeal.carbsG)} g KH <Why text={m.perMeal.why} />
                    </div>
                  )}
                  <div className="rounded-xl bg-slate-50 p-3 text-sm">
                    <div className="font-medium">Training (Empfehlung)</div>
                    <p className="mt-1"><b>{pr.split.name}</b> <Why text={pr.split.why} /></p>
                    <p>Frequenz: {pr.split.frequencyPerMuscle}</p>
                    <p>Volumen: {pr.split.setsPerMuscleWeek}</p>
                    <p>Schritt-Ziel: <b>{stepGoalText(full.steps, cfg)}</b> pro Tag</p>
                    <p>Cardio: {pr.split.cardio}</p>
                    {pr.split.notes.map((n, i) => <p key={i} className="text-amber-800">• {n}</p>)}
                  </div>
                  <Warnings items={pr.warnings} />
                  {!active && <Button className="w-full" onClick={() => startPhase(id)}>Diese Phase starten</Button>}
                </div>
              )}
            </div>
          );
        })}
      </div>}
      {phases.length === 0 && <p className="text-sm text-slate-500">Tipp: Phase-Karte antippen und „Diese Phase starten“. Dann laufen Check-ins, Soll/Ist-Vergleich und Anpassungsvorschläge gegen diese Phase.</p>}
    </div>
  );
}
