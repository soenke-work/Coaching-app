import { defaultConfig, type EngineConfig } from './config';
import { assessExperience, experienceLabel, phaseConfig } from './phases';
import type { Experience, PhaseId, Sex } from './types';
import { fmt, round1 } from './util';

export type GoalType = 'muskel' | 'gewicht_zu' | 'gewicht_ab' | 'kfa';
export type Ampel = 'gruen' | 'gelb' | 'rot';

export interface GoalInput {
  type: GoalType;
  /** kg (bei muskel / gewicht_zu / gewicht_ab) */
  amountKg?: number;
  /** Ziel-KFA in % (bei kfa) */
  targetBfPct?: number;
  /** Zeitraum in Wochen (aus Monaten oder Event-Datum). Fehlt er: so schnell wie sinnvoll möglich. */
  weeks?: number;
}

export interface GoalClient {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFatPct?: number;
  trainingYears: number;
  /** z. B. bei Essstörungs-Vorgeschichte: kein harter Cut */
  noHardCut?: boolean;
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

export interface SeriesPoint { week: number; weightKg: number; bfPct: number; muscleKg: number }

export interface StrategyResult {
  name: string;
  weeks: number;
  muscleKg: number;
  endBfPct: number;
  fatChangeKg: number;
  reached: boolean;
  chosen: boolean;
}

export interface GoalPlan {
  ampel: Ampel;
  headline: string;
  reasons: string[];
  timeline: PlanSegment[];
  series: SeriesPoint[];
  totalWeeks: number;
  asap: boolean;
  end: { weightKg: number; bfPct: number; muscleKg: number; fatChangeKg: number };
  alternatives: string[];
  strategies?: StrategyResult[];
  warnings: string[];
  bfEstimated: boolean;
}

export const WEEKS_PER_MONTH = 4.345;

/** Deurenberg et al. 1991: KFA-Schätzung aus BMI, nur als Notlösung */
export function deurenbergBf(sex: Sex, bmi: number, age: number) {
  return 1.2 * bmi + 0.23 * age - 10.8 * (sex === 'm' ? 1 : 0) - 5.4;
}

/** Realistische Muskelzunahme in kg pro Woche (Aragon-Modell) */
export function muscleKgPerWeek(
  sex: Sex, weightKg: number, level: Experience, which: 'min' | 'mid' | 'max', cfg: EngineConfig = defaultConfig,
) {
  const r = cfg.muscleGainPctPerMonth[level];
  const pct = which === 'min' ? r.min : which === 'max' ? r.max : (r.min + r.max) / 2;
  const f = sex === 'f' ? cfg.femaleMuscleFactor : 1;
  return ((pct / 100) * weightKg * f) / WEEKS_PER_MONTH;
}

type Rate = 'min' | 'mid' | 'max';

class Sim {
  week = 0;
  fat: number;
  lean: number;
  startFat: number;
  muscle = 0;
  timeline: PlanSegment[] = [];
  series: SeriesPoint[] = [];
  weeksInDeficit = 0;
  hardWeeks = 0;
  private c: GoalClient;
  private cfg: EngineConfig;
  private rate: Rate;
  constructor(c: GoalClient, bf: number, cfg: EngineConfig, rate: Rate = 'mid') {
    this.c = c; this.cfg = cfg; this.rate = rate;
    this.fat = (c.weightKg * bf) / 100;
    this.startFat = this.fat;
    this.lean = c.weightKg - this.fat;
    this.point();
  }
  get weight() { return this.fat + this.lean; }
  get bf() { return (this.fat / this.weight) * 100; }
  get fatChange() { return this.fat - this.startFat; }
  /** Erfahrung zum aktuellen Zeitpunkt: wächst mit der Magermasse (Abstand zum Limit) und den Trainingsjahren */
  get exp() {
    return assessExperience({
      trainingYears: this.c.trainingYears + this.week / 52, sex: this.c.sex, heightCm: this.c.heightCm,
      ffmKg: this.c.bodyFatPct != null ? this.lean : undefined,
    }, this.cfg);
  }
  private point() { this.series.push({ week: this.week, weightKg: round1(this.weight), bfPct: round1(this.bf), muscleKg: round1(this.muscle) }); }
  /** maximal mögliche Muskelzunahme diese Woche für eine Phase */
  possible(kind: keyof EngineConfig['muscleRateFactor']) {
    const e = this.exp;
    if (e.potential != null && e.potential >= 1) return 0;
    return muscleKgPerWeek(this.c.sex, this.weight, e.level, this.rate, this.cfg) * this.cfg.muscleRateFactor[kind][e.level];
  }

