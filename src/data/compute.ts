import { WISHES,
  adaptiveTdee, calculateClient, ex, fmt, defaultConfig, planGoal, monthsToWeeks, weeksUntil, weekWeight, suggestAdjustment,
  segmentNutrition, type NutritionBase, type SegmentNutrition, type GoalInput, type PlanSegment, type SegmentRole,
  type ClientInput, type EngineConfig, type ClientResult, type GoalPlan, type AdaptiveResult, type AdjustmentSuggestion,
} from '../lib/engine';
import type { CheckInRecord, ClientProfile, ClientRecord, GoalSettings, PhaseRecord } from './types';
import { isCut } from '../lib/engine';
import { recentSteps, stepOption, stepPlan, stepTargetAt, type StepOption, type StepPlan } from '../lib/steps';

/** Tiefes Zusammenführen der Standard-Config mit den Abweichungen aus den Einstellungen */
export function mergeConfig(overrides?: Record<string, unknown>): EngineConfig {
  const merge = (base: unknown, over: unknown): unknown => {
    if (over === undefined) return base;
    if (Array.isArray(base) || typeof base !== 'object' || base === null) return over;
    const out: Record<string, unknown> = { ...(base as Record<string, unknown>) };
    for (const [k, v] of Object.entries((over as Record<string, unknown>) ?? {})) out[k] = merge(out[k], v);
    return out;
  };
  return merge(defaultConfig, overrides) as EngineConfig;
}

export interface CurrentState {
  weightKg: number;
  bodyFatPct?: number;
  bodyFatMethod?: ClientProfile['bodyFatMethod'];
  source: string;
}

/** Aktueller Stand: neuester Check-in schlägt Profil-Startwerte */
export function currentState(p: ClientProfile, checkIns: CheckInRecord[]): CurrentState {
  const sorted = [...checkIns].sort((a, b) => b.date.localeCompare(a.date));
  const lastW = sorted.find(c => weekWeight(c) != null);
  const lastBf = sorted.find(c => c.bodyFatPct != null);
  return {
    weightKg: lastW ? weekWeight(lastW)! : p.weightKg,
    bodyFatPct: lastBf?.bodyFatPct ?? p.bodyFatPct,
    bodyFatMethod: lastBf ? lastBf.bodyFatMethod ?? p.bodyFatMethod : p.bodyFatMethod,
    source: lastW ? `Check-in vom ${fmtDate(lastW.date)}` : 'Profil',
  };
}

export function toEngineInput(p: ClientProfile, cur: CurrentState): ClientInput {
  return {
    sex: p.sex, birthDate: p.birthDate, heightCm: p.heightCm,
    weightKg: cur.weightKg, bodyFatPct: cur.bodyFatPct, bodyFatMethod: cur.bodyFatMethod,
    circumferences: { neckCm: p.neckCm, waistCm: p.waistCm, hipCm: p.hipCm },
    activity: {
      mode: p.activityMode, pal: p.pal, stepsPerDay: p.stepsPerDay ?? 0,
      strength: { sessionsPerWeek: p.strengthSessionsPerWeek ?? 0, minutesPerSession: p.strengthMinutes ?? 0, intensity: p.strengthIntensity ?? 'mittel' },
      cardio: p.cardio ?? [], stepsIncludeCardio: p.stepsIncludeCardio,
    },
    trainingYears: p.trainingYears ?? 0,
    trainingDaysPossible: p.trainingDaysPossible, minutesPerSession: p.minutesPerSession,
    mealsPerDay: p.mealsPerDay,
    currentIntake: p.currentIntakeKcal ? { kcal: p.currentIntakeKcal, weightStable: !!p.weightStable, tracking: p.tracking ?? 'geschaetzt' } : undefined,
    weeksInDeficit: p.weeksInDeficit,
    safety: {
      pregnantOrBreastfeeding: p.pregnantOrBreastfeeding, eatingDisorderHistory: p.eatingDisorderHistory,
      medicalConditions: p.medicalConditions, weightAffectingMeds: p.weightAffectingMeds,
    },
  };
}

