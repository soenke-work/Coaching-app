import { defaultConfig, type EngineConfig } from './config';
import { assessExperience, experienceLabel, phaseConfig } from './phases';
import type { Experience } from './types';
import type { PhaseId, Sex } from './types';
import { fmt, round1 } from './util';

export type GoalType = 'muskel' | 'gewicht_zu' | 'gewicht_ab' | 'kfa';
export type Ampel = 'gruen' | 'gelb' | 'rot';

export interface GoalInput {
  type: GoalType;
  /** kg (bei muskel / gewicht_zu / gewicht_ab) */
  amountKg?: number;
  /** Ziel-KFA in % (bei kfa) */
  targetBfPct?: number;
  /** Zeitraum in Wochen (aus Monaten oder Event-Datum berechnet) */
  weeks: number;
}

export interface GoalClient {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFatPct?: number;
  trainingYears: number;
}

export interface PlanSegment {
  phase: PhaseId | 'diet_break';
  label: string;
  startWeek: number;
  weeks: number;
  startWeight: number;
  endWeight: number;
  startBf: number;
  endBf: number;
}

export interface GoalPlan {
  ampel: Ampel;
  headline: string;
  reasons: string[];
  timeline: PlanSegment[];
  end: { weightKg: number; bfPct: number; muscleKg: number; fatChangeKg: number };
  alternatives: string[];
  warnings: string[];
  bfEstimated: boolean;
}

const WEEKS_PER_MONTH = 4.345;

/** Deurenberg et al. 1991: KFA-Schätzung aus BMI, nur als Notlösung */
export function deurenbergBf(sex: Sex, bmi: number, age: number) {
  return 1.2 * bmi + 0.23 * age - 10.8 * (sex === 'm' ? 1 : 0) - 5.4;
}

/** Realistische Muskelzunahme in kg pro Woche (Aragon-Modell, Mittelwert der Spanne) */
export function muscleKgPerWeek(
  sex: Sex, weightKg: number, level: Experience, which: 'min' | 'mid' | 'max', cfg: EngineConfig = defaultConfig,
) {
  const r = cfg.muscleGainPctPerMonth[level];
  const pct = which === 'min' ? r.min : which === 'max' ? r.max : (r.min + r.max) / 2;
  const f = sex === 'f' ? cfg.femaleMuscleFactor : 1;
  return ((pct / 100) * weightKg * f) / WEEKS_PER_MONTH;
}

class Sim {
  week = 0;
  fat: number;
  lean: number;
  muscle = 0;
  timeline: PlanSegment[] = [];
  weeksInDeficit = 0;
  private c: GoalClient;
  private cfg: EngineConfig;
  private muscleRate: 'min' | 'mid' | 'max';
  constructor(c: GoalClient, bf: number, cfg: EngineConfig, muscleRate: 'min' | 'mid' | 'max' = 'mid') {
    this.c = c; this.cfg = cfg; this.muscleRate = muscleRate;
    this.fat = (c.weightKg * bf) / 100;
    this.lean = c.weightKg - this.fat;
  }
  get weight() { return this.fat + this.lean; }
  get bf() { return (this.fat / this.weight) * 100; }
  /** Erfahrung zum aktuellen Zeitpunkt: wächst mit der Magermasse (Abstand zum Limit) und den Trainingsjahren */
  get exp() {
    return assessExperience({
      trainingYears: this.c.trainingYears + this.week / 52, sex: this.c.sex, heightCm: this.c.heightCm,
      ffmKg: this.c.bodyFatPct != null ? this.lean : undefined,
    }, this.cfg);
  }

  private seg(phase: PlanSegment['phase'], weeks: number, run: () => void) {
    if (weeks <= 0) return;
    const sw = this.weight, sb = this.bf, start = this.week;
    for (let i = 0; i < weeks; i++) { run(); this.week++; }
    const label = phase === 'diet_break' ? 'Diet Break (Erhalt)' : phaseConfig(phase, this.cfg).label;
    const last = this.timeline[this.timeline.length - 1];
    if (last && last.phase === phase) {
      last.weeks += weeks; last.endWeight = this.weight; last.endBf = this.bf;
    } else {
      this.timeline.push({ phase, label, startWeek: start, weeks, startWeight: sw, endWeight: this.weight, startBf: sb, endBf: this.bf });
    }
  }

