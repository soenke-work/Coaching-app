import { useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import type { IntakeResult } from '../lib/intake';
import { db, newId, now, saveClient, todayIso } from '../data/db';
import type { ClientProfile, ClientRecord, GoalSettings } from '../data/types';
import { navyBodyFat, navyMeasureGuide, fatFreeMass, ageAt, type CardioType, type BfMethod } from '../lib/engine';
import { GoalEditor } from './client/GoalEditor';
import { normalizeGoal } from '../data/compute';
import { stepGoalText, stepPlan } from '../lib/steps';
import { Button, Card, Field, NumInput, Segmented, Select, TextArea, TextInput, Toggle, cx, n0, n1 } from '../ui/kit';

const STEPS = ['Basis', 'Körper', 'Aktivität', 'Training', 'Lifestyle', 'Gesundheit', 'Ziel'];

const emptyProfile = (): Partial<ClientProfile> => ({
  activityMode: 'detailliert', strengthSessionsPerWeek: 3, strengthMinutes: 60, strengthIntensity: 'mittel', cardio: [],
});

export const bfMethodOptions: { value: BfMethod; label: string }[] = [
  { value: 'dexa', label: 'DEXA (hoch)' }, { value: 'caliper', label: 'Caliper (mittel)' }, { value: 'navy', label: 'Navy-Methode (mittel)' },
  { value: 'bia', label: 'BIA-Waage (niedrig)' }, { value: 'visual', label: 'Visuelle Schätzung (niedrig)' },
];
export const cardioOptions: { value: CardioType; label: string }[] = [
  { value: 'gehen_steigung', label: 'Gehen mit Steigung' }, { value: 'radfahren', label: 'Radfahren/Ergometer' }, { value: 'laufen', label: 'Laufen' },
  { value: 'crosstrainer', label: 'Crosstrainer' }, { value: 'rudern', label: 'Rudern' }, { value: 'schwimmen', label: 'Schwimmen' },
  { value: 'hiit', label: 'HIIT' }, { value: 'sonstiges', label: 'Sonstiges' },
];
const palOptions = [
  { value: '1.4', label: '1,4 – kaum Bewegung' }, { value: '1.55', label: '1,55 – leicht aktiv' }, { value: '1.7', label: '1,7 – aktiv' },
  { value: '1.85', label: '1,85 – sehr aktiv' }, { value: '2.0', label: '2,0 – extrem aktiv' },
];

function Grid({ children }: { children: ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
}

export default function ClientForm() {
  const { id } = useParams();
  const nav = useNavigate();
  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [consentDate, setConsentDate] = useState<string>();
  const [p, setP] = useState<Partial<ClientProfile>>(emptyProfile());
  const [goal, setGoal] = useState<GoalSettings | undefined>();
  const [existing, setExisting] = useState<ClientRecord>();
  const [error, setError] = useState<string>();
  // aus dem Fragebogen-PDF übernommen (neuer Klient)
  const intake = (useLocation().state as { intake?: IntakeResult } | null)?.intake;
  useEffect(() => {
    if (id || !intake) return;
    setName(intake.name); setConsentDate(intake.consentDate);
    setP({ ...emptyProfile(), ...intake.profile }); setGoal(intake.goal);
  }, [id, intake]);

  useEffect(() => {
    if (!id) return;
    db.clients.get(id).then(c => {
      if (!c) return;
      setExisting(c); setName(c.name); setConsentDate(c.consentDate); setP(c.profile); setGoal(c.goal);
    });
  }, [id]);

  const set = <K extends keyof ClientProfile>(k: K, v: ClientProfile[K]) => setP(prev => ({ ...prev, [k]: v }));
  const f = p.sex === 'f';

  const validate = (s: number): string | undefined => {
    if (s === 0) {
      if (!name.trim()) return 'Name fehlt.';
      if (!p.sex) return 'Geschlecht fehlt.';
      if (!p.birthDate) return 'Geburtsdatum fehlt.';
      if (!p.heightCm || p.heightCm < 120 || p.heightCm > 230) return 'Größe fehlt oder unplausibel (cm).';
      if (!p.weightKg || p.weightKg < 30 || p.weightKg > 300) return 'Gewicht fehlt oder unplausibel (kg).';
    }
    if (s === 1 && p.bodyFatPct != null && (p.bodyFatPct < 3 || p.bodyFatPct > 60)) return 'KFA unplausibel.';
    if (s === 1 && p.bodyFatPct != null && !p.bodyFatMethod) return 'Bitte Messmethode zum KFA wählen.';
    if (s === 2) {
      if (p.activityMode === 'pal' && !p.pal) return 'PAL-Faktor wählen.';
      if (p.activityMode === 'detailliert' && p.stepsPerDay == null) return 'Schritte pro Tag fehlen (Schätzung reicht).';
    }
    if (s === 3 && p.trainingYears == null) return 'Trainingserfahrung fehlt (0 bei Neueinsteigern).';
    if (s === 5) {
      if (!consentDate) return 'Einwilligungsdatum fehlt (Gesundheitsdaten, Art. 9 DSGVO).';
      if (p.eatingDisorderHistory == null) return 'Bitte Frage zur Essstörung beantworten.';
      if (f && p.pregnantOrBreastfeeding == null) return 'Bitte Frage zu Schwangerschaft/Stillzeit beantworten.';
    }
    return undefined;
  };

  const go = (target: number) => {
    if (target > step) {
      for (let s = step; s < target; s++) { const e = validate(s); if (e) { setError(e); setStep(s); return; } }
    }
    setError(undefined); setStep(target); window.scrollTo(0, 0);
  };

  const save = async () => {
    for (let s = 0; s < STEPS.length; s++) { const e = validate(s); if (e) { setError(e); setStep(s); return; } }
    const rec: ClientRecord = {
      id: existing?.id ?? newId(), createdAt: existing?.createdAt ?? now(), updatedAt: now(),
      name: name.trim(), consentDate, goal,
      // neu eingetragener KFA zählt ab heute (auch gegenüber älteren Check-in-Messungen und laufender Plan-Phase)
      profile: { ...p, bodyFatSetAt: p.bodyFatPct != null && p.bodyFatPct !== existing?.profile.bodyFatPct ? todayIso() : p.bodyFatSetAt } as ClientProfile, notes: existing ? existing.notes : intake?.notes,
    };
    await saveClient(rec);
    // neuer Klient mit Ziel: direkt zum Ziel-Planer, dort Plan auswählen und starten
    nav(`/klient/${rec.id}${!existing && goal?.main ? '/ziel' : ''}`, { replace: true });
  };

  const navy = (() => {
    try {
      if (p.sex && p.heightCm && p.neckCm && p.waistCm && (p.sex === 'm' || p.hipCm)) return navyBodyFat(p.sex, p.heightCm, p.neckCm, p.waistCm, p.hipCm);
    } catch { /* ungültig */ }
    return undefined;
  })();
  // KFA-Feld leer → Navy-Wert automatisch eintragen (und weiter nachführen, solange er nicht von Hand geändert wurde)
  const [autoNavy, setAutoNavy] = useState(false);
  const navyR = navy != null ? Math.round(navy * 10) / 10 : undefined;
  useEffect(() => {
    if (navyR == null) return;
    if (p.bodyFatPct == null || (autoNavy && p.bodyFatPct !== navyR)) {
      setP(prev => ({ ...prev, bodyFatPct: navyR, bodyFatMethod: 'navy' }));
      setAutoNavy(true);
    }
  }, [navyR]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-bold">{existing ? `${existing.name} bearbeiten` : 'Neuer Klient'}</h1>
      <div className="flex gap-1 overflow-x-auto pb-1">
        {STEPS.map((s, i) => (
          <button key={s} onClick={() => go(i)}
            className={cx('shrink-0 rounded-full px-3 py-1 text-sm', i === step ? 'bg-brand-700 text-on-brand' : i < step ? 'bg-brand-100 text-brand-800' : 'bg-slate-100 text-slate-500')}>
            {i + 1}. {s}
          </button>
        ))}
      </div>

      {!existing && intake && step === 0 && (
        <div className="rounded-2xl bg-sky-50 px-4 py-3 text-sm text-sky-900 ring-1 ring-sky-200">
          <b>Aus dem Fragebogen übernommen</b> ({intake.filled} Felder). Bitte die Schritte kurz durchgehen und Fehlendes ergänzen. Die PDF als Nachweis der Einwilligung aufbewahren.
          {intake.warnings.length > 0 && <ul className="mt-2 list-disc space-y-0.5 pl-5 text-amber-800">{intake.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
          {intake.notes && <p className="mt-2 text-slate-600">Freitext landet in den Notizen: „{intake.notes.replace(/^Aus dem Fragebogen: /, '')}“</p>}
        </div>
      )}

      <Card>
        <div className="space-y-4">
          {step === 0 && <>
            <Field label="Name oder Kürzel *" info="Nur zur Unterscheidung für dich. Ein Kürzel reicht und ist datensparsamer (DSGVO)."><TextInput value={name} onChange={setName} /></Field>
            <Field label="Geschlecht *" info="Für die Formeln zu Grundumsatz und Körperfett. Die Formeln wurden getrennt nach biologischem Geschlecht erhoben [Studie]."><Segmented value={p.sex} onChange={v => set('sex', v)} options={[{ value: 'm', label: 'Männlich' }, { value: 'f', label: 'Weiblich' }]} /></Field>
            <Grid>
              <Field label="Geburtsdatum *" hint={p.birthDate ? `${ageAt(p.birthDate, new Date())} Jahre` : undefined}>
                <TextInput type="date" value={p.birthDate} onChange={v => set('birthDate', v)} />
              </Field>
              <Field label="Größe *" info="Für Grundumsatz, Schrittlänge (Verbrauch beim Gehen) und die Navy-Formel."><NumInput value={p.heightCm} onChange={v => set('heightCm', v!)} unit="cm" /></Field>
              <Field label="Gewicht *" info="Morgens, nüchtern, nach der Toilette, immer dieselbe Waage. Ist nur der Startwert: Danach zählt der 7-Tage-Schnitt aus den Check-ins." hint="Möglichst morgens nüchtern"><NumInput value={p.weightKg} onChange={v => set('weightKg', v!)} unit="kg" /></Field>
            </Grid>
          </>}

          {step === 1 && <>
            <p className="text-sm text-slate-500">Optional, aber wichtig für Genauigkeit: Mit KFA werden Grundumsatz (Cunningham), Protein und Erfahrungsstufe deutlich genauer.</p>
            <Grid>
              <Field label="Körperfett (KFA)" info="Optional. Mit KFA rechnet die App den Grundumsatz über die fettfreie Masse, das ist bei sehr schlanken oder sehr schweren Menschen genauer [Studie]. Auch das Abnehm-Tempo richtet sich danach."><NumInput value={p.bodyFatPct} onChange={v => { setAutoNavy(false); set('bodyFatPct', v); }} unit="%" /></Field>
              <Field label="Messmethode" info="Bestimmt, wie genau der KFA ist: DEXA ca. ±2 %-Punkte, Caliper oder Navy ca. ±3–4, Körperfettwaage (BIA) bis ±5 [Studie]. Für den Verlauf immer dieselbe Methode nehmen."><Select value={p.bodyFatMethod} onChange={v => set('bodyFatMethod', v)} options={bfMethodOptions} /></Field>
            </Grid>
            {p.bodyFatPct != null && p.weightKg && <p className="text-sm text-slate-600">Fettfreie Masse: <b>{n1(fatFreeMass(p.weightKg, p.bodyFatPct))} kg</b></p>}
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="mb-2 font-medium">Umfänge &amp; Navy-Rechner</div>
              {p.sex && <p className="mb-3 text-xs text-slate-500">{navyMeasureGuide[p.sex]}</p>}
              <p className="mb-3 text-xs font-medium text-slate-600">{f ? 'Navy (Frauen): Größe, Hals, Taille, Hüfte.' : 'Navy (Männer): Größe, Hals, Bauch.'} Die anderen Umfänge sind nur für den Verlauf.</p>
              <Grid>
                <Field label="Hals" info="Für die Navy-Formel (KFA aus Umfängen). Maßband waagerecht, morgens, entspannt, nicht einziehen."><NumInput value={p.neckCm} onChange={v => set('neckCm', v)} unit="cm" /></Field>
                <Field label={f ? 'Taille (schmalste Stelle)' : 'Bauch (Nabelhöhe)'}><NumInput value={p.waistCm} onChange={v => set('waistCm', v)} unit="cm" /></Field>
                {f && <Field label="Hüfte (breiteste Stelle)" info="Für die Navy-Formel (KFA aus Umfängen). Maßband waagerecht, morgens, entspannt, nicht einziehen."><NumInput value={p.hipCm} onChange={v => set('hipCm', v)} unit="cm" /></Field>}
              </Grid>
              {navy != null && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card p-2 ring-1 ring-slate-200">
                  <span className="text-sm">Navy-KFA: <b>{n1(navy)} %</b>{autoNavy && p.bodyFatPct === navyR && <span className="text-slate-500"> · als KFA eingetragen</span>}</span>
                  {p.bodyFatPct !== navyR && <Button small variant="secondary" onClick={() => { set('bodyFatPct', navyR); set('bodyFatMethod', 'navy'); setAutoNavy(true); }}>Übernehmen</Button>}
                </div>
              )}
              {navy != null && !f && navy < 10 && <p className="mt-2 text-xs text-amber-700">Unter 10 %: Die Navy-Formel unterschätzt schlanke, trainierte Männer oft um einige Prozentpunkte (viel Hals-Umfang durch Training) [Studie]. Wenn möglich mit Caliper oder DEXA gegenprüfen.</p>}
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                {!f && <Field label="Hüfte" info="Für die Navy-Formel bei Frauen und für den Verlauf. An der breitesten Stelle, Maßband waagerecht."><NumInput value={p.hipCm} onChange={v => set('hipCm', v)} unit="cm" /></Field>}
                <Field label="Brust" info="Nur für den Verlauf, damit Fortschritt sichtbar wird. Fließt in keine Berechnung ein."><NumInput value={p.chestCm} onChange={v => set('chestCm', v)} unit="cm" /></Field>
                <Field label="Arm" info="Nur für den Verlauf, damit Fortschritt sichtbar wird. Fließt in keine Berechnung ein."><NumInput value={p.armCm} onChange={v => set('armCm', v)} unit="cm" /></Field>
                <Field label="Oberschenkel" info="Nur für den Verlauf, damit Fortschritt sichtbar wird. Fließt in keine Berechnung ein."><NumInput value={p.thighCm} onChange={v => set('thighCm', v)} unit="cm" /></Field>
              </div>
            </div>
          </>}

          {step === 2 && <>
            <Field label="Art der Angabe" info="Aufgeschlüsselt: Schritte, Krafttraining und Cardio einzeln, das ist genauer. PAL: ein Pauschalfaktor, wenn die Details fehlen.">
              <Segmented value={p.activityMode} onChange={v => set('activityMode', v)} options={[{ value: 'detailliert', label: 'Aufgeschlüsselt (genauer)' }, { value: 'pal', label: 'PAL-Faktor' }]} />
            </Field>
            {p.activityMode === 'pal' ? (
              <Field label="PAL-Faktor *" info="Gesamtumsatz = Grundumsatz × PAL. 1,4 = kaum Bewegung, 1,6 = mäßig aktiv, 1,8 und mehr = sehr aktiv. Grob [Modell], aufgeschlüsselt ist genauer." hint="Pauschal inkl. Training und Alltag">
                <Select value={p.pal != null ? String(p.pal) : undefined} onChange={v => set('pal', parseFloat(v))} options={palOptions} />
              </Field>
            ) : <>
              <Field label="Ø Schritte pro Tag *" info="Wochenschnitt aus Handy oder Uhr. Daraus rechnet die App den Verbrauch durch Gehen. Sobald Check-ins Schritte enthalten, nimmt sie deren Durchschnitt." hint="Aus Handy/Uhr, Wochenschnitt"><NumInput step="int" value={p.stepsPerDay} onChange={v => set('stepsPerDay', v!)} unit="Schritte" /></Field>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="mb-2 font-medium">Krafttraining</div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Einheiten/Woche" info="Krafttrainings pro Woche. Geht in den Verbrauch ein und ist das Trainingsziel im Wochen-Bogen."><NumInput step="int" value={p.strengthSessionsPerWeek} onChange={v => set('strengthSessionsPerWeek', v ?? 0)} /></Field>
                  <Field label="Dauer" info="Reine Trainingszeit pro Einheit, ohne Umziehen und Anfahrt."><NumInput step="int" value={p.strengthMinutes} onChange={v => set('strengthMinutes', v ?? 0)} unit="min" /></Field>
                  <Field label="Intensität" info="Leicht: lange Pausen, wenig Anstrengung. Mittel: normales Training. Hart: kurze Pausen, nah am Muskelversagen. Ändert den Verbrauch pro Einheit [Modell]."><Select value={p.strengthIntensity} onChange={v => set('strengthIntensity', v)} options={[{ value: 'leicht', label: 'Leicht' }, { value: 'mittel', label: 'Mittel' }, { value: 'hart', label: 'Hart' }]} /></Field>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="mb-2 flex items-center justify-between font-medium">Cardio
                  <Button small variant="ghost" onClick={() => set('cardio', [...(p.cardio ?? []), { type: 'gehen_steigung', minutesPerSession: 30, sessionsPerWeek: 2 }])}>+ hinzufügen</Button>
                </div>
                {(p.cardio ?? []).length === 0 && <p className="text-sm text-slate-500">Kein Cardio.</p>}
                {(p.cardio ?? []).map((c, i) => (
                  <div key={i} className="mb-3 grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
                    <Field label="Art" info="Art des Cardios. Bestimmt den Verbrauch pro Minute (MET-Werte aus dem Compendium of Physical Activities) [Modell]." className="col-span-2 sm:col-span-1"><Select value={c.type} onChange={v => set('cardio', p.cardio!.map((x, j) => j === i ? { ...x, type: v } : x))} options={cardioOptions} /></Field>
                    <Field label="Min."><NumInput step="int" value={c.minutesPerSession} onChange={v => set('cardio', p.cardio!.map((x, j) => j === i ? { ...x, minutesPerSession: v ?? 0 } : x))} /></Field>
                    <Field label="×/Woche"><NumInput step="int" value={c.sessionsPerWeek} onChange={v => set('cardio', p.cardio!.map((x, j) => j === i ? { ...x, sessionsPerWeek: v ?? 0 } : x))} /></Field>
                    <Button small variant="ghost" onClick={() => set('cardio', p.cardio!.filter((_, j) => j !== i))}>✕</Button>
                  </div>
                ))}
                {(p.cardio ?? []).some(c => c.type === 'gehen_steigung' || c.type === 'laufen') &&
                  <Toggle checked={p.stepsIncludeCardio} onChange={v => set('stepsIncludeCardio', v)} label="Schrittzahl enthält das Geh-/Lauf-Cardio schon (nicht doppelt zählen)" />}
              </div>
            </>}
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="mb-2 font-medium">Schritt-Ziel</div>
              {(() => {
                const auto = stepPlan({ ...p, stepGoal: undefined }, []);
                return <>
                  <Field label="Ziel pro Tag" info="Leer lassen = automatisch. Ein eigener Wert, wenn 10.000 auf Dauer nicht machbar sind. Die kcal hängen nicht am Ziel, sondern an den Schritten, die wirklich gelaufen werden." hint={`Leer = automatisch: mind. 10.000, wer mehr macht, behält seinen Wert. Automatisch wäre es: ${stepGoalText(auto)}`}>
                    <NumInput step="int" value={p.stepGoal} onChange={v => set('stepGoal', v)} unit="Schritte" placeholder={n0(auto.goal)} />
                  </Field>
                  <Toggle checked={p.stepRamp !== false} onChange={v => set('stepRamp', v)} label="Schrittweise steigern (+1.000 pro Woche bis zum Ziel)" />
                </>;
              })()}
            </div>
          </>}

          {step === 3 && <>
            <Field label="Jahre konsequentes Training *" info="Nur Jahre mit regelmäßigem, geplantem Training. Bestimmt, wie viel Muskelaufbau realistisch ist: Einsteiger bauen deutlich schneller auf als Erfahrene [Studie]." hint="0 = Neueinsteiger. Mit KFA wird die Stufe zusätzlich über den Abstand zum natürlichen Limit bestimmt.">
              <NumInput value={p.trainingYears} onChange={v => set('trainingYears', v!)} unit="Jahre" />
            </Field>
            <Grid>
              <Field label="Mögliche Trainingstage/Woche" info="Grundlage für den Split-Vorschlag, z. B. 2–3 Tage Ganzkörper, 4 Tage Ober-/Unterkörper."><NumInput step="int" value={p.trainingDaysPossible} onChange={v => set('trainingDaysPossible', v)} /></Field>
              <Field label="Zeit pro Einheit" info="Für den Split-Vorschlag: Bei kurzen Einheiten braucht es mehr Tage für dasselbe Volumen."><NumInput step="int" value={p.minutesPerSession} onChange={v => set('minutesPerSession', v)} unit="min" /></Field>
            </Grid>
            <Field label="Training wird getrackt mit" info="Mit Hevy: Der Wochen-Bogen zeigt nur die Satz-Ziele, der Klient schickt dir vor dem Check-in seinen Hevy-Export. Im Wochen-Bogen: Der Klient trägt kg und Wiederholungen direkt in die PDF ein. Leer lassen = die App erkennt es an den eingelesenen Trainings.">
              <Segmented value={p.trainingTracking} onChange={v => set('trainingTracking', v)} options={[{ value: 'hevy', label: 'Hevy' }, { value: 'bogen', label: 'Wochen-Bogen' }]} />
            </Field>
            <Field label="Equipment"><Segmented value={p.equipment} onChange={v => set('equipment', v)} options={[{ value: 'studio', label: 'Studio' }, { value: 'home', label: 'Home Gym' }, { value: 'beides', label: 'Beides' }]} /></Field>
            <Field label="Schwachstellen / Priorität-Muskelgruppen"><TextArea value={p.weakPoints} onChange={v => set('weakPoints', v)} /></Field>
            <Field label="Verletzungen / Einschränkungen"><TextArea value={p.injuries} onChange={v => set('injuries', v)} /></Field>
          </>}

          {step === 4 && <>
            <Grid>
              <Field label="Schlaf pro Nacht" info="Wenig Schlaf (unter ca. 7 h) erschwert in der Diät Fettabbau und Muskelerhalt und erhöht den Hunger [Studie]."><NumInput value={p.sleepHours} onChange={v => set('sleepHours', v)} unit="Std." /></Field>
              <Field label="Stresslevel" info="Bei hohem Stress lieber ein moderates Defizit und Diätpausen einplanen [Praxis]."><Segmented value={p.stress} onChange={v => set('stress', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
            </Grid>
            <div className="rounded-xl bg-slate-50 p-3 space-y-3">
              <div className="font-medium">Bisherige Ernährung <span className="text-sm font-normal text-slate-500">(wichtigster Startwert, wenn bekannt)</span></div>
              <Grid>
                <Field label="Aktuelle Kalorienaufnahme" info="Was der Klient gerade isst. Ist das Gewicht damit stabil, ist das ein guter Hinweis auf den echten Verbrauch und wird mit der Formel verglichen."><NumInput step="int" value={p.currentIntakeKcal} onChange={v => set('currentIntakeKcal', v)} unit="kcal" /></Field>
                <Field label="Wie wird getrackt?" info="Wie genau die kcal-Angabe ist. Geschätzte Mengen liegen oft deutlich unter dem, was wirklich gegessen wird [Studie]."><Select value={p.tracking} onChange={v => set('tracking', v)} options={[{ value: 'genau', label: 'Genau (abwiegen)' }, { value: 'geschaetzt', label: 'Geschätzt' }, { value: 'nicht', label: 'Gar nicht' }]} /></Field>
              </Grid>
              <Toggle checked={p.weightStable} onChange={v => set('weightStable', v)} label="Gewicht damit seit 2+ Wochen stabil" />
              <Field label="Wochen aktuell schon im Defizit" info="Wer schon lange in einer Diät ist, profitiert eher von einer Diätpause. Ab einigen Wochen zeigt die App dazu einen Hinweis [Praxis]." hint="0, wenn nicht in Diät"><NumInput step="int" value={p.weeksInDeficit} onChange={v => set('weeksInDeficit', v)} unit="Wochen" /></Field>
            </div>
            <Field label="Ernährungsform"><Segmented value={p.dietForm} onChange={v => set('dietForm', v)} options={[{ value: 'omnivor', label: 'Omnivor' }, { value: 'vegetarisch', label: 'Vegetarisch' }, { value: 'vegan', label: 'Vegan' }]} /></Field>
            <Grid>
              <Field label="Bevorzugte Mahlzeiten/Tag" info="Für die Verteilung von Protein auf die Mahlzeiten."><NumInput step="int" value={p.mealsPerDay} onChange={v => set('mealsPerDay', v)} /></Field>
              <Field label="Trainingszeit am Tag"><TextInput value={p.trainingTimeOfDay} onChange={v => set('trainingTimeOfDay', v)} placeholder="z. B. abends 18 Uhr" /></Field>
            </Grid>
            <Field label="Abneigungen"><TextInput value={p.dislikes} onChange={v => set('dislikes', v)} /></Field>
            <Field label="Allergien / Unverträglichkeiten"><TextInput value={p.allergies} onChange={v => set('allergies', v)} /></Field>
            <Field label="Alkohol"><TextInput value={p.alcohol} onChange={v => set('alcohol', v)} placeholder="z. B. 2–3 Bier am Wochenende" /></Field>
            {f && <>
              <Toggle checked={p.cycleTracking} onChange={v => set('cycleTracking', v)} label="Zyklus in Check-ins erfassen" />
              <Field label="Hormoneller Status" info="Z. B. Pille, Wechseljahre. Hilft, Gewichtsschwankungen richtig einzuordnen." hint="z. B. Pille, Spirale, Peri-/Postmenopause"><TextInput value={p.hormonalStatus} onChange={v => set('hormonalStatus', v)} /></Field>
            </>}
          </>}

          {step === 5 && <>
            {f && <Field label="Schwanger oder stillend? *" info="Bei Ja warnt die App bei jedem Defizit und plant keine harten Diäten. Ernährung in dieser Zeit mit Arzt oder Hebamme abklären."><Segmented value={p.pregnantOrBreastfeeding} onChange={v => set('pregnantOrBreastfeeding', v)} options={[{ value: false, label: "Nein" }, { value: true, label: "Ja" }]} /></Field>}
            <Field label="Essstörung in der Vorgeschichte? *" info="Bei Ja schlägt die App keine harten Diäten vor. Bei aktuellem Verdacht an Fachleute verweisen, das ist kein Fall fürs Coaching."><Segmented value={p.eatingDisorderHistory} onChange={v => set('eatingDisorderHistory', v)} options={[{ value: false, label: "Nein" }, { value: true, label: "Ja" }]} /></Field>
            <Field label="Vorerkrankungen" info="Z. B. Schilddrüse, Diabetes, Herz-Kreislauf. Die App zeigt dann einen Hinweis. Im Zweifel ärztliche Rücksprache." hint="Wenn ausgefüllt: Hinweis „ärztliche Abklärung vor Diät“"><TextArea value={p.medicalConditions} onChange={v => set('medicalConditions', v)} /></Field>
            <Field label="Gewichtsrelevante Medikamente" info="Z. B. Kortison, manche Antidepressiva, Insulin. Können Gewicht und Hunger beeinflussen, die Formeln liegen dann oft daneben. Die App zeigt einen Hinweis, verlässlicher ist der Verbrauch aus den Check-ins." hint="z. B. GLP-1 (Semaglutid), Schilddrüse, Kortison, Antidepressiva"><TextInput value={p.weightAffectingMeds} onChange={v => set('weightAffectingMeds', v)} /></Field>
            <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
              <Field label="Einwilligung des Klienten liegt vor (Datum) *" info="Gesundheitsdaten brauchen eine ausdrückliche Einwilligung (Art. 9 DSGVO). Der unterschriebene Fragebogen ist der Nachweis, gut aufbewahren." hint="Schriftliche Einwilligung zur Verarbeitung von Gesundheitsdaten (Art. 9 DSGVO).">
                <div className="flex gap-2"><TextInput type="date" value={consentDate} onChange={setConsentDate} /><Button variant="secondary" onClick={() => setConsentDate(todayIso())}>Heute</Button></div>
              </Field>
            </div>
          </>}

          {step === 6 && <GoalEditor goal={goal ? normalizeGoal(goal, goal.startWeightKg ?? p.weightKg) : undefined} onChange={setGoal} sex={p.sex} />}
        </div>
        {error && <p className="mt-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      </Card>

      <div className="flex justify-between gap-2">
        <Button variant="secondary" onClick={() => (step === 0 ? nav(-1) : go(step - 1))}>{step === 0 ? 'Abbrechen' : '← Zurück'}</Button>
        <div className="flex gap-2">
          {existing && step < STEPS.length - 1 && <Button variant="secondary" onClick={save}>Speichern</Button>}
          {step < STEPS.length - 1 ? <Button onClick={() => go(step + 1)}>Weiter →</Button> : <Button onClick={save}>Speichern</Button>}
        </div>
      </div>
    </div>
  );
}