  /** Eine Woche einer Phase simulieren und in Zeitstrahl/Serie eintragen */
  step(phase: PlanSegment['phase'], ratePct = 0) {
    const sw = this.weight, sb = this.bf;
    const cfg = this.cfg;
    if (phase === 'lean_bulk' || phase === 'bulk') {
      const gain = (ratePct / 100) * this.weight;
      const m = Math.min(gain, this.possible(phase));
      this.lean += m; this.muscle += m; this.fat += gain - m;
      this.weeksInDeficit = 0;
    } else if (phase === 'rekomp') {
      const loss = (cfg.recompRatePct / 100) * this.weight;
      const m = this.possible('rekomp');
      this.lean += m; this.muscle += m; this.fat -= loss + m;
      this.weeksInDeficit++;
    } else if (phase.endsWith('_cut')) {
      const loss = (ratePct / 100) * this.weight;
      const m = this.bf > cfg.cutFirstBf[this.c.sex] ? this.possible('cut') : 0;
      const leanChange = -loss * cfg.leanLossFraction + m;
      this.lean += leanChange; this.muscle += m; this.fat -= loss + leanChange;
      this.weeksInDeficit++;
      if (phase === 'harter_cut') this.hardWeeks++;
    } else {
      this.weeksInDeficit = 0; // Erhalt / Diet Break
    }
    this.week++;
    this.point();
    const label = phase === 'diet_break' ? 'Diet Break (Erhalt)' : phaseConfig(phase, cfg).label;
    const last = this.timeline[this.timeline.length - 1];
    if (last && last.phase === phase && last.startWeek + last.weeks === this.week - 1) {
      last.weeks++; last.endWeight = this.weight; last.endBf = this.bf;
    } else {
      this.timeline.push({ phase, label, startWeek: this.week - 1, weeks: 1, startWeight: sw, endWeight: this.weight, startBf: sb, endBf: this.bf });
    }
  }

  /** Cut mit fester Rate und automatischen Diet Breaks */
  cut(phase: PhaseId, ratePct: number, until: () => boolean, maxWeek: number) {
    while (this.week < maxWeek && !until()) {
      if (this.weeksInDeficit >= this.cfg.dietBreak.afterWeeks) {
        for (let i = 0; i < this.cfg.dietBreak.lengthWeeks && this.week < maxWeek; i++) this.step('diet_break');
        continue;
      }
      this.step(phase, ratePct);
    }
  }