export interface FullResult {
  cur: CurrentState;
  input: ClientInput;
  result: ClientResult;
  adaptive: AdaptiveResult;
  activePhase?: PhaseRecord;
  suggestion: AdjustmentSuggestion | null;
  goal?: GoalPlan;
  /** kcal/Makros je Phase des Ziel-Plans */
  goalNutrition: SegmentNutrition[];
  /** Basis zum Berechnen von kcal/Makros für andere Wege */
  goalBase?: NutritionBase;
  /** Zeitraum des Ziels ist abgelaufen */
  goalExpired?: boolean;
  /** KFA für die Planung aus dem Gewichtsverlauf geschätzt (keine neue Messung seit Phasenstart) */
  planBf?: { value: number; estimated: boolean };
  /** Laufende Plan-Phase passt nicht mehr zum Plan: nächster Schritt fällig */
  phaseDue?: PhaseDue;
  /** persönliches Schritt-Ziel */
  steps: StepPlan;
  /** Ø Schritte der letzten Check-ins: ersetzt im Gesamtumsatz den Fragebogen-Wert */
  stepsFromCheckIns?: number;
  /** Abnahme zu langsam: Alternative über Schritte */
  stepOption?: StepOption;
}

export interface PhaseDue {
  /** nächste Phase laut Plan; fehlt sie, ist das Ziel erreicht */
  seg?: PlanSegment;
  nut?: SegmentNutrition;
  reason: string;
}

const ROLE_TEXT: Record<SegmentRole, string> = { aufbau: 'Aufbau', mini_cut: 'Mini-Cut', cut: 'Cut', rekomp: 'Rekomposition', diet_break: 'Diet Break' };

/** Geschätzter KFA ohne neue Messung: Fettanteil der Gewichtsänderung laut Plan */
export function estimateBf(phase: PhaseRecord, weightKg: number): number | undefined {
  if (phase.planFatFrac == null || phase.startBfPct == null || phase.startWeightKg == null) return undefined;
  const fat0 = phase.startWeightKg * phase.startBfPct / 100;
  const fat = fat0 + phase.planFatFrac * (weightKg - phase.startWeightKg);
  return Math.max(3, (fat / weightKg) * 100);
}

const weeksBetween = (a: string, b: string) => Math.max(0, (Date.parse(b) - Date.parse(a)) / (7 * 864e5));

