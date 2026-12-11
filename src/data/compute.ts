import { WISHES,
  adaptiveTdee, calculateClient, ex, fmt, defaultConfig, planGoal, monthsToWeeks, weeksUntil, weekWeight, suggestAdjustment,
  segmentNutrition, type NutritionBase, type SegmentNutrition, type GoalInput,
  type ClientInput, type EngineConfig, type ClientResult, type GoalPlan, type AdaptiveResult, type AdjustmentSuggestion,
} from '../lib/engine';
import type { CheckInRecord, ClientProfile, ClientRecord, GoalSettings, PhaseRecord } from './types';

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
}

export function computeAll(
  client: ClientRecord, checkIns: CheckInRecord[], phases: PhaseRecord[], cfg: EngineConfig, today = new Date(),
): FullResult {
  const cur = currentState(client.profile, checkIns);
  const input = toEngineInput(client.profile, cur);
  const base = calculateClient(input, today, cfg);
  const activePhase = phases.filter(p => !p.endDate).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const manual = client.profile.tdeeManualKcal;
  const prior = manual
    ? ex('Gesamtumsatz (TDEE)', manual, 'kcal', `Manuell festgelegt${client.profile.tdeeManualNote ? ` (${client.profile.tdeeManualNote})` : ''}. Ersetzt den Formelwert von ${fmt(base.tdeeDetail.main.value)} kcal als Startwert; die Check-ins passen ihn weiter an.`)
    : undefined;
  const adaptive = adaptiveTdee(checkIns, prior?.value ?? base.tdeeDetail.main.value, { phaseStart: activePhase?.startDate, priorLabel: prior ? 'manueller Wert' : undefined }, cfg);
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
  const g = client.goal ? normalizeGoal(client.goal) : undefined;
  if (g && g.directions?.length) {
    const weeks = g.mode === 'asap' ? undefined
      : g.mode === 'datum' && g.eventDate ? weeksUntil(today.toISOString().slice(0, 10), g.eventDate) : monthsToWeeks(g.months ?? 6);
    if (weeks == null || weeks > 0) {
      goal = planGoal({
        sex: input.sex, age: result.age, heightCm: input.heightCm, weightKg: input.weightKg, bodyFatPct: input.bodyFatPct,
        trainingYears: input.trainingYears,
        noHardCut: !!(client.profile.eatingDisorderHistory || client.profile.pregnantOrBreastfeeding),
      }, toGoalInput(g, weeks), cfg);
      const base: NutritionBase = {
        tdee: result.tdee.value, startWeightKg: input.weightKg, sex: input.sex, heightCm: input.heightCm, bfKnown: !goal.bfEstimated,
        strengthKcalPerSession: result.tdeeDetail.strengthKcalPerSession,
        strengthSessionsPerWeek: input.activity.strength.sessionsPerWeek, strengthMinutes: input.activity.strength.minutesPerSession,
        mealsPerDay: input.mealsPerDay,
      };
      goalNutrition = goal.timeline.map(seg => segmentNutrition(seg, base, cfg));
    }
  }
  return { cur, input, result, adaptive, activePhase, suggestion, goal, goalNutrition };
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
  };
}

export const fmtDate = (iso: string) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};
