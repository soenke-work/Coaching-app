import { defaultConfig, type EngineConfig } from './config';
import { referenceWeight } from './bodyComp';
import { calcMacros, type MacroResult } from './macros';
import type { PlanSegment } from './goalPlanner';
import type { PhaseId, Sex } from './types';
import { fmt, roundTo } from './util';

export interface SegmentNutrition {
  /** Bedarf (TDEE) beim Gewicht zu Beginn der Phase */
  tdee: number;
  kcal: number;
  macros: MacroResult;
  /** Phase-ID für die Makro-Logik und zum Starten */
  phaseId: PhaseId;
  why: string;
}

export interface NutritionBase {
  /** aktuell verwendeter TDEE (adaptiv, manuell oder Formel) */
  tdee: number;
  startWeightKg: number;
  sex: Sex;
  heightCm: number;
  bfKnown: boolean;
  strengthKcalPerSession: number;
  strengthSessionsPerWeek: number;
  strengthMinutes: number;
  mealsPerDay?: number;
}

/**
 * kcal und Makros für eine Phase des Ziel-Plans.
 * Bedarf bei anderem Gewicht: TDEE · (Gewicht/Startgewicht)^0,75 (Näherung; die Check-ins korrigieren).
 */
export function segmentNutrition(seg: PlanSegment, b: NutritionBase, cfg: EngineConfig = defaultConfig): SegmentNutrition {
  const ratio = seg.startWeight / b.startWeightKg;
  const tdee = b.tdee * Math.pow(ratio, cfg.plan.tdeeWeightExponent);
  const kcal = roundTo(tdee + seg.kcalDelta, 10);
  const phaseId: PhaseId = seg.phase === 'diet_break' ? 'erhalt' : seg.phase;
  const bf = b.bfKnown ? seg.startBf : undefined;
  const ref = referenceWeight(b.sex, seg.startWeight, b.heightCm, bf, cfg);
  const macros = calcMacros({
    phase: phaseId, kcal, sex: b.sex, weightKg: seg.startWeight, referenceWeightKg: ref.value, bodyFatPct: bf,
    strengthKcalPerSession: b.strengthKcalPerSession, strengthSessionsPerWeek: b.strengthSessionsPerWeek,
    strengthMinutes: b.strengthMinutes, mealsPerDay: b.mealsPerDay,
  }, cfg);
  const d = seg.kcalDelta;
  const why = `Bedarf bei ${fmt(seg.startWeight, 1)} kg ca. ${fmt(Math.round(tdee / 10) * 10)} kcal${Math.abs(ratio - 1) > 0.005 ? ` (aktueller TDEE ${fmt(Math.round(b.tdee / 10) * 10)} × (${fmt(seg.startWeight, 1)}/${fmt(b.startWeightKg, 1)})^${cfg.plan.tdeeWeightExponent})` : ''} ${d >= 0 ? '+' : '−'} ${fmt(Math.abs(d))} kcal ${d > 0 ? 'Überschuss' : d < 0 ? 'Defizit' : ''} = ${fmt(kcal)} kcal. Richtwert: wird über die Check-ins angepasst.`;
  return { tdee, kcal, macros, phaseId, why };
}
