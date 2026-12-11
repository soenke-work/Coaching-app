/**
 * Wochenziele über mehrere Check-ins auswerten (für Check-in-Tab und Berichte).
 */
import type { CheckInRecord, PhaseRecord } from '../data/types';
import { daysBetween, weekWeight, weeklyTargets, type EngineConfig, type WeeklyTarget } from './engine';

/** Phase, die in der Woche vor dem Check-in lief (eine am Check-in-Tag gestartete Phase zählt erst ab der nächsten Woche) */
export function phaseAt(phases: PhaseRecord[], date: string) {
  return phases.filter(p => p.startDate < date && (!p.endDate || p.endDate >= date)).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
}
/** kcal-Ziel der Phase an einem Datum (spätere Anpassungen herausrechnen) */
export const kcalAt = (p: PhaseRecord, date: string) => p.kcal - p.adjustments.filter(a => a.date > date).reduce((s, a) => s + a.kcalChange, 0);

export interface WeekEval { c: CheckInRecord; phase?: PhaseRecord; targets: WeeklyTarget[]; targetKcal?: number; targetSteps?: number }

export function evaluateWeeks(checkIns: CheckInRecord[], phases: PhaseRecord[], stepsAt: (date: string) => number | undefined, sessions: number | undefined, cfg: EngineConfig): WeekEval[] {
  return checkIns.map((c, i) => {
    const phase = phaseAt(phases, c.date);
    if (!phase) return { c, targets: [] };
    const prev = checkIns[i - 1];
    const w = weekWeight(c), pw = prev ? weekWeight(prev) : undefined;
    const days = prev ? daysBetween(prev.date, c.date) : 0;
    const ratePct = w != null && pw != null && days >= 4 && prev.date >= phase.startDate ? ((w - pw) / pw / (days / 7)) * 100 : undefined;
    const targetKcal = kcalAt(phase, c.date);
    const targetSteps = stepsAt(c.date);
    const targets = weeklyTargets({
      ratePct, targetRatePct: phase.targetRatePct,
      kcal: c.avgKcal, targetKcal,
      proteinG: c.avgProteinG, targetProteinG: phase.proteinG,
      steps: c.avgSteps, targetSteps,
      sessions: c.trainingSessions, targetSessions: sessions,
    }, cfg);
    return { c, phase, targets, targetKcal, targetSteps };
  });
}