  cutWeek(ratePct: number) {
    const loss = (ratePct / 100) * this.weight;
    this.lean -= loss * this.cfg.leanLossFraction;
    this.fat -= loss * (1 - this.cfg.leanLossFraction);
  }
  bulkWeek(ratePct: number) {
    const gain = (ratePct / 100) * this.weight;
    const e = this.exp;
    // Am natürlichen Limit kein weiterer Aufbau
    const possible = e.potential != null && e.potential >= 1 ? 0 : muscleKgPerWeek(this.c.sex, this.weight, e.level, this.muscleRate, this.cfg);
    const m = Math.min(gain, possible);
    this.lean += m; this.muscle += m; this.fat += gain - m;
  }

  /** Cut mit automatischen Diet Breaks, bis Bedingung erfüllt oder maxWeeks erreicht */
  cut(phase: PhaseId, ratePct: number, until: () => boolean, maxWeeks: number) {
    let left = maxWeeks;
    while (left > 0 && !until()) {
      const block = Math.min(this.cfg.dietBreak.afterWeeks - this.weeksInDeficit, left);
      let done = 0;
      this.seg(phase, 1, () => this.cutWeek(ratePct)); done++;
      // restliche Wochen des Blocks einzeln, um rechtzeitig zu stoppen
      while (done < block && !until()) { this.seg(phase, 1, () => this.cutWeek(ratePct)); done++; }
      this.weeksInDeficit += done; left -= done;
      if (this.weeksInDeficit >= this.cfg.dietBreak.afterWeeks && left > 0 && !until()) {
        const b = Math.min(this.cfg.dietBreak.lengthWeeks, left);
        this.seg('diet_break', b, () => {}); left -= b; this.weeksInDeficit = 0;
      }
    }
    this.weeksInDeficit = 0;
  }
  bulk(phase: PhaseId, ratePct: number, weeks: number) { this.seg(phase, weeks, () => this.bulkWeek(ratePct)); }
  maintain(weeks: number) { this.seg('erhalt', weeks, () => {}); }
}

function bulkRate(phase: 'lean_bulk' | 'bulk', level: Experience, cfg: EngineConfig) {
  return phaseConfig(phase, cfg).expectedRatePct![level];
}

/** Aufbauplan: ggf. erst Cut, dann Lean-Bulk-Blöcke mit Mini-Cuts */
function simulateGain(c: GoalClient, bf: number, weeks: number, cfg: EngineConfig, muscleRate: 'min' | 'mid' | 'max', rateOverride?: number) {
  const s = new Sim(c, bf, cfg, muscleRate);
  const reasons: string[] = [];
  if (bf > cfg.cutFirstBf[c.sex]) {
    const target = cfg.cutFirstTargetBf[c.sex];
    s.cut('normaler_cut', 0.7, () => s.bf <= target, weeks);
    reasons.push(`KFA ${fmt(bf, 1)} % liegt über ${cfg.cutFirstBf[c.sex]} %: zuerst Cut auf ca. ${target} % KFA. Danach geht ein größerer Anteil der Zunahme in Muskeln statt in Fett.`);
  }
  while (s.week < weeks) {
    const remaining = weeks - s.week;
    const level = s.exp.level;
    const rate = rateOverride ?? bulkRate('lean_bulk', level, cfg);
    const phase: PhaseId = rateOverride && rateOverride > bulkRate('lean_bulk', level, cfg) ? 'bulk' : 'lean_bulk';
    // Bulk bis KFA-Obergrenze, max. 16 Wochen am Stück
    let n = 0;
    while (n < Math.min(16, remaining) && s.bf < cfg.bulkCeilingBf[c.sex]) { s.bulk(phase, rate, 1); n++; }
    if (s.week >= weeks) break;
    if (s.bf >= cfg.bulkCeilingBf[c.sex]) {
      s.cut('harter_cut', 1.0, () => false, Math.min(cfg.miniCutWeeks, weeks - s.week));
      reasons.push(`KFA erreicht ca. ${cfg.bulkCeilingBf[c.sex]} %: ${cfg.miniCutWeeks} Wochen Mini-Cut, dann weiter aufbauen.`);
    } else if (n === 0) break;
  }
  return { s, reasons };
}