export function computeAll(
  client: ClientRecord, checkIns: CheckInRecord[], phases: PhaseRecord[], cfg: EngineConfig, today = new Date(),
): FullResult {
  const cur = currentState(client.profile, checkIns);
  const input = toEngineInput(client.profile, cur);
  // Schritte laut Check-ins statt Fragebogen (sobald vorhanden): der Gesamtumsatz rechnet mit dem, was wirklich gelaufen wird
  const stepsFromCheckIns = input.activity.mode === 'detailliert' ? recentSteps(checkIns) : undefined;
  if (stepsFromCheckIns != null) input.activity = { ...input.activity, stepsPerDay: Math.round(stepsFromCheckIns) };
  const steps = stepPlan(client.profile, phases, cfg);
  const base = calculateClient(input, today, cfg);
  const activePhase = phases.filter(p => !p.endDate).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const manual = client.profile.tdeeManualKcal;
  const prior = manual
    ? ex('Gesamtumsatz (TDEE)', manual, 'kcal', `Manuell festgelegt${client.profile.tdeeManualNote ? ` (${client.profile.tdeeManualNote})` : ''}. Ersetzt den Formelwert von ${fmt(base.tdeeDetail.main.value)} kcal als Startwert; die Check-ins passen ihn weiter an.`)
    : undefined;
  const adaptive = adaptiveTdee(checkIns, prior?.value ?? base.tdeeDetail.main.value, { phaseStart: activePhase?.startDate, priorLabel: prior ? 'manueller Wert' : undefined, weightKg: input.weightKg, heightCm: input.heightCm }, cfg);
  const result = adaptive.available ? calculateClient(input, today, cfg, adaptive.tdee) : prior ? calculateClient(input, today, cfg, prior) : base;
  let suggestion: AdjustmentSuggestion | null = null;
  if (activePhase) {
    suggestion = suggestAdjustment({
      phase: activePhase.phase, targetRatePct: activePhase.targetRatePct, currentFatG: activePhase.fatG,
      fatMinG: cfg.fat.minPerKg[input.sex] * result.referenceWeight.value,
      checkIns, phaseStart: activePhase.startDate,
    }, cfg);
    // Bereits umgesetzte Anpassung seit dem letzten Check-in nicht erneut vorschlagen
    const lastCi = [...checkIns].sort((a, b) => b.date.localeCompare(a.date))[0];
    const lastAdj = activePhase.adjustments[activePhase.adjustments.length - 1];
    if (suggestion && lastAdj && lastCi && lastAdj.date >= lastCi.date && suggestion.kcalChange !== 0) suggestion = null;
  }
  let goal: GoalPlan | undefined;
  let goalNutrition: SegmentNutrition[] = [];
  let goalBase: NutritionBase | undefined;
  let goalExpired = false;
  let planBf: FullResult['planBf'];
  let phaseDue: PhaseDue | undefined;
  const g = client.goal ? normalizeGoal(client.goal) : undefined;
  if (g && g.directions?.length) {
    const todayIso = today.toISOString().slice(0, 10);
    const elapsed = g.startedAt ? weeksBetween(g.startedAt, todayIso) : 0;
    const weeks = g.mode === 'asap' ? undefined
      : g.mode === 'datum' && g.eventDate ? weeksUntil(todayIso, g.eventDate) : monthsToWeeks(g.months ?? 6) - elapsed;
    const horizonWeeks = cfg.plan.horizonWeeks - elapsed;
    // laufende Plan-Phase: KFA ohne neue Messung aus dem Gewichtsverlauf schätzen
    const planPhase = activePhase?.planRole ? activePhase : undefined;
    let bfForPlan = input.bodyFatPct;
    if (planPhase) {
      const measuredSince = checkIns.some(c => c.bodyFatPct != null && c.date >= planPhase.startDate);
      const est = measuredSince ? undefined : estimateBf(planPhase, input.weightKg);
      if (est != null) bfForPlan = est;
      if (bfForPlan != null) planBf = { value: bfForPlan, estimated: est != null };
    }
    const deficitRole = planPhase && (planPhase.planRole === 'cut' || planPhase.planRole === 'mini_cut');
    if (weeks == null || weeks > 0.5) {
      goal = planGoal({
        sex: input.sex, age: result.age, heightCm: input.heightCm, weightKg: input.weightKg, bodyFatPct: bfForPlan,
        trainingYears: input.trainingYears,
        noHardCut: !!(client.profile.eatingDisorderHistory || client.profile.pregnantOrBreastfeeding),
        activeRole: planPhase?.planRole,
        weeksInDeficit: deficitRole ? Math.floor(weeksBetween(planPhase!.startDate, todayIso)) : 0,
      }, { ...progressAdjusted(toGoalInput(g, weeks), g, input.weightKg, bfForPlan), horizonWeeks: Math.max(1, horizonWeeks) }, cfg);
      // offener Zeitraum (12 Monate) seit Planstart abgelaufen
      if (goal.horizon && g.mode === 'asap' && horizonWeeks <= 0.5) { goal = undefined; goalExpired = true; }
    }
    if (goal) {
      const base: NutritionBase = {
        tdee: result.tdee.value, startWeightKg: input.weightKg, sex: input.sex, heightCm: input.heightCm, bfKnown: !goal.bfEstimated,
        strengthKcalPerSession: result.tdeeDetail.strengthKcalPerSession,
        strengthSessionsPerWeek: input.activity.strength.sessionsPerWeek, strengthMinutes: input.activity.strength.minutesPerSession,
        mealsPerDay: input.mealsPerDay,
      };
      goalNutrition = goal.timeline.map(seg => segmentNutrition(seg, base, cfg));
      goalBase = base;
      // Phasenwechsel fällig? Nur für Phasen, die aus dem Plan gestartet wurden
      if (planPhase) {
        const seg = goal.timeline[0], nut = goalNutrition[0];
        const bfTxt = planBf ? `KFA ${planBf.estimated ? 'geschätzt ' : ''}${fmt(planBf.value, 1)} %` : '';
        if (!seg || !nut) phaseDue = { reason: `Ziel erreicht (${fmt(input.weightKg, 1)} kg${bfTxt ? `, ${bfTxt}` : ''}).` };
        else if (nut.phaseId !== planPhase.phase) {
          const why = seg.label === 'Abschluss-Cut' && planPhase.planLabel !== 'Abschluss-Cut'
            ? `Zeit für den Abschluss-Cut, damit der Endpunkt${goal.endTarget?.bfPct != null ? ` (${fmt(goal.endTarget.bfPct)} % KFA)` : goal.endTarget?.weightKg != null ? ` (${fmt(goal.endTarget.weightKg, 1)} kg)` : ''} rechtzeitig erreicht ist`
            : seg.role !== planPhase.planRole
            ? planPhase.planRole === 'aufbau' && seg.role === 'mini_cut' ? `KFA-Obergrenze erreicht (${bfTxt})`
              : planPhase.planRole === 'mini_cut' ? `Mini-Cut fertig (${bfTxt})`
                : planPhase.planRole === 'cut' ? `Abnehm-Ziel erreicht (${bfTxt || `${fmt(input.weightKg, 1)} kg`})`
                  : seg.role === 'diet_break' ? `${cfg.plan.dietBreak.afterWeeks} Wochen Defizit: Diet Break (Wunsch)`
                    : `${ROLE_TEXT[planPhase.planRole!]} abgeschlossen`
            : `Tempo passt sich an (${bfTxt || 'aktueller Stand'})`;
          phaseDue = { seg, nut, reason: why };
        }
      }
    }
    else if (!goalExpired) goalExpired = true;
  }
  // fälliger Phasenwechsel ersetzt die kcal-Anpassung der alten Phase
  if (phaseDue) suggestion = null;
  let stepOpt: StepOption | undefined;
  if (suggestion && activePhase && isCut(activePhase.phase) && suggestion.kcalChange < 0) {
    const lastCi = [...checkIns].sort((a, b) => b.date.localeCompare(a.date))[0];
    stepOpt = stepOption({
      kcalChange: suggestion.kcalChange, avgSteps: recentSteps(checkIns),
      target: stepTargetAt(steps, lastCi?.date ?? today.toISOString().slice(0, 10), cfg),
      weightKg: input.weightKg, heightCm: input.heightCm,
    }, cfg);
  }
  return { cur, input, result, adaptive, activePhase, suggestion, goal, goalNutrition, goalBase, goalExpired, planBf, phaseDue, steps, stepsFromCheckIns, stepOption: stepOpt };
}

