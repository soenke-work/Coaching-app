import { useEffect, useState, type ReactNode } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { db, newId, now, saveClient, todayIso } from '../data/db';
import type { ClientProfile, ClientRecord, GoalSettings } from '../data/types';
import { navyBodyFat, navyMeasureGuide, fatFreeMass, ageAt, type CardioType, type BfMethod } from '../lib/engine';
import { Button, Card, Field, NumInput, Segmented, Select, TextArea, TextInput, Toggle, cx, n1 } from '../ui/kit';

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
      name: name.trim(), consentDate, profile: p as ClientProfile, goal, notes: existing?.notes,
    };
    await saveClient(rec);
    nav(`/klient/${rec.id}`, { replace: true });
  };

  const navy = (() => {
    try {
      if (p.sex && p.heightCm && p.neckCm && p.waistCm && (p.sex === 'm' || p.hipCm)) return navyBodyFat(p.sex, p.heightCm, p.neckCm, p.waistCm, p.hipCm);
    } catch { /* ungültig */ }
    return undefined;
  })();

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

      <Card>
        <div className="space-y-4">
          {step === 0 && <>
            <Field label="Name oder Kürzel *"><TextInput value={name} onChange={setName} /></Field>
            <Field label="Geschlecht *"><Segmented value={p.sex} onChange={v => set('sex', v)} options={[{ value: 'm', label: 'Männlich' }, { value: 'f', label: 'Weiblich' }]} /></Field>
            <Grid>
              <Field label="Geburtsdatum *" hint={p.birthDate ? `${ageAt(p.birthDate, new Date())} Jahre` : undefined}>
                <TextInput type="date" value={p.birthDate} onChange={v => set('birthDate', v)} />
              </Field>
              <Field label="Größe *"><NumInput value={p.heightCm} onChange={v => set('heightCm', v!)} unit="cm" /></Field>
              <Field label="Gewicht *" hint="Möglichst morgens nüchtern"><NumInput value={p.weightKg} onChange={v => set('weightKg', v!)} unit="kg" /></Field>
            </Grid>
          </>}

          {step === 1 && <>
            <p className="text-sm text-slate-500">Optional, aber wichtig für Genauigkeit: Mit KFA werden Grundumsatz (Cunningham), Protein und Erfahrungsstufe deutlich genauer.</p>
            <Grid>
              <Field label="Körperfett (KFA)"><NumInput value={p.bodyFatPct} onChange={v => set('bodyFatPct', v)} unit="%" /></Field>
              <Field label="Messmethode"><Select value={p.bodyFatMethod} onChange={v => set('bodyFatMethod', v)} options={bfMethodOptions} /></Field>
            </Grid>
            {p.bodyFatPct != null && p.weightKg && <p className="text-sm text-slate-600">Fettfreie Masse: <b>{n1(fatFreeMass(p.weightKg, p.bodyFatPct))} kg</b></p>}
            <div className="rounded-xl bg-slate-50 p-3">
              <div className="mb-2 font-medium">Umfänge &amp; Navy-Rechner</div>
              {p.sex && <p className="mb-3 text-xs text-slate-500">{navyMeasureGuide[p.sex]}</p>}
              <Grid>
                <Field label="Hals"><NumInput value={p.neckCm} onChange={v => set('neckCm', v)} unit="cm" /></Field>
                <Field label={f ? 'Taille (schmalste Stelle)' : 'Bauch (Nabelhöhe)'}><NumInput value={p.waistCm} onChange={v => set('waistCm', v)} unit="cm" /></Field>
                {f && <Field label="Hüfte (breiteste Stelle)"><NumInput value={p.hipCm} onChange={v => set('hipCm', v)} unit="cm" /></Field>}
              </Grid>
              {navy != null && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card p-2 ring-1 ring-slate-200">
                  <span className="text-sm">Navy-KFA: <b>{n1(navy)} %</b></span>
                  <Button small variant="secondary" onClick={() => { set('bodyFatPct', Math.round(navy * 10) / 10); set('bodyFatMethod', 'navy'); }}>Übernehmen</Button>
                </div>
              )}
              <div className="mt-3 grid gap-4 sm:grid-cols-3">
                {!f && <Field label="Hüfte"><NumInput value={p.hipCm} onChange={v => set('hipCm', v)} unit="cm" /></Field>}
                <Field label="Brust"><NumInput value={p.chestCm} onChange={v => set('chestCm', v)} unit="cm" /></Field>
                <Field label="Arm"><NumInput value={p.armCm} onChange={v => set('armCm', v)} unit="cm" /></Field>
                <Field label="Oberschenkel"><NumInput value={p.thighCm} onChange={v => set('thighCm', v)} unit="cm" /></Field>
              </div>
            </div>
          </>}

          {step === 2 && <>
            <Field label="Art der Angabe">
              <Segmented value={p.activityMode} onChange={v => set('activityMode', v)} options={[{ value: 'detailliert', label: 'Aufgeschlüsselt (genauer)' }, { value: 'pal', label: 'PAL-Faktor' }]} />
            </Field>
            {p.activityMode === 'pal' ? (
              <Field label="PAL-Faktor *" hint="Pauschal inkl. Training und Alltag">
                <Select value={p.pal != null ? String(p.pal) : undefined} onChange={v => set('pal', parseFloat(v))} options={palOptions} />
              </Field>
            ) : <>
              <Field label="Ø Schritte pro Tag *" hint="Aus Handy/Uhr, Wochenschnitt"><NumInput step="int" value={p.stepsPerDay} onChange={v => set('stepsPerDay', v!)} unit="Schritte" /></Field>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="mb-2 font-medium">Krafttraining</div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Einheiten/Woche"><NumInput step="int" value={p.strengthSessionsPerWeek} onChange={v => set('strengthSessionsPerWeek', v ?? 0)} /></Field>
                  <Field label="Dauer"><NumInput step="int" value={p.strengthMinutes} onChange={v => set('strengthMinutes', v ?? 0)} unit="min" /></Field>
                  <Field label="Intensität"><Select value={p.strengthIntensity} onChange={v => set('strengthIntensity', v)} options={[{ value: 'leicht', label: 'Leicht' }, { value: 'mittel', label: 'Mittel' }, { value: 'hart', label: 'Hart' }]} /></Field>
                </div>
              </div>
              <div className="rounded-xl bg-slate-50 p-3">
                <div className="mb-2 flex items-center justify-between font-medium">Cardio
                  <Button small variant="ghost" onClick={() => set('cardio', [...(p.cardio ?? []), { type: 'gehen_steigung', minutesPerSession: 30, sessionsPerWeek: 2 }])}>+ hinzufügen</Button>
                </div>
                {(p.cardio ?? []).length === 0 && <p className="text-sm text-slate-500">Kein Cardio.</p>}
                {(p.cardio ?? []).map((c, i) => (
                  <div key={i} className="mb-3 grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
                    <Field label="Art" className="col-span-2 sm:col-span-1"><Select value={c.type} onChange={v => set('cardio', p.cardio!.map((x, j) => j === i ? { ...x, type: v } : x))} options={cardioOptions} /></Field>
                    <Field label="Min."><NumInput step="int" value={c.minutesPerSession} onChange={v => set('cardio', p.cardio!.map((x, j) => j === i ? { ...x, minutesPerSession: v ?? 0 } : x))} /></Field>
                    <Field label="×/Woche"><NumInput step="int" value={c.sessionsPerWeek} onChange={v => set('cardio', p.cardio!.map((x, j) => j === i ? { ...x, sessionsPerWeek: v ?? 0 } : x))} /></Field>
                    <Button small variant="ghost" onClick={() => set('cardio', p.cardio!.filter((_, j) => j !== i))}>✕</Button>
                  </div>
                ))}
                {(p.cardio ?? []).some(c => c.type === 'gehen_steigung' || c.type === 'laufen') &&
                  <Toggle checked={p.stepsIncludeCardio} onChange={v => set('stepsIncludeCardio', v)} label="Schrittzahl enthält das Geh-/Lauf-Cardio schon (nicht doppelt zählen)" />}
              </div>
            </>}
          </>}

          {step === 3 && <>
            <Field label="Jahre konsequentes Training *" hint="0 = Neueinsteiger. Mit KFA wird die Stufe zusätzlich über den Abstand zum natürlichen Limit bestimmt.">
              <NumInput value={p.trainingYears} onChange={v => set('trainingYears', v!)} unit="Jahre" />
            </Field>
            <Grid>
              <Field label="Mögliche Trainingstage/Woche"><NumInput step="int" value={p.trainingDaysPossible} onChange={v => set('trainingDaysPossible', v)} /></Field>
              <Field label="Zeit pro Einheit"><NumInput step="int" value={p.minutesPerSession} onChange={v => set('minutesPerSession', v)} unit="min" /></Field>
            </Grid>
            <Field label="Equipment"><Segmented value={p.equipment} onChange={v => set('equipment', v)} options={[{ value: 'studio', label: 'Studio' }, { value: 'home', label: 'Home Gym' }, { value: 'beides', label: 'Beides' }]} /></Field>
            <Field label="Schwachstellen / Priorität-Muskelgruppen"><TextArea value={p.weakPoints} onChange={v => set('weakPoints', v)} /></Field>
            <Field label="Verletzungen / Einschränkungen"><TextArea value={p.injuries} onChange={v => set('injuries', v)} /></Field>
          </>}

          {step === 4 && <>
            <Grid>
              <Field label="Schlaf pro Nacht"><NumInput value={p.sleepHours} onChange={v => set('sleepHours', v)} unit="Std." /></Field>
              <Field label="Stresslevel"><Segmented value={p.stress} onChange={v => set('stress', v)} options={[1, 2, 3, 4, 5].map(x => ({ value: x, label: String(x) }))} /></Field>
            </Grid>
            <div className="rounded-xl bg-slate-50 p-3 space-y-3">
              <div className="font-medium">Bisherige Ernährung <span className="text-sm font-normal text-slate-500">(wichtigster Startwert, wenn bekannt)</span></div>
              <Grid>
                <Field label="Aktuelle Kalorienaufnahme"><NumInput step="int" value={p.currentIntakeKcal} onChange={v => set('currentIntakeKcal', v)} unit="kcal" /></Field>
                <Field label="Wie wird getrackt?"><Select value={p.tracking} onChange={v => set('tracking', v)} options={[{ value: 'genau', label: 'Genau (abwiegen)' }, { value: 'geschaetzt', label: 'Geschätzt' }, { value: 'nicht', label: 'Gar nicht' }]} /></Field>
              </Grid>
              <Toggle checked={p.weightStable} onChange={v => set('weightStable', v)} label="Gewicht damit seit 2+ Wochen stabil" />
              <Field label="Wochen aktuell schon im Defizit" hint="0, wenn nicht in Diät"><NumInput step="int" value={p.weeksInDeficit} onChange={v => set('weeksInDeficit', v)} unit="Wochen" /></Field>
            </div>
            <Field label="Ernährungsform"><Segmented value={p.dietForm} onChange={v => set('dietForm', v)} options={[{ value: 'omnivor', label: 'Omnivor' }, { value: 'vegetarisch', label: 'Vegetarisch' }, { value: 'vegan', label: 'Vegan' }]} /></Field>
            <Grid>
              <Field label="Bevorzugte Mahlzeiten/Tag"><NumInput step="int" value={p.mealsPerDay} onChange={v => set('mealsPerDay', v)} /></Field>
              <Field label="Trainingszeit am Tag"><TextInput value={p.trainingTimeOfDay} onChange={v => set('trainingTimeOfDay', v)} placeholder="z. B. abends 18 Uhr" /></Field>
            </Grid>
            <Field label="Abneigungen"><TextInput value={p.dislikes} onChange={v => set('dislikes', v)} /></Field>
            <Field label="Allergien / Unverträglichkeiten"><TextInput value={p.allergies} onChange={v => set('allergies', v)} /></Field>
            <Field label="Alkohol"><TextInput value={p.alcohol} onChange={v => set('alcohol', v)} placeholder="z. B. 2–3 Bier am Wochenende" /></Field>
            {f && <>
              <Toggle checked={p.cycleTracking} onChange={v => set('cycleTracking', v)} label="Zyklus in Check-ins erfassen" />
              <Field label="Hormoneller Status" hint="z. B. Pille, Spirale, Peri-/Postmenopause"><TextInput value={p.hormonalStatus} onChange={v => set('hormonalStatus', v)} /></Field>
            </>}
          </>}

          {step === 5 && <>
            {f && <Field label="Schwanger oder stillend? *"><Segmented value={p.pregnantOrBreastfeeding} onChange={v => set('pregnantOrBreastfeeding', v)} options={[{ value: false, label: "Nein" }, { value: true, label: "Ja" }]} /></Field>}
            <Field label="Essstörung in der Vorgeschichte? *"><Segmented value={p.eatingDisorderHistory} onChange={v => set('eatingDisorderHistory', v)} options={[{ value: false, label: "Nein" }, { value: true, label: "Ja" }]} /></Field>
            <Field label="Vorerkrankungen" hint="Wenn ausgefüllt: Hinweis „ärztliche Abklärung vor Diät“"><TextArea value={p.medicalConditions} onChange={v => set('medicalConditions', v)} /></Field>
            <Field label="Gewichtsrelevante Medikamente" hint="z. B. GLP-1 (Semaglutid), Schilddrüse, Kortison, Antidepressiva"><TextInput value={p.weightAffectingMeds} onChange={v => set('weightAffectingMeds', v)} /></Field>
            <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200">
              <Field label="Einwilligung des Klienten liegt vor (Datum) *" hint="Schriftliche Einwilligung zur Verarbeitung von Gesundheitsdaten (Art. 9 DSGVO).">
                <div className="flex gap-2"><TextInput type="date" value={consentDate} onChange={setConsentDate} /><Button variant="secondary" onClick={() => setConsentDate(todayIso())}>Heute</Button></div>
              </Field>
            </div>
          </>}

          {step === 6 && <GoalEditor goal={goal} onChange={setGoal} sex={p.sex} />}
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