export function planGoal(c: GoalClient, g: GoalInput, cfg: EngineConfig = defaultConfig): GoalPlan {
  const warnings: string[] = [];
  let bf = c.bodyFatPct;
  let bfEstimated = false;
  if (bf == null) {
    bf = deurenbergBf(c.sex, c.weightKg / (c.heightCm / 100) ** 2, c.age);
    bfEstimated = true;
    warnings.push(`Kein KFA vorhanden: grob aus dem BMI geschätzt (${fmt(bf, 1)} %, Deurenberg 1991). Bei muskulösen Personen deutlich zu hoch. Für einen genauen Plan KFA messen.`);
  }
  const weeks = Math.max(1, Math.round(g.weeks));
  const months = weeks / WEEKS_PER_MONTH;
  const startExp = assessExperience({ trainingYears: c.trainingYears, sex: c.sex, heightCm: c.heightCm, ffmKg: bfEstimated ? undefined : c.weightKg * (1 - bf / 100) }, cfg);
  const level = experienceLabel[startExp.level];
  const finish = (s: Sim, ampel: Ampel, headline: string, reasons: string[], alternatives: string[]): GoalPlan => ({
    ampel, headline, reasons, alternatives, warnings, bfEstimated,
    timeline: s.timeline.map(t => ({ ...t, startWeight: round1(t.startWeight), endWeight: round1(t.endWeight), startBf: round1(t.startBf), endBf: round1(t.endBf) })),
    end: { weightKg: round1(s.weight), bfPct: round1(s.bf), muscleKg: round1(s.muscle), fatChangeKg: round1(s.fat - (c.weightKg * bf!) / 100) },
  });

  if (g.type === 'muskel' || g.type === 'gewicht_zu') {
    const amount = g.amountKg ?? 0;
    const mid = simulateGain(c, bf, weeks, cfg, 'mid');
    const lo = simulateGain(c, bf, weeks, cfg, 'min');
    const hi = simulateGain(c, bf, weeks, cfg, 'max');
    if (g.type === 'muskel') {
      const ampel: Ampel = amount <= lo.s.muscle ? 'gruen' : amount <= hi.s.muscle ? 'gelb' : 'rot';
      // Monate bis Ziel
      let needW = weeks;
      for (let w = weeks; w <= 520; w += 4) { needW = w; if (simulateGain(c, bf, w, cfg, 'mid').s.muscle >= amount) break; }
      const reasons = [
        `${level}: realistisch ca. ${fmt(lo.s.muscle, 1)}–${fmt(hi.s.muscle, 1)} kg Muskeln in ${fmt(months, 1)} Monaten (Aragon-Modell${c.sex === 'f' ? `, Frauen × ${cfg.femaleMuscleFactor}` : ''}; die Rate sinkt, je näher das natürliche Limit kommt).`,
        startExp.why,
        ...mid.reasons,
      ];
      if (mid.reasons.some(r => r.includes('zuerst Cut'))) reasons.push('Im Cut wird konservativ kein Muskelaufbau angerechnet. Bei Wiedereinsteigern und hohem KFA ist eine leichte Rekomposition möglich.');
      const headline = ampel === 'gruen' ? `${fmt(amount, 1)} kg Muskeln in ${fmt(months, 1)} Monaten: realistisch.`
        : ampel === 'gelb' ? `${fmt(amount, 1)} kg Muskeln in ${fmt(months, 1)} Monaten: ambitioniert, nur bei sehr guten Bedingungen.`
          : `${fmt(amount, 1)} kg Muskeln in ${fmt(months, 1)} Monaten: unrealistisch.`;
      const alternatives = [
        `In ${fmt(months, 1)} Monaten realistisch: ca. ${fmt(mid.s.muscle, 1)} kg Muskeln (Gewichtsänderung gesamt ${mid.s.weight >= c.weightKg ? '+' : ''}${fmt(mid.s.weight - c.weightKg, 1)} kg).`,
        `Für ${fmt(amount, 1)} kg Muskeln braucht es ca. ${fmt(needW / WEEKS_PER_MONTH, 0)} Monate${needW >= 520 ? ' oder mehr' : ''}.`,
      ];
      return finish(mid.s, ampel, headline, reasons, alternatives);
    }
    // Gewichtszunahme: benötigte Rate
    const reqRate = (amount / c.weightKg / weeks) * 100;
    const sim = simulateGain(c, bf, weeks, cfg, 'mid', Math.max(reqRate, 0.05));
    const fatShare = (sim.s.weight - c.weightKg) > 0 ? (sim.s.fat - (c.weightKg * bf) / 100) / (sim.s.weight - c.weightKg) : 0;
    const ampel: Ampel = reqRate > 0.75 || fatShare > 0.7 ? 'rot' : fatShare > 0.5 || reqRate > 0.5 ? 'gelb' : 'gruen';
    const reasons = [
      `Nötig: ${fmt(reqRate, 2)} % KG/Woche (${fmt((reqRate / 100) * c.weightKg, 2)} kg).`,
      `Davon voraussichtlich ca. ${fmt(sim.s.muscle, 1)} kg Muskel und ${fmt(sim.s.weight - c.weightKg - sim.s.muscle, 1)} kg Fett/Sonstiges (${fmt(fatShare * 100)} % Fettanteil).`,
      ...sim.reasons,
    ];
    if (sim.reasons.some(r => r.includes('zuerst Cut'))) warnings.push('Wegen des vorgeschalteten Cuts wird das Zielgewicht im Zeitraum evtl. nicht erreicht, ist aber die gesündere Reihenfolge.');
    const lean = simulateGain(c, bf, weeks, cfg, 'mid');
    return finish(sim.s, ampel,
      ampel === 'gruen' ? 'Gewichtsziel realistisch mit gutem Muskelanteil.' : ampel === 'gelb' ? 'Gewichtsziel machbar, aber mit erhöhtem Fettanteil.' : 'Gewichtsziel nur mit viel Fettzunahme erreichbar.',
      reasons,
      [`Mit Lean Bulk realistisch: ca. +${fmt(lean.s.weight - c.weightKg, 1)} kg Gewicht, davon ca. ${fmt(lean.s.muscle, 1)} kg Muskeln.`]);
  }

  // Abnehmen / Ziel-KFA
  const s = new Sim(c, bf, cfg);
  const reasons: string[] = [];
  const effectiveWeeks = weeks * cfg.dietBreak.afterWeeks / (cfg.dietBreak.afterWeeks + cfg.dietBreak.lengthWeeks);
  let targetKg: number;
  if (g.type === 'kfa') {
    const t = g.targetBfPct ?? bf;
    if (t >= bf) {
      s.maintain(weeks);
      return finish(s, 'gruen', `Ziel-KFA ${fmt(t, 1)} % liegt nicht unter dem aktuellen KFA (${fmt(bf, 1)} %): kein Cut nötig.`, [], []);
    }
    if (t < cfg.lowBf[c.sex]) warnings.push(`Ziel-KFA unter ${cfg.lowBf[c.sex]} %: nur kurzfristig (Wettkampf/Shooting) sinnvoll.`);
    // Gewicht bei Ziel-KFA (FFM-Verlust berücksichtigt): fat − x·(1−l) = t/100 · (W − x)
    const l = cfg.leanLossFraction, F = (c.weightKg * bf) / 100, W = c.weightKg;
    targetKg = (F - (t / 100) * W) / ((1 - l) - t / 100);
    reasons.push(`Für ${fmt(t, 1)} % KFA sind ca. ${fmt(targetKg, 1)} kg Abnahme nötig (Annahme: ${fmt(l * 100)} % des Verlusts aus Magermasse).`);
  } else {
    targetKg = g.amountKg ?? 0;
  }
  const reqRate = (targetKg / c.weightKg / effectiveWeeks) * 100;
  const highBf = bf >= cfg.hardCutHighRate.minBf[c.sex];
  const maxRate = highBf ? -cfg.hardCutHighRate.ratePctPerWeek : 1.0;
  const phase: PhaseId = reqRate <= 0.5 ? 'leichter_cut' : reqRate <= 0.75 ? 'normaler_cut' : 'harter_cut';
  const rate = Math.min(Math.max(reqRate, 0.3), maxRate);
  const goalW = c.weightKg - targetKg;
  s.cut(phase, rate, () => s.weight <= goalW + 0.05, weeks);
  if (s.week < weeks) s.maintain(weeks - s.week);
  const hardWeeks = s.timeline.filter(t => t.phase === 'harter_cut').reduce((a, t) => a + t.weeks, 0);
  let ampel: Ampel = reqRate <= 0.75 ? 'gruen' : reqRate <= maxRate ? 'gelb' : 'rot';
  if (phase === 'harter_cut' && hardWeeks > cfg.maxHardCutWeeks) {
    ampel = 'rot';
    warnings.push(`Nur mit hartem Cut über ${hardWeeks} Wochen machbar (empfohlen max. ${cfg.maxHardCutWeeks}).`);
  }
  if (s.bf < cfg.lowBf[c.sex]) { ampel = 'rot'; warnings.push(`End-KFA ca. ${fmt(s.bf, 1)} %: unter ${cfg.lowBf[c.sex]} %.`); }
  reasons.push(`Nötig: ${fmt(reqRate, 2)} % KG/Woche (inkl. Diet Breaks alle ${cfg.dietBreak.afterWeeks} Wochen) → ${phaseConfig(phase, cfg).label}.`);
  if (reqRate > maxRate) reasons.push(`Maximal sinnvoll sind ca. ${fmt(maxRate, 2)} % KG/Woche.`);
  // Alternativen
  const normal = new Sim(c, bf, cfg);
  normal.cut('normaler_cut', 0.7, () => false, weeks);
  const realisticKg = c.weightKg - normal.weight;
  const need = new Sim(c, bf, cfg);
  need.cut('normaler_cut', 0.7, () => need.weight <= goalW + 0.05, 520);
  const alternatives = [
    `Mit normalem Cut (0,7 %/Woche) in ${fmt(months, 1)} Monaten realistisch: ca. ${fmt(realisticKg, 1)} kg.`,
    `Mit normalem Cut braucht das Ziel ca. ${fmt(need.week / WEEKS_PER_MONTH, 1)} Monate (inkl. Diet Breaks).`,
  ];
  const what = g.type === 'kfa' ? `${fmt(g.targetBfPct!, 1)} % KFA` : `−${fmt(targetKg, 1)} kg`;
  const headline = ampel === 'gruen' ? `${what} in ${fmt(months, 1)} Monaten: realistisch.`
    : ampel === 'gelb' ? `${what} in ${fmt(months, 1)} Monaten: ambitioniert (harter Cut nötig).`
      : `${what} in ${fmt(months, 1)} Monaten: unrealistisch bzw. nicht empfehlenswert.`;
  return finish(s, ampel, headline, reasons, alternatives);
}

/** Wochen zwischen zwei Daten (für Event-Ziele) */
export function weeksUntil(fromIso: string, toIso: string) {
  return (new Date(toIso + 'T00:00:00').getTime() - new Date(fromIso + 'T00:00:00').getTime()) / (7 * 86400000);
}
export const monthsToWeeks = (m: number) => m * WEEKS_PER_MONTH;