  /** Schnellster sicherer Cut: harter Cut max. X Wochen (wenn KFA es erlaubt), dann normal, bei niedrigem KFA leicht */
  fastestCut(until: () => boolean, maxWeek: number) {
    const cfg = this.cfg, sex = this.c.sex;
    while (this.week < maxWeek && !until()) {
      if (this.weeksInDeficit >= cfg.dietBreak.afterWeeks) {
        for (let i = 0; i < cfg.dietBreak.lengthWeeks && this.week < maxWeek; i++) this.step('diet_break');
        continue;
      }
      const hardOk = !this.c.noHardCut && this.hardWeeks < cfg.maxHardCutWeeks;
      if (hardOk && this.bf >= cfg.hardCutHighRate.minBf[sex]) this.step('harter_cut', -cfg.hardCutHighRate.ratePctPerWeek);
      else if (hardOk && this.bf >= cfg.hardCutMinBf[sex]) this.step('harter_cut', 1.0);
      else if (this.bf >= cfg.hardCutMinBf[sex]) this.step('normaler_cut', 0.7);
      else this.step('leichter_cut', 0.4);
    }
  }
}

function bulkRate(phase: 'lean_bulk' | 'bulk', level: Experience, cfg: EngineConfig) {
  return phaseConfig(phase, cfg).expectedRatePct![level];
}

interface Strategy { name: string; prefix: 'keiner' | 'cut' | 'rekomp'; bulk: 'lean_bulk' | 'bulk'; rateOverride?: number }

/**
 * Aufbau-Strategie simulieren: ggf. erst Cut/Rekomp (bei hohem KFA), dann Bulk-Blöcke bis zur KFA-Obergrenze,
 * dazwischen Mini-Cuts. Stoppt bei Ziel (stop) oder maxWeek oder am natürlichen Limit.
 */
function runStrategy(c: GoalClient, bf: number, cfg: EngineConfig, st: Strategy, stop: (s: Sim) => boolean, maxWeek: number, rate: Rate = 'mid') {
  const s = new Sim(c, bf, cfg, rate);
  const reasons: string[] = [];
  const sex = c.sex;
  if (bf > cfg.cutFirstBf[sex] && st.prefix !== 'keiner') {
    const target = cfg.cutFirstTargetBf[sex];
    if (st.prefix === 'rekomp') {
      const until = Math.min(maxWeek, cfg.maxRecompWeeks);
      while (s.week < until && s.bf > target && !stop(s)) s.step('rekomp');
      reasons.push(`KFA ${fmt(bf, 1)} % über ${cfg.cutFirstBf[sex]} %: erst Rekomposition (leichtes Defizit, Muskelaufbau bei sinkendem KFA)${s.bf > target ? ', danach Cut' : ''} bis ca. ${target} %.`);
    } else {
      reasons.push(`KFA ${fmt(bf, 1)} % über ${cfg.cutFirstBf[sex]} %: erst Cut auf ca. ${target} %. Danach geht mehr der Zunahme in Muskeln statt in Fett.`);
    }
    s.cut('normaler_cut', 0.7, () => s.bf <= target || stop(s), maxWeek);
  }
  let miniCuts = 0;
  while (s.week < maxWeek && !stop(s)) {
    const level = s.exp.level;
    const r = st.rateOverride ?? bulkRate(st.bulk, level, cfg);
    let n = 0;
    while (n < 16 && s.week < maxWeek && s.bf < cfg.bulkCeilingBf[sex] - 0.05 && !stop(s)) {
      if (s.possible(st.bulk) === 0 && !st.rateOverride) break; // natürliches Limit
      s.step(st.bulk, r); n++;
    }
    if (s.week >= maxWeek || stop(s)) break;
    if (s.bf >= cfg.bulkCeilingBf[sex] - 0.05) {
      const end = Math.min(maxWeek, s.week + cfg.miniCutWeeks);
      s.cut(c.noHardCut ? 'normaler_cut' : 'harter_cut', c.noHardCut ? 0.7 : 1.0, () => false, end);
      miniCuts++;
    } else if (n === 0) break; // Limit erreicht
  }
  if (miniCuts) reasons.push(`Sobald der KFA ca. ${cfg.bulkCeilingBf[sex]} % erreicht: ${cfg.miniCutWeeks} Wochen Mini-Cut (${miniCuts}×), dann weiter aufbauen.`);
  return { s, reasons };
}

function candidateStrategies(c: GoalClient, bf: number, cfg: EngineConfig): Strategy[] {
  const prefixes: Strategy['prefix'][] = bf > cfg.cutFirstBf[c.sex] ? ['cut', 'rekomp'] : ['keiner'];
  const out: Strategy[] = [];
  for (const prefix of prefixes) for (const bulk of ['lean_bulk', 'bulk'] as const) {
    const pre = prefix === 'cut' ? 'Cut → ' : prefix === 'rekomp' ? 'Rekomp → ' : '';
    out.push({ name: `${pre}${bulk === 'lean_bulk' ? 'Lean Bulk' : 'Bulk'} + Mini-Cuts`, prefix, bulk });
  }
  return out;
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
  const startBf = bf;
  const asap = g.weeks == null;
  const weeks = asap ? cfg.maxPlanWeeks : Math.max(1, Math.round(g.weeks!));
  const months = weeks / WEEKS_PER_MONTH;
  const mo = (w: number) => fmt(w / WEEKS_PER_MONTH, w / WEEKS_PER_MONTH < 10 ? 1 : 0);
  const startExp = assessExperience({ trainingYears: c.trainingYears, sex: c.sex, heightCm: c.heightCm, ffmKg: bfEstimated ? undefined : c.weightKg * (1 - bf / 100) }, cfg);
  const level = experienceLabel[startExp.level];
  const finish = (s: Sim, ampel: Ampel, headline: string, reasons: string[], alternatives: string[], strategies?: StrategyResult[]): GoalPlan => ({
    ampel, headline, reasons, alternatives, warnings, bfEstimated, asap, strategies,
    timeline: s.timeline.map(t => ({ ...t, startWeight: round1(t.startWeight), endWeight: round1(t.endWeight), startBf: round1(t.startBf), endBf: round1(t.endBf) })),
    series: s.series, totalWeeks: s.week,
    end: { weightKg: round1(s.weight), bfPct: round1(s.bf), muscleKg: round1(s.muscle), fatChangeKg: round1(s.fatChange) },
  });
  const strategyRow = (name: string, s: Sim, reached: boolean, chosen: boolean): StrategyResult =>
    ({ name, weeks: s.week, muscleKg: round1(s.muscle), endBfPct: round1(s.bf), fatChangeKg: round1(s.fatChange), reached, chosen });

  // ---------------- Muskelaufbau ----------------
  if (g.type === 'muskel') {
    const amount = g.amountKg ?? 0;
    const cands = candidateStrategies(c, bf, cfg);
    const stop = (s: Sim) => s.muscle >= amount;
    // je Strategie: Zeit bis zum Ziel (asap) bzw. Muskeln im Zeitraum
    const runs = cands.map(st => ({ st, ...runStrategy(c, startBf, cfg, st, asap ? stop : () => false, weeks) }));
    let best = runs[0];
    for (const r of runs.slice(1)) {
      if (asap) {
        // Lean Bulk bevorzugt (Muskel-Prio): ein Bulk muss mehr als 4 Wochen schneller sein, um gewählt zu werden.
        const eff = (x: typeof r) => x.s.week + (x.st.bulk === 'bulk' ? 4 : 0) + x.s.fatChange * 0.01;
        const rr = r.s.muscle >= amount - 0.05, br = best.s.muscle >= amount - 0.05;
        if ((rr && !br) || (rr && br && eff(r) < eff(best))) best = r;
        if (!rr && !br && r.s.muscle > best.s.muscle + 0.2) best = r;
      } else if (r.s.muscle > best.s.muscle + 0.2 || (Math.abs(r.s.muscle - best.s.muscle) <= 0.2 && r.s.fatChange < best.s.fatChange)) best = r;
    }
    const strategies = runs.map(r => strategyRow(r.st.name, r.s, r.s.muscle >= amount - 0.05, r === best));
    const reasons = [startExp.why, `Gewählt: „${best.st.name}“ ${asap ? '(schnellster Weg zum Ziel; Lean Bulk bevorzugt, außer ein Bulk ist deutlich schneller)' : '(meiste Muskeln im Zeitraum, bei Gleichstand weniger Fett)'}.`, ...best.reasons];
    if (best.st.bulk === 'bulk') reasons.push(startExp.level === 'anfaenger'
      ? 'Bulk statt Lean Bulk, weil als Anfänger mit noch viel Potenzial ein größerer Überschuss spürbar mehr Muskelaufbau bringt (Iraki 2019). Etwas mehr Fett wird bewusst in Kauf genommen.'
      : 'Bulk statt Lean Bulk, weil das Ziel so deutlich schneller erreicht wird. Mehr Überschuss bringt aber vor allem mehr Fett (Helms 2023), deshalb häufigere Mini-Cuts.');
    else reasons.push('Lean Bulk, weil mehr Überschuss hier kaum mehr Muskeln, aber mehr Fett bringt (Helms 2023).');

    if (asap) {
      const reached = best.s.muscle >= amount - 0.05;
      const potential = best.s.exp.potential;
      if (!reached) {
        warnings.push(`Natürliches Limit: Mit dem aktuellen Modell sind ca. ${fmt(best.s.muscle, 1)} kg Muskeln erreichbar (Potenzial ${potential != null ? fmt(Math.min(1, potential) * 100) + ' %' : 'ausgeschöpft'}).`);
      }
      const lo = runStrategy(c, startBf, cfg, best.st, stop, cfg.maxPlanWeeks, 'max');
      const hi = runStrategy(c, startBf, cfg, best.st, stop, cfg.maxPlanWeeks, 'min');
      const headline = reached
        ? `${fmt(amount, 1)} kg Muskeln: ca. ${mo(best.s.week)} Monate (${mo(lo.s.week)}–${mo(hi.s.week)} Monate je nach Veranlagung).`
        : `${fmt(amount, 1)} kg Muskeln sind natürlich vermutlich nicht erreichbar.`;
      return finish(best.s, reached ? 'gruen' : 'rot', headline, reasons,
        [`Bei sehr guter Veranlagung ca. ${mo(lo.s.week)} Monate, bei schwächerer ca. ${mo(hi.s.week)} Monate.`], strategies);
    }
    const lo = runStrategy(c, startBf, cfg, best.st, () => false, weeks, 'min');
    const hi = runStrategy(c, startBf, cfg, best.st, () => false, weeks, 'max');
    const ampel: Ampel = amount <= lo.s.muscle ? 'gruen' : amount <= hi.s.muscle ? 'gelb' : 'rot';
    const need = runStrategy(c, startBf, cfg, best.st, stop, cfg.maxPlanWeeks);
    reasons.unshift(`${level}: realistisch ca. ${fmt(lo.s.muscle, 1)}–${fmt(hi.s.muscle, 1)} kg Muskeln in ${fmt(months, 1)} Monaten (Aragon-Modell${c.sex === 'f' ? `, Frauen × ${cfg.femaleMuscleFactor}` : ''}; die Rate sinkt, je näher das natürliche Limit kommt).`);
    const headline = ampel === 'gruen' ? `${fmt(amount, 1)} kg Muskeln in ${fmt(months, 1)} Monaten: realistisch.`
      : ampel === 'gelb' ? `${fmt(amount, 1)} kg Muskeln in ${fmt(months, 1)} Monaten: ambitioniert, nur bei sehr guten Bedingungen.`
        : `${fmt(amount, 1)} kg Muskeln in ${fmt(months, 1)} Monaten: unrealistisch.`;
    const alternatives = [
      `In ${fmt(months, 1)} Monaten realistisch: ca. ${fmt(best.s.muscle, 1)} kg Muskeln (Gewichtsänderung gesamt ${best.s.weight >= c.weightKg ? '+' : ''}${fmt(best.s.weight - c.weightKg, 1)} kg).`,
      need.s.muscle >= amount - 0.05 ? `Für ${fmt(amount, 1)} kg Muskeln braucht es ca. ${mo(need.s.week)} Monate.` : `${fmt(amount, 1)} kg Muskeln sind natürlich vermutlich nicht erreichbar (max. ca. ${fmt(need.s.muscle, 1)} kg).`,
    ];
    return finish(best.s, ampel, headline, reasons, alternatives, strategies);
  }

  // ---------------- Gewichtszunahme ----------------
  if (g.type === 'gewicht_zu') {
    const amount = g.amountKg ?? 0;
    const goalW = c.weightKg + amount;
    if (asap) {
      const cands = candidateStrategies(c, bf, cfg);
      const runs = cands.map(st => ({ st, ...runStrategy(c, startBf, cfg, st, s => s.weight >= goalW, cfg.maxPlanWeeks) }));
      let best = runs[0];
      for (const r of runs.slice(1)) if (r.s.week < best.s.week - 4 || (Math.abs(r.s.week - best.s.week) <= 4 && r.s.fatChange < best.s.fatChange)) best = r;
      const strategies = runs.map(r => strategyRow(r.st.name, r.s, r.s.weight >= goalW - 0.05, r === best));
      return finish(best.s, 'gruen', `+${fmt(amount, 1)} kg: ca. ${mo(best.s.week)} Monate auf dem schnellsten sauberen Weg.`,
        [startExp.why, `Gewählt: „${best.st.name}“.`, `Davon voraussichtlich ca. ${fmt(best.s.muscle, 1)} kg Muskeln.`, ...best.reasons], [], strategies);
    }
    const reqRate = (amount / c.weightKg / weeks) * 100;
    const st: Strategy = { name: 'Aufbau', prefix: 'cut', bulk: reqRate > bulkRate('lean_bulk', startExp.level, cfg) ? 'bulk' : 'lean_bulk', rateOverride: Math.max(reqRate, 0.05) };
    const sim = runStrategy(c, startBf, cfg, st, () => false, weeks);
    const gainKg = sim.s.weight - c.weightKg;
    const fatShare = gainKg > 0 ? sim.s.fatChange / gainKg : 0;
    const ampel: Ampel = reqRate > 0.75 || fatShare > 0.7 ? 'rot' : fatShare > 0.5 || reqRate > 0.5 ? 'gelb' : 'gruen';
    const reasons = [
      `Nötig: ${fmt(reqRate, 2)} % KG/Woche (${fmt((reqRate / 100) * c.weightKg, 2)} kg).`,
      `Davon voraussichtlich ca. ${fmt(sim.s.muscle, 1)} kg Muskel und ${fmt(gainKg - sim.s.muscle, 1)} kg Fett/Sonstiges (${fmt(fatShare * 100)} % Fettanteil).`,
      ...sim.reasons,
    ];
    if (sim.reasons.some(r => r.includes('erst Cut'))) warnings.push('Wegen des vorgeschalteten Cuts wird das Zielgewicht im Zeitraum evtl. nicht erreicht, ist aber die gesündere Reihenfolge.');
    const lean = runStrategy(c, startBf, cfg, { name: 'Lean', prefix: 'cut', bulk: 'lean_bulk' }, () => false, weeks);
    return finish(sim.s, ampel,
      ampel === 'gruen' ? 'Gewichtsziel realistisch mit gutem Muskelanteil.' : ampel === 'gelb' ? 'Gewichtsziel machbar, aber mit erhöhtem Fettanteil.' : 'Gewichtsziel nur mit viel Fettzunahme erreichbar.',
      reasons,
      [`Mit Lean Bulk realistisch: ca. ${lean.s.weight >= c.weightKg ? '+' : ''}${fmt(lean.s.weight - c.weightKg, 1)} kg Gewicht, davon ca. ${fmt(lean.s.muscle, 1)} kg Muskeln.`]);
  }

  // ---------------- Abnehmen / Ziel-KFA ----------------
  const reasons: string[] = [];
  let targetKg: number;
  if (g.type === 'kfa') {
    const t = g.targetBfPct ?? bf;
    if (t >= bf) {
      const s = new Sim(c, bf, cfg);
      for (let i = 0; i < Math.min(weeks, 4); i++) s.step('erhalt');
      return finish(s, 'gruen', `Ziel-KFA ${fmt(t, 1)} % liegt nicht unter dem aktuellen KFA (${fmt(bf, 1)} %): kein Cut nötig.`, [], []);
    }
    if (t < cfg.lowBf[c.sex]) warnings.push(`Ziel-KFA unter ${cfg.lowBf[c.sex]} %: nur kurzfristig (Wettkampf/Shooting) sinnvoll.`);
    const l = cfg.leanLossFraction, F = (c.weightKg * bf) / 100, W = c.weightKg;
    targetKg = (F - (t / 100) * W) / ((1 - l) - t / 100);
    reasons.push(`Für ${fmt(t, 1)} % KFA sind ca. ${fmt(targetKg, 1)} kg Abnahme nötig (Annahme: ${fmt(l * 100)} % des Verlusts aus Magermasse).`);
  } else {
    targetKg = g.amountKg ?? 0;
  }
  const goalW = c.weightKg - targetKg;
  const reachedGoal = (s: Sim) => (g.type === 'kfa' ? s.bf <= g.targetBfPct! + 0.05 : s.weight <= goalW + 0.05);
  const what = g.type === 'kfa' ? `${fmt(g.targetBfPct!, 1)} % KFA` : `−${fmt(targetKg, 1)} kg`;

  if (asap) {
    const fast = new Sim(c, bf, cfg);
    fast.fastestCut(() => reachedGoal(fast), cfg.maxPlanWeeks);
    const normal = new Sim(c, bf, cfg);
    normal.cut('normaler_cut', 0.7, () => reachedGoal(normal), cfg.maxPlanWeeks);
    if (fast.bf < cfg.lowBf[c.sex]) warnings.push(`End-KFA ca. ${fmt(fast.bf, 1)} %: unter ${cfg.lowBf[c.sex]} %.`);
    reasons.push(
      c.noHardCut ? 'Ohne harten Cut (Sicherheitsangabe im Profil).' : `Schnellster sicherer Weg: harter Cut höchstens ${cfg.maxHardCutWeeks} Wochen und nur bei ausreichendem KFA, danach normaler Cut, bei niedrigem KFA leichter Cut.`,
      `Diet Break: nach ${cfg.dietBreak.afterWeeks} Wochen Defizit ${cfg.dietBreak.lengthWeeks} Woche Erhalt.`,
    );
    const strategies = [strategyRow('Schnellster sicherer Weg', fast, true, true), strategyRow('Normaler Cut durchgehend', normal, true, false)];
    return finish(fast, fast.bf < cfg.lowBf[c.sex] ? 'gelb' : 'gruen', `${what}: ca. ${mo(fast.week)} Monate auf dem schnellsten sicheren Weg.`, reasons,
      [`Entspannter mit normalem Cut: ca. ${mo(normal.week)} Monate.`], strategies);
  }

  const s = new Sim(c, bf, cfg);
  const effectiveWeeks = weeks * cfg.dietBreak.afterWeeks / (cfg.dietBreak.afterWeeks + cfg.dietBreak.lengthWeeks);
  const reqRate = (targetKg / c.weightKg / effectiveWeeks) * 100;
  const highBf = bf >= cfg.hardCutHighRate.minBf[c.sex];
  const maxRate = highBf ? -cfg.hardCutHighRate.ratePctPerWeek : 1.0;
  const phase: PhaseId = reqRate <= 0.5 ? 'leichter_cut' : reqRate <= 0.75 ? 'normaler_cut' : 'harter_cut';
  const rate = Math.min(Math.max(reqRate, 0.3), maxRate);
  s.cut(phase, rate, () => reachedGoal(s), weeks);
  while (s.week < weeks) s.step('erhalt');
  let ampel: Ampel = reqRate <= 0.75 ? 'gruen' : reqRate <= maxRate ? 'gelb' : 'rot';
  if (phase === 'harter_cut' && s.hardWeeks > cfg.maxHardCutWeeks) {
    ampel = 'rot';
    warnings.push(`Nur mit hartem Cut über ${s.hardWeeks} Wochen machbar (empfohlen max. ${cfg.maxHardCutWeeks}).`);
  }
  if (c.noHardCut && phase === 'harter_cut') { ampel = 'rot'; warnings.push('Harter Cut laut Profil nicht empfohlen.'); }
  if (s.bf < cfg.lowBf[c.sex]) { ampel = 'rot'; warnings.push(`End-KFA ca. ${fmt(s.bf, 1)} %: unter ${cfg.lowBf[c.sex]} %.`); }
  reasons.push(`Nötig: ${fmt(reqRate, 2)} % KG/Woche (inkl. Diet Breaks alle ${cfg.dietBreak.afterWeeks} Wochen) → ${phaseConfig(phase, cfg).label}.`);
  if (reqRate > maxRate) reasons.push(`Maximal sinnvoll sind ca. ${fmt(maxRate, 2)} % KG/Woche.`);
  const normal = new Sim(c, bf, cfg);
  normal.cut('normaler_cut', 0.7, () => false, weeks);
  const need = new Sim(c, bf, cfg);
  need.cut('normaler_cut', 0.7, () => reachedGoal(need), cfg.maxPlanWeeks);
  const fast = new Sim(c, bf, cfg);
  fast.fastestCut(() => reachedGoal(fast), cfg.maxPlanWeeks);
  const alternatives = [
    `Mit normalem Cut (0,7 %/Woche) in ${fmt(months, 1)} Monaten realistisch: ca. ${fmt(c.weightKg - normal.weight, 1)} kg.`,
    `Mit normalem Cut braucht das Ziel ca. ${mo(need.week)} Monate, auf dem schnellsten sicheren Weg ca. ${mo(fast.week)} Monate (jeweils inkl. Diet Breaks).`,
  ];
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
