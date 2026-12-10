import { defaultConfig, type EngineConfig } from './config';
import type { Explained } from './types';
import { clamp, daysBetween, ex, fmt } from './util';

export interface CheckInData {
  date: string;
  /** Einzelwert, falls keine Tageswerte vorliegen */
  weightKg?: number;
  /** Bis zu 7 Tagesgewichte der Woche (ergibt den 7-Tage-Schnitt) */
  dailyWeightsKg?: number[];
  /** Ø Kalorien der vergangenen Woche */
  avgKcal?: number;
  avgSteps?: number;
  bodyFatPct?: number;
}

/** Wochengewicht: 7-Tage-Schnitt, wenn Tageswerte vorliegen, sonst der Einzelwert */
export function weekWeight(c: CheckInData): number | undefined {
  const d = c.dailyWeightsKg?.filter(x => x > 0);
  if (d && d.length) return d.reduce((a, b) => a + b, 0) / d.length;
  return c.weightKg;
}

/** Lineare Regression: Steigung (y pro x) */
export function slope(xs: number[], ys: number[]): number {
  const n = xs.length;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) { num += (xs[i] - mx) * (ys[i] - my); den += (xs[i] - mx) ** 2; }
  return den === 0 ? 0 : num / den;
}

export interface AdaptiveResult {
  available: boolean;
  tdeeReal?: Explained;
  /** Anteil des adaptiven Werts im Mix (0–1) */
  blend: number;
  /** Ergebnis: gemischter TDEE */
  tdee: Explained;
  /** Gewichtstrend kg/Woche */
  trendKgPerWeek?: number;
  notes: string[];
}

export function adaptiveTdee(
  checkIns: CheckInData[],
  formulaTdee: number,
  opts: { phaseStart?: string; priorLabel?: string } = {},
  cfg: EngineConfig = defaultConfig,
): AdaptiveResult {
  const notes: string[] = [];
  const ac = cfg.adaptive;
  let pts = checkIns
    .map(c => ({ date: c.date, w: weekWeight(c), kcal: c.avgKcal }))
    .filter((p): p is { date: string; w: number; kcal: number | undefined } => p.w != null)
    .sort((a, b) => a.date.localeCompare(b.date));

  if (opts.phaseStart) {
    pts = pts.filter(p => p.date >= opts.phaseStart!);
    const afterWater = pts.filter(p => daysBetween(opts.phaseStart!, p.date) >= ac.waterPhaseDays);
    if (afterWater.length >= 2 && daysBetween(afterWater[0].date, afterWater[afterWater.length - 1].date) >= ac.minDays) {
      pts = afterWater;
      notes.push(`Die ersten ${ac.waterPhaseDays} Tage der Phase sind ausgeklammert (Wasser- und Glykogeneffekte).`);
    } else if (pts.length && daysBetween(opts.phaseStart, pts[pts.length - 1].date) < ac.waterPhaseDays + 7) {
      notes.push('Die Phase ist noch jung: Gewichtsänderungen sind zum Teil Wasser und Glykogen.');
    }
  }
  // Fenster: die letzten X Wochen
  if (pts.length) {
    const last = pts[pts.length - 1].date;
    pts = pts.filter(p => daysBetween(p.date, last) <= ac.windowWeeks * 7);
  }
  const prior = opts.priorLabel ?? 'Formel';
  const fallback = (why: string): AdaptiveResult => ({
    available: false, blend: 0, notes: [...notes, why],
    tdee: ex('Gesamtumsatz (TDEE)', formulaTdee, 'kcal', `Noch zu wenig Check-in-Daten, daher ${prior === 'Formel' ? 'Formelwert' : prior}. ${why}`),
  });
  if (pts.length < 2) return fallback('Mindestens 2 Check-ins nötig.');
  const span = daysBetween(pts[0].date, pts[pts.length - 1].date);
  if (span < ac.minDays) return fallback(`Mindestens ${ac.minDays} Tage Daten nötig (aktuell ${fmt(span)}).`);
  const intakes = pts.slice(1).map(p => p.kcal).filter((k): k is number => k != null && k > 0);
  if (intakes.length === 0) return fallback('Keine Kalorienangaben in den Check-ins.');

  const xs = pts.map(p => daysBetween(pts[0].date, p.date));
  const kgPerDay = slope(xs, pts.map(p => p.w));
  const meanIntake = intakes.reduce((a, b) => a + b, 0) / intakes.length;
  const real = meanIntake - kgPerDay * cfg.kcalPerKg;
  const blend = clamp(span / ac.fullWeightDays, 0, 1);
  const mixed = blend * real + (1 - blend) * formulaTdee;
  const trend = kgPerDay * 7;
  const tdeeReal = ex('Adaptiver TDEE', real, 'kcal',
    `Ø Aufnahme ${fmt(meanIntake)} kcal − Gewichtstrend ${fmt(trend, 2)} kg/Woche × ${fmt(cfg.kcalPerKg)} kcal ÷ 7 = ${fmt(real)} kcal (Trend per Regression über ${fmt(span)} Tage, ${pts.length} Check-ins).`);
  if (Math.abs(real - formulaTdee) / formulaTdee > 0.15)
    notes.push(`Echter Verbrauch weicht ${fmt(((real - formulaTdee) / formulaTdee) * 100)} % vom Startwert (${prior}) ab. Tracking prüfen, sonst ist der Startwert hier ungenau.`);
  return {
    available: true, tdeeReal, blend, trendKgPerWeek: trend, notes,
    tdee: ex('Gesamtumsatz (TDEE)', mixed, 'kcal', blend >= 1
      ? `Vollständig aus den Check-ins: ${tdeeReal.why}`
      : `${fmt(blend * 100)} % adaptiv (${fmt(real)} kcal) + ${fmt((1 - blend) * 100)} % ${prior} (${fmt(formulaTdee)} kcal) = ${fmt(mixed)} kcal. Ab ${ac.fullWeightDays} Tagen Daten zählt nur noch der adaptive Wert.`),
  };
}