/** Altes Zielformat in das neue übersetzen */
export function normalizeGoal(goal: GoalSettings): GoalSettings {
  // entfernte Wünsche (z. B. früheres „muskelerhalt“) still herausfiltern
  const known = new Set<string>(WISHES.map(w => w.id));
  const g: GoalSettings = goal.wishes?.some(w => !known.has(w)) ? { ...goal, wishes: goal.wishes.filter(w => known.has(w)) } : goal;
  if (g.directions) return g;
  const n: GoalSettings = { mode: g.mode, months: g.months, eventDate: g.eventDate, eventName: g.eventName, wishes: g.wishes };
  if (g.type === 'muskel') return { ...n, directions: ['muskel'], muscleMode: 'kg', muscleKg: g.amountKg };
  if (g.type === 'gewicht_zu') return { ...n, directions: ['zunehmen'], gainMode: 'kg', gainKg: g.amountKg };
  if (g.type === 'kfa') return { ...n, directions: ['abnehmen'], lossMode: 'kfa', targetBfPct: g.targetBfPct };
  if (g.type === 'gewicht_ab') return { ...n, directions: ['abnehmen'], lossMode: 'kg', lossKg: g.amountKg };
  return { ...n, directions: [] };
}

/**
 * Laufender Plan: Ziele in kg zählen ab dem Planstart. Bereits Erreichtes wird abgezogen
 * (Muskeln über die Änderung der fettfreien Masse), sonst finge der Plan bei jedem Check-in von vorn an.
 */
export function progressAdjusted(gi: GoalInput, g: GoalSettings, weightKg: number, bfPct?: number): GoalInput {
  if (!g.startedAt || g.startWeightKg == null) return gi;
  const DONE = 0.01; // „erreicht“: winziger Rest, damit das Ziel als Zahl bestehen bleibt
  const out: GoalInput = { ...gi };
  if (gi.muscle?.kg != null && g.startBfPct != null && bfPct != null) {
    const gained = weightKg * (1 - bfPct / 100) - g.startWeightKg * (1 - g.startBfPct / 100);
    out.muscle = { kg: Math.max(DONE, gi.muscle.kg - Math.max(0, gained)) };
  }
  if (gi.gain?.kg != null) out.gain = { kg: Math.max(DONE, g.startWeightKg + gi.gain.kg - weightKg) };
  if (gi.loss?.kg != null) out.loss = { kg: Math.max(DONE, weightKg - (g.startWeightKg - gi.loss.kg)) };
  return out;
}

export function toGoalInput(g: GoalSettings, weeks?: number): GoalInput {
  const d = new Set(g.directions ?? []);
  return {
    weeks,
    muscle: d.has('muskel') ? { kg: g.muscleMode === 'kg' ? g.muscleKg : undefined } : undefined,
    gain: d.has('zunehmen') ? { kg: g.gainMode === 'kg' ? g.gainKg : undefined } : undefined,
    loss: d.has('abnehmen')
      ? g.lossMode === 'kg' ? { kg: g.lossKg } : g.lossMode === 'kfa' ? { bfPct: g.targetBfPct } : {}
      : undefined,
    wishes: g.wishes,
    strategy: g.strategy,
    end: (d.has('muskel') || d.has('zunehmen')) && g.endMode === 'kfa' && g.endBfPct ? { bfPct: g.endBfPct }
      : (d.has('muskel') || d.has('zunehmen')) && g.endMode === 'kg' && g.endWeightKg ? { weightKg: g.endWeightKg } : undefined,
  };
}

export const fmtDate = (iso: string) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};
