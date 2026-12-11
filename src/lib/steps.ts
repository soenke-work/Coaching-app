/**
 * Persönliches Schritt-Ziel und Schritte als Alternative zur kcal-Anpassung.
 * [Praxis] mind. 10.000 pro Tag; wer mehr macht, behält seinen Wert; wer weit darunter liegt, steigert schrittweise.
 */
import type { CheckInRecord, ClientProfile, PhaseRecord } from '../data/types';
import { daysBetween, defaultConfig, stepsKcal, type EngineConfig } from './engine';

export interface StepPlan {
  /** Schritte zu Beginn (Fragebogen/Profil) */
  base?: number;
  /** Endziel */
  goal: number;
  /** Start der Steigerung (erste Phase) */
  from?: string;
  ramp: boolean;
  manual: boolean;
}

const down = (x: number, r: number) => Math.floor(x / r) * r;
const near = (x: number, r: number) => Math.round(x / r) * r;

export function stepPlan(p: Partial<Pick<ClientProfile, 'stepsPerDay' | 'stepGoal' | 'stepRamp'>>, phases: PhaseRecord[], cfg: EngineConfig = defaultConfig): StepPlan {
  const g = cfg.stepGoal;
  const base = p.stepsPerDay && p.stepsPerDay > 0 ? p.stepsPerDay : undefined;
  const manual = p.stepGoal != null && p.stepGoal > 0;
  const goal = manual ? p.stepGoal! : Math.max(g.min, base ? down(base, g.round) : 0);
  const from = phases.filter(x => !x.deletedAt).map(x => x.startDate).sort()[0];
  return { base, goal, from, ramp: p.stepRamp !== false, manual };
}

/**
 * Ziel für die Woche bis zum Check-in am Datum `date`.
 * Steigerung: Woche 1 = Startwert + 1.000, jede Woche +1.000, bis zum Endziel.
 */
export function stepTargetAt(plan: StepPlan, date: string, cfg: EngineConfig = defaultConfig): number {
  const g = cfg.stepGoal;
  if (!plan.ramp || plan.base == null) return plan.goal;
  const start = near(plan.base, g.round);
  if (start >= plan.goal) return plan.goal;
  const week = plan.from ? Math.max(1, Math.ceil(daysBetween(plan.from, date) / 7)) : 1;
  return Math.min(plan.goal, start + g.rampPerWeek * week);
}

/** Wochen bis zum Endziel (für Texte); 0 = sofort */
export function rampWeeks(plan: StepPlan, cfg: EngineConfig = defaultConfig): number {
  if (!plan.ramp || plan.base == null) return 0;
  const start = near(plan.base, cfg.stepGoal.round);
  return start >= plan.goal ? 0 : Math.ceil((plan.goal - start) / cfg.stepGoal.rampPerWeek);
}

/** Ø Schritte der letzten (bis zu) 2 Check-ins mit Schrittangabe */
export function recentSteps(checkIns: CheckInRecord[]): number | undefined {
  const xs = [...checkIns].sort((a, b) => b.date.localeCompare(a.date)).filter(c => c.avgSteps != null && c.avgSteps > 0).slice(0, 2);
  return xs.length ? xs.reduce((s, c) => s + c.avgSteps!, 0) / xs.length : undefined;
}

/** kcal pro 1.000 Schritte (netto) */
export const kcalPer1000 = (weightKg: number, heightCm: number, cfg: EngineConfig = defaultConfig) => stepsKcal(1000, weightKg, heightCm, cfg);

export interface StepOption {
  /** Empfehlung der App */
  recommend: 'schritte' | 'kcal' | 'kombi';
  why: string;
  /** zusätzliche Schritte pro Tag, die die kcal-Änderung ersetzen */
  extraSteps: number;
  /** neues Schritt-Ziel bei Variante Schritte */
  newGoal: number;
  /** Kombination: halbe kcal + halbe Schritte */
  combo: { kcal: number; steps: number; newGoal: number };
  avgSteps?: number;
  target: number;
}