export function GoalEditor({ goal, onChange, sex }: { goal?: GoalSettings; onChange: (g?: GoalSettings) => void; sex?: 'm' | 'f' }) {
  const g = goal;
  const up = (patch: Partial<GoalSettings>) => onChange({ type: 'gewicht_ab', mode: 'monate', months: 6, ...g, ...patch } as GoalSettings);
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-500">Optional. Der Ziel-Planer prüft, ob das Ziel realistisch ist, und schlägt eine Phasenabfolge vor.{sex ? '' : ''}</p>
      <Field label="Ziel">
        <Segmented value={g?.type} onChange={v => up({ type: v })} options={[
          { value: 'gewicht_ab', label: 'Abnehmen' }, { value: 'kfa', label: 'Ziel-KFA' },
          { value: 'muskel', label: 'Muskeln aufbauen' }, { value: 'gewicht_zu', label: 'Zunehmen' },
        ]} />
      </Field>
      {g && <>
        {g.type === 'kfa'
          ? <Field label="Ziel-KFA"><NumInput value={g.targetBfPct} onChange={v => up({ targetBfPct: v })} unit="%" /></Field>
          : <Field label={g.type === 'muskel' ? 'Muskelzuwachs' : g.type === 'gewicht_zu' ? 'Gewichtszunahme' : 'Gewichtsabnahme'}><NumInput value={g.amountKg} onChange={v => up({ amountKg: v })} unit="kg" /></Field>}
        <Field label="Zeitraum">
          <Segmented value={g.mode} onChange={v => up({ mode: v })} options={[{ value: 'asap', label: 'So schnell wie möglich' }, { value: 'monate', label: 'In X Monaten' }, { value: 'datum', label: 'Bis Datum (Event)' }]} />
        </Field>
        {g.mode === 'asap'
          ? <p className="text-sm text-slate-500">Die App sucht den schnellsten sinnvollen Weg (Muskel-Prio: so wenig Fett wie möglich) und berechnet die Dauer.</p>
          : g.mode === 'monate'
          ? <Field label="Monate"><NumInput value={g.months} onChange={v => up({ months: v })} unit="Monate" /></Field>
          : <Grid>
            <Field label="Datum"><TextInput type="date" value={g.eventDate} onChange={v => up({ eventDate: v })} /></Field>
            <Field label="Anlass"><TextInput value={g.eventName} onChange={v => up({ eventName: v })} placeholder="z. B. Urlaub, Shooting" /></Field>
          </Grid>}
        <Button variant="ghost" small onClick={() => onChange(undefined)}>Ziel entfernen</Button>
      </>}
    </div>
  );
}
