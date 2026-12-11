import type { EngineConfig } from './config';
import { defaultConfig } from './config';
import { fmt } from './util';

export type TargetStatus = 'ok' | 'nah' | 'verfehlt';

export interface WeeklyTarget {
  key: 'gewicht' | 'kcal' | 'protein' | 'schritte' | 'training';
  label: string;
  target: string;
  actual: string;
  status: TargetStatus;
}

export interface WeeklyInput {
  /** Gewichtsänderung pro Woche in % KG (aus dem 7-Tage-Schnitt zum vorherigen Check-in) */
  ratePct?: number;
  targetRatePct?: number;
  kcal?: number;
  targetKcal?: number;
  proteinG?: number;
  targetProteinG?: number;
  steps?: number;
  targetSteps?: number;
  sessions?: number;
  targetSessions?: number;
}

/**
 * Wochenziele abhaken: nur Ziele, für die Soll und Ist vorliegen.
 * Grenzen (Praxis-Richtwerte): kcal ±5 % erfüllt, ±10 % knapp; Protein ab 90 %/80 %;
 * Schritte ab 90 %/75 %; Training ab Soll/Soll−1; Gewicht innerhalb der Anpassungs-Toleranz (doppelt = knapp).
 */
export function weeklyTargets(w: WeeklyInput, cfg: EngineConfig = defaultConfig): WeeklyTarget[] {
  const out: WeeklyTarget[] = [];
  const pm = (v: number, d = 2) => `${v > 0 ? '+' : v < 0 ? '−' : '±'}${fmt(Math.abs(v), d)}`;
  if (w.ratePct != null && w.targetRatePct != null) {
    const tol = cfg.adjust.toleranceRatePct;
    const d = Math.abs(w.ratePct - w.targetRatePct);
    out.push({ key: 'gewicht', label: 'Gewicht', target: `${pm(w.targetRatePct)} %/Woche`, actual: `${pm(w.ratePct)} %`, status: d <= tol ? 'ok' : d <= 2 * tol ? 'nah' : 'verfehlt' });
  }
  if (w.kcal != null && w.targetKcal) {
    const d = Math.abs(w.kcal / w.targetKcal - 1);
    out.push({ key: 'kcal', label: 'Kalorien', target: `${fmt(w.targetKcal)} kcal`, actual: `${fmt(w.kcal)} kcal`, status: d <= 0.05 ? 'ok' : d <= 0.1 ? 'nah' : 'verfehlt' });
  }
  if (w.proteinG != null && w.targetProteinG) {
    const r = w.proteinG / w.targetProteinG;
    out.push({ key: 'protein', label: 'Protein', target: `${fmt(w.targetProteinG)} g`, actual: `${fmt(w.proteinG)} g`, status: r >= 0.9 ? 'ok' : r >= 0.8 ? 'nah' : 'verfehlt' });
  }
  if (w.steps != null && w.targetSteps) {
    const r = w.steps / w.targetSteps;
    out.push({ key: 'schritte', label: 'Schritte', target: fmt(w.targetSteps), actual: fmt(w.steps), status: r >= 0.9 ? 'ok' : r >= 0.75 ? 'nah' : 'verfehlt' });
  }
  if (w.sessions != null && w.targetSessions) {
    out.push({ key: 'training', label: 'Training', target: `${w.targetSessions}×`, actual: `${w.sessions}×`, status: w.sessions >= w.targetSessions ? 'ok' : w.sessions >= w.targetSessions - 1 ? 'nah' : 'verfehlt' });
  }
  return out;
}

/**
 * Hinweis zur Umsetzung: lagen die kcal in den letzten Wochen klar neben dem Ziel,
 * liegt eine Gewichtsabweichung eher an der Umsetzung als am Bedarf.
 */
export function adherenceNote(weeks: { kcal?: number; targetKcal?: number }[]): string | undefined {
  const rel = weeks.filter(w => w.kcal != null && w.targetKcal).map(w => w.kcal! / w.targetKcal! - 1);
  if (rel.length < 2) return undefined;
  const last2 = rel.slice(-2);
  if (last2.every(r => r > 0.1)) return `Die Kalorien lagen 2 Wochen deutlich über dem Ziel (Ø +${fmt(((last2[0] + last2[1]) / 2) * 100)} %): erst die Umsetzung besprechen, bevor weiter gekürzt wird.`;
  if (last2.every(r => r < -0.1)) return `Die Kalorien lagen 2 Wochen deutlich unter dem Ziel (Ø −${fmt(Math.abs((last2[0] + last2[1]) / 2) * 100)} %): erst die Umsetzung besprechen, bevor erhöht wird.`;
  return undefined;
}
