import { defaultConfig, type EngineConfig } from './config';
import { bfAccuracy, fatFreeMass, referenceWeight } from './bodyComp';
import { calcBmr } from './bmr';
import { calcTdee } from './tdee';
import { assessExperience, phaseTarget, type ExperienceAssessment, type PhaseTarget } from './phases';
import { calcMacros, type MacroResult } from './macros';
import { clientWarnings, phaseWarnings, type Warning } from './safety';
import { ageAt, ex } from './util';
import type { ClientInput, Explained, PhaseId } from './types';
import { recommendSplit, type SplitRecommendation } from './split';

export * from './types';
export * from './config';
export * from './bodyComp';
export * from './bmr';
export * from './tdee';
export * from './phases';
export * from './macros';
export * from './adaptive';
export * from './goalPlanner';
export * from './planNutrition';
export * from './safety';
export * from './split';
export * from './adjustments';
export * from './util';
export * from './weeklyTargets';

export interface PhaseResult {
  target: PhaseTarget;
  macros: MacroResult;
  warnings: Warning[];
  split: SplitRecommendation;
}

export interface ClientResult {
  age: number;
  experience: ExperienceAssessment['level'];
  experienceDetail: ExperienceAssessment;
  ffm?: Explained;
  bfAccuracy?: ReturnType<typeof bfAccuracy>;
  referenceWeight: Explained;
  bmr: ReturnType<typeof calcBmr>;
  tdeeDetail: ReturnType<typeof calcTdee>;
  /** Für Phasen verwendeter TDEE (ggf. adaptiv überschrieben) */
  tdee: Explained;
  phases: Record<PhaseId, PhaseResult>;
  warnings: Warning[];
}

export const ALL_PHASES: PhaseId[] = ['harter_cut', 'normaler_cut', 'leichter_cut', 'erhalt', 'rekomp', 'lean_bulk', 'bulk'];

/**
 * Hauptfunktion: berechnet alles für einen Klienten.
 * @param tdeeOverride z. B. adaptiver TDEE aus den Check-ins
 */
export function calculateClient(
  input: ClientInput, today: Date, cfg: EngineConfig = defaultConfig, tdeeOverride?: Explained,
): ClientResult {
  const age = ageAt(input.birthDate, today);
  const experienceDetail = assessExperience({
    trainingYears: input.trainingYears, sex: input.sex, heightCm: input.heightCm,
    ffmKg: input.bodyFatPct != null ? fatFreeMass(input.weightKg, input.bodyFatPct) : undefined,
  }, cfg);
  const experience = experienceDetail.level;
  const bmr = calcBmr({ ...input, age }, cfg);
  const tdeeDetail = calcTdee(input, bmr.main.value, cfg);
  const tdee = tdeeOverride ?? tdeeDetail.main;
  const ref = referenceWeight(input.sex, input.weightKg, input.heightCm, input.bodyFatPct, cfg);
  const fatMinG = cfg.fat.minPerKg[input.sex] * ref.value;
  const phases = {} as Record<PhaseId, PhaseResult>;
  for (const id of ALL_PHASES) {
    const target = phaseTarget(id, { tdee: tdee.value, weightKg: input.weightKg, sex: input.sex, bodyFatPct: input.bodyFatPct, experience }, cfg);
    const macros = calcMacros({
      phase: id, kcal: target.kcal.value, sex: input.sex, weightKg: input.weightKg, referenceWeightKg: ref.value,
      bodyFatPct: input.bodyFatPct, strengthKcalPerSession: tdeeDetail.strengthKcalPerSession,
      strengthSessionsPerWeek: input.activity.strength.sessionsPerWeek, strengthMinutes: input.activity.strength.minutesPerSession,
      mealsPerDay: input.mealsPerDay,
    }, cfg);
    const warnings = [
      ...phaseWarnings({ phase: id, sex: input.sex, kcal: target.kcal.value, exerciseKcalPerDay: tdeeDetail.exerciseKcalPerDay, bodyFatPct: input.bodyFatPct, weightKg: input.weightKg, fatG: macros.fat.value, fatMinG, safety: input.safety }, cfg),
      ...macros.warnings.map(t => ({ level: 'warnung' as const, text: t })),
    ];
    const split = recommendSplit({
      days: input.trainingDaysPossible ?? input.activity.strength.sessionsPerWeek,
      minutesPerSession: input.minutesPerSession ?? input.activity.strength.minutesPerSession,
      experience, phase: id,
    }, cfg);
    phases[id] = { target, macros, warnings, split };
  }
  const ffm = input.bodyFatPct != null
    ? ex('Fettfreie Masse (FFM)', fatFreeMass(input.weightKg, input.bodyFatPct), 'kg', `Gewicht × (1 − KFA) = ${input.weightKg} × (1 − ${input.bodyFatPct / 100}).`)
    : undefined;
  return {
    age, experience, experienceDetail, ffm,
    bfAccuracy: input.bodyFatPct != null ? bfAccuracy(input.bodyFatMethod, cfg) : undefined,
    referenceWeight: ref, bmr, tdeeDetail, tdee, phases,
    warnings: [...clientWarnings({ sex: input.sex, age, bodyFatPct: input.bodyFatPct, safety: input.safety, weeksInDeficit: input.weeksInDeficit }, cfg),
      ...tdeeDetail.notes.map(t => ({ level: 'info' as const, text: t }))],
  };
}