/** Abnahme zu langsam: statt kcal runter auch Schritte hoch? */
export function stepOption(o: { kcalChange: number; avgSteps?: number; target: number; weightKg: number; heightCm: number }, cfg: EngineConfig = defaultConfig): StepOption | undefined {
  if (o.kcalChange >= 0) return undefined;
  const r = cfg.stepGoal.round;
  const per = kcalPer1000(o.weightKg, o.heightCm, cfg) / 1000;
  if (!(per > 0)) return undefined;
  const extraSteps = Math.max(r, near(-o.kcalChange / per, r));
  const fmt = (x: number) => Math.round(x).toLocaleString('de-DE');
  const half = Math.max(r, near(extraSteps / 2, r));
  const halfKcal = Math.round(o.kcalChange / 2 / 10) * 10;
  let recommend: StepOption['recommend'], why: string, newGoal: number, combo: StepOption['combo'];
  if (o.avgSteps != null && o.avgSteps < o.target * 0.9) {
    // Ziel wird nicht erreicht: erst das umsetzen, Ziel bleibt
    const gainKcal = Math.round((o.target - o.avgSteps) * per / 10) * 10;
    recommend = 'schritte';
    newGoal = o.target;
    combo = { kcal: halfKcal, steps: 0, newGoal: o.target };
    why = `Das Schritt-Ziel wird noch nicht erreicht (Ø ${fmt(o.avgSteps)} statt ${fmt(o.target)}). Erreicht er es, sind das ca. ${fmt(gainKcal)} kcal mehr Verbrauch pro Tag. Erst das umsetzen, bevor die kcal sinken.`;
  } else {
    const now = o.avgSteps ?? o.target;
    newGoal = Math.max(o.target, near(now + extraSteps, r));
    // Kombination: höchstens +3.000 Schritte und nicht über 15.000, den Rest über kcal
    const cs = Math.max(0, Math.min(half, 3000, down(15000 - now, r)));
    combo = { kcal: Math.min(0, Math.round((o.kcalChange + cs * per) / 10) * 10), steps: cs, newGoal: Math.max(o.target, near(now + cs, r)) };
    if (extraSteps > 3000 || newGoal > 15000) {
      recommend = 'kombi';
      why = `Allein über Schritte wären es +${fmt(extraSteps)} pro Tag, das ist viel. Besser beides etwas.`;
    } else {
      recommend = 'kcal';
      why = o.avgSteps == null ? 'Keine Schritte im Check-in, daher über kcal.' : `Das Schritt-Ziel wird schon erreicht (Ø ${fmt(o.avgSteps)}), daher über kcal.`;
    }
  }
  return { recommend, why, extraSteps, newGoal, combo, avgSteps: o.avgSteps, target: o.target };
}

export interface StepMiss {
  avg: number;
  target: number;
  /** verpasster Mehrverbrauch gegenüber dem Ziel, kcal/Tag */
  missedKcal: number;
  /** weniger als zu Beginn: um so viel kleiner ist das Defizit, kcal/Tag */
  belowStartKcal?: number;
  base?: number;
}

/** Schritte 2 Check-ins in Folge unter 90 % des Ziels */
export function stepMiss(weeks: { c: CheckInRecord; target?: number }[], plan: StepPlan, weightKg: number, heightCm: number, cfg: EngineConfig = defaultConfig): StepMiss | undefined {
  const last = weeks.filter(w => w.target != null).slice(-2);
  if (last.length < 2 || !last.every(w => w.c.avgSteps != null && w.c.avgSteps < w.target! * 0.9)) return undefined;
  const avg = (last[0].c.avgSteps! + last[1].c.avgSteps!) / 2;
  const target = last[1].target!;
  const per = kcalPer1000(weightKg, heightCm, cfg) / 1000;
  const r10 = (x: number) => Math.round(x / 10) * 10;
  const below = plan.base != null && plan.base - avg > 1000 ? r10((plan.base - avg) * per) : undefined;
  return { avg, target, missedKcal: r10((target - avg) * per), belowStartKcal: below, base: plan.base };
}

/** Kurztext fürs Ziel, z. B. „10.000 (steigend ab 5.000, +1.000 pro Woche)“ */
export function stepGoalText(plan: StepPlan, cfg: EngineConfig = defaultConfig): string {
  const f = (x: number) => x.toLocaleString('de-DE');
  const w = rampWeeks(plan, cfg);
  if (!w) return f(plan.goal);
  return `${f(plan.goal)} (steigend ab ${f(near(plan.base!, cfg.stepGoal.round) + cfg.stepGoal.rampPerWeek)}, +${f(cfg.stepGoal.rampPerWeek)} pro Woche)`;
}
