import { useMemo, useState } from 'react';
import { db, saveClient, todayIso } from '../../data/db';
import { fmtDate } from '../../data/compute';
import { phaseConfig } from '../../lib/engine';
import { checkInSchedule, addDays } from '../../lib/coaching';
import { stepTargetAt } from '../../lib/steps';
import { DEFAULT_REPS, usesHevy } from '../../lib/training';
import { buildStartPlan, type StartPlanInput } from '../../lib/startPlan';
import { Card, Field, TextArea, TextInput, Toggle, kcal, n0 } from '../../ui/kit';
import { PdfShareButton } from '../../ui/PdfShare';
import { useSettings } from '../../ui/hooks';
import { goalLabel } from './GoalTab';
import type { TabProps } from './shared';

const INFO = 'Eine PDF für den Klienten zum Start, bevor die Check-ins losgehen. Teil 1: Ziel, geplanter Ablauf der Phasen und wie das Coaching läuft (Check-in-Tag, wiegen, tracken, messen). Teil 2: die Ziele bis zum ersten Check-in (kcal, Makros, Schritte, Training) und ein paar Grundregeln. Nicht drin: Formeln, Grund- und Gesamtumsatz, Erhaltungskalorien, Prognose-Kurven.';

/** Start-Fahrplan erstellen und teilen */
export function StartPlanCard({ client, full, cfg, checkIns, workouts }: Pick<TabProps, 'client' | 'full' | 'cfg' | 'checkIns' | 'workouts'>) {
  const settings = useSettings();
  const today = todayIso();
  const schedule = checkInSchedule(client, checkIns, today);
  const [date, setDate] = useState(schedule.nextDue > today ? schedule.nextDue : addDays(schedule.nextDue, 7));
  const [note, setNote] = useState('');
  const hevy = usesHevy(client.profile, workouts);
  const setHevy = async (v: boolean) => {
    const fresh = await db.clients.get(client.id);
    if (fresh) await saveClient({ ...fresh, profile: { ...fresh.profile, trainingTracking: v ? 'hevy' : 'bogen' } });
  };
  const a = full.activePhase;
  const seg = full.goal?.timeline[0], nut = full.goalNutrition[0];

  const input = useMemo((): StartPlanInput | undefined => {
    const pr = a ? full.result.phases[a.phase] : undefined;
    const macros = a ? pr?.macros : nut?.macros;
    const first: StartPlanInput['first'] | undefined = a ? {
      role: a.planRole, label: a.planLabel ?? phaseConfig(a.phase, cfg).label,
      kcal: a.kcal, proteinG: a.proteinG, fatG: a.fatG, carbsG: a.carbsG, ratePct: a.targetRatePct, weightKg: full.cur.weightKg,
    } : seg && nut ? {
      role: seg.role, label: seg.label,
      kcal: nut.kcal, proteinG: nut.macros.protein.value, fatG: nut.macros.fat.value, carbsG: nut.macros.carbs.value, ratePct: seg.ratePct, weightKg: full.cur.weightKg,
    } : undefined;
    if (!first) return undefined;
    if (macros) {
      first.fiberG = macros.fiber.value;
      first.waterL = [macros.waterRestDay.value, macros.waterTrainingDay.value];
      first.meals = macros.perMeal?.meals ?? client.profile.mealsPerDay;
    }
    return {
      clientName: client.name, goalText: client.goal ? goalLabel(client.goal) : undefined,
      // Phasen-Ablauf nur, wenn die laufende Phase aus dem Plan stammt (sonst passt der Plan nicht zur Phase)
      plan: !a || a.planRole ? full.goal : undefined,
      today, first,
      steps: { first: stepTargetAt(full.steps, date, cfg), goal: full.steps.goal },
      sessions: client.profile.strengthSessionsPerWeek || undefined,
      reps: [client.training?.repMin ?? DEFAULT_REPS[0], client.training?.repMax ?? DEFAULT_REPS[1]],
      checkInDate: date, hevy, cycle: client.profile.sex === 'f' && !!client.profile.cycleTracking, note,
    };
  }, [a, seg, nut, full, cfg, client, today, date, hevy, note]);
  const content = useMemo(() => input && buildStartPlan(input), [input]);

  const make = async () => {
    const { generateStartPlanPdf, startPlanFileName } = await import('../../lib/startPlanPdf');
    const bytes = await generateStartPlanPdf(content!, { coachName: settings?.coachName, today, logo: settings?.logoDataUrl });
    return { bytes, fileName: startPlanFileName(client.name), title: 'Start-Fahrplan' };
  };
  const onShared = async () => {
    const fresh = await db.clients.get(client.id);
    if (fresh) await saveClient({ ...fresh, startPlanSentAt: today });
  };

  return (
    <Card title="📄 Start-Fahrplan für den Klienten" info={INFO}>
      {!content ? (
        <p className="text-sm text-slate-600">Erst unter „Plan“ ein Ziel festlegen und den Plan starten (oder eine Phase starten). Dann steht hier der Fahrplan bereit.</p>
      ) : (
        <div className="space-y-3">
          {!a && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">⚠️ Der Plan ist noch nicht gestartet. Die Zahlen sind die der ersten Phase des empfohlenen Wegs. Besser erst „Plan starten“, dann senden.</p>}
          {full.phaseDue && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-800">⚠️ Laut Plan ist ein Phasenwechsel fällig. Erst wechseln, dann senden.</p>}
          {client.startPlanSentAt && <p className="text-xs text-slate-500">Zuletzt gesendet am {fmtDate(client.startPlanSentAt)}.</p>}
          <div className="rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <div className="font-medium">Vorschau: das steht drin</div>
            {content.goalText && <p className="mt-1">Ziel: {content.goalText}{content.endDate ? ` · bis ca. ${fmtDate(content.endDate)}` : ''}</p>}
            {content.phases.length > 0 && <p className="mt-1">Weg: {content.phases.map(p => `${p.name} (${p.weeks} Wo.)`).join(' → ')}</p>}
            <p className="mt-1">Ablauf: {content.howTo.map(h => h.title).join(' · ')}</p>
            <p className="tabular mt-1">Bis zum ersten Check-in ({content.phaseName}): {kcal(input!.first.kcal)} kcal · P {n0(input!.first.proteinG)} g · F {n0(input!.first.fatG)} g · KH {n0(input!.first.carbsG)} g · mind. {n0(input!.steps.first)} Schritte{input!.sessions ? ` · ${input!.sessions}× Kraft` : ''}</p>
          </div>
          <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
            <Field label="Erster Check-in am" info="Ab hier gilt der wöchentliche Rhythmus. Der Wochentag steht im Fahrplan als Check-in-Tag. Den Rhythmus änderst du im Tab Check-in.">
              <TextInput type="date" value={date} onChange={setDate} />
            </Field>
            <Field label="Notiz für den Klienten (optional)" info="Steht im Fahrplan unten unter „Von mir für dich“, mit deinem Namen.">
              <TextArea value={note} onChange={setNote} placeholder="z. B. Schön, dass du dabei bist! Bei Fragen schreib mir jederzeit." />
            </Field>
          </div>
          <Toggle checked={hevy} onChange={v => void setHevy(v)} label="Training wird in Hevy getrackt (gilt auch für die Wochen-Bögen)" />
          <PdfShareButton key={JSON.stringify([date, note, hevy])} disabled={!date} label="📄 PDF erstellen" make={make} onShared={onShared} />
        </div>
      )}
    </Card>
  );
}
