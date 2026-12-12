import { defaultConfig, type EngineConfig } from './config';
import { assessExperience, experienceLabel, experienceLevel, phaseConfig } from './phases';
import type { Experience, PhaseId, Sex } from './types';
import { fmt, round1 } from './util';

export type Ampel = 'gruen' | 'gelb' | 'rot';

/** Kundenwünsche, die den Weg beeinflussen */
export type Wish = 'immer_lean' | 'tempo_vor_optik' | 'nie_diaeten' | 'wenig_appetit' | 'kraft' | 'diet_breaks';

/** Zusatzwünsche entfallen: die App plant nach festen Regeln (kein Bulk außer bei Untergewicht). Typ bleibt für alte Daten. */
export const WISHES: { id: Wish; label: string; hint: string; for: 'aufbau' | 'abnehmen'; excludes?: Wish[] }[] = [];

/**
 * Ziel: jede Richtung optional; Zahl fehlt = offen (so viel wie sinnvoll).
 * Abnehmen offen = bis athletischer KFA. Alles offen = Planungszeitraum (12 Monate).
 */
export type MainGoalId = 'abnehmen' | 'formen' | 'aufbau' | 'halten' | 'aussehen';
/** Zielfigur in Alltagssprache (mehrere möglich) */
export type Look = 'schlanker' | 'flach' | 'bauchmuskeln' | 'straffer' | 'muskuloeser' | 'breiter' | 'po_beine';
export const LOOKS: { id: Look; label: string }[] = [
  { id: 'schlanker', label: 'Etwas schlanker' },
  { id: 'flach', label: 'Flacher Bauch' },
  { id: 'bauchmuskeln', label: 'Bauchmuskeln sichtbar' },
  { id: 'straffer', label: 'Straffer / definierter' },
  { id: 'muskuloeser', label: 'Muskulöser / sportlicher' },
  { id: 'breiter', label: 'Breiter (Schultern, Brust, Rücken)' },
  { id: 'po_beine', label: 'Mehr Po / Beine' },
];
/** Optionen, bei denen Muskelaufbau mit drin ist */
export const MUSCLE_LOOKS: Look[] = ['muskuloeser', 'breiter', 'po_beine'];
/** Ziel-KFA zu einer Zielfigur [Praxis]; undefined = kein KFA-Ziel (Muskel-Optionen) */
export function lookBf(look: Look, sex: Sex, bf: number, cfg: EngineConfig = defaultConfig): number | undefined {
  const l = cfg.plan.look;
  if (look === 'bauchmuskeln') return l.bauchmuskeln[sex];
  if (look === 'flach') return l.flach[sex];
  if (look === 'straffer') return cfg.plan.athleticBf[sex];
  if (look === 'schlanker') return Math.max(l.flach[sex], bf - l.schlankerPts);
  return undefined;
}
/** Trainings-Schwerpunkt aus der Zielfigur (nur Hinweis für den Coach) */
export function lookTraining(looks: Look[] = []): string | undefined {
  const t: string[] = [];
  if (looks.includes('breiter')) t.push('Oberkörper priorisieren (Schultern, Brust, Rücken)');
  if (looks.includes('po_beine')) t.push('Unterkörper priorisieren (Po, Beine)');
  return t.length ? `Training: ${t.join('; ')}.` : undefined;
}

export interface GoalInput {
  /** Hauptziel; fehlt es, wird es aus den Richtungen abgeleitet */
  main?: MainGoalId;
  muscle?: { kg?: number };
  /** weightKg = Zielgewicht absolut (sonst kg = so viel abnehmen) */
  loss?: { kg?: number; bfPct?: number; weightKg?: number };
  /** weightKg = Zielgewicht absolut (sonst kg = so viel zunehmen) */
  gain?: { kg?: number; weightKg?: number };
  /** Hauptziel „formen“: nicht unter dieses Gewicht */
  floorWeightKg?: number;
  /** Zielfigur in Alltagssprache (KFA-Zahl schlägt die KFA-Optionen) */
  looks?: Look[];
  /** Zeitraum in Wochen; fehlt er: so schnell wie möglich */
  weeks?: number;
  wishes?: Wish[];
  /** vom Coach gewählte Strategie (Name), sonst Empfehlung */
  strategy?: string;
  /** Gewünschter Endpunkt beim Aufbau: Abschluss-Cut bis zu diesem KFA bzw. Gewicht */
  end?: { bfPct?: number; weightKg?: number };
  /** Planungszeitraum, wenn der Aufbau offen ist (Standard 52 Wochen; bei laufendem Plan die Restwochen) */
  horizonWeeks?: number;
}

export interface GoalClient {
  sex: Sex;
  age: number;
  heightCm: number;
  weightKg: number;
  bodyFatPct?: number;
  trainingYears: number;
  /** Essstörung in der Vorgeschichte, Schwangerschaft/Stillzeit: Cut-Tempo begrenzt */
  noHardCut?: boolean;
  /** Rolle der laufenden Plan-Phase: ein laufender Mini-Cut wird bis zur Untergrenze zu Ende geführt */
  activeRole?: SegmentRole;
  /** Wochen im Defizit seit dem letzten Erhalt (für Diet Breaks) */
  weeksInDeficit?: number;
}

export type SegmentRole = 'aufbau' | 'mini_cut' | 'cut' | 'rekomp' | 'diet_break';

export interface PlanSegment {
  phase: PhaseId | 'diet_break';
  role: SegmentRole;
  label: string;
  startWeek: number;
  weeks: number;
  startWeight: number;
  endWeight: number;
  startBf: number;
  endBf: number;
  /** Ø Gewichtsänderung in % KG/Woche (negativ = Abnahme) */
  ratePct: number;
  /** Ø kcal über/unter dem Bedarf pro Tag */
  kcalDelta: number;
  /** wann die Phase endet */
  until: string;
}

export interface SeriesPoint { week: number; weightKg: number; bfPct: number; muscleKg: number }

export interface StrategyResult {
  name: string;
  weeks: number;
  muscleKg: number;
  endBfPct: number;
  fatChangeKg: number;
  fatGainedKg: number;
  maxBfPct: number;
  reached: boolean;
  chosen: boolean;
  recommended: boolean;
  /** Phasen dieses Wegs (für „Diesen Weg starten“) */
  timeline: PlanSegment[];
  /** Art des Wegs (gleiche Art = nur andere Überschuss-Stufe) */
  family: string;
}

export interface GoalPlan {
  ampel: Ampel;
  headline: string;
  reasons: string[];
  timeline: PlanSegment[];
  series: SeriesPoint[];
  totalWeeks: number;
  asap: boolean;
  /** alle Ziele offen: fester Planungszeitraum */
  horizon: boolean;
  end: { weightKg: number; bfPct: number; muscleKg: number; fatChangeKg: number; fatGainedKg: number; maxBfPct: number };
  alternatives: string[];
  strategies: StrategyResult[];
  /** Name der gewählten Strategie und ob der Coach sie überschrieben hat */
  chosen: string;
  overridden: boolean;
  /** Was die Wünsche kosten (nur für den Coach) */
  wishCost?: string;
  /** ohne Endpunkt: wo der Plan landet und was ein Abschluss-Cut kosten würde */
  endHint?: string;
  /** gesetzter Endpunkt (für die Anzeige) */
  endTarget?: { bfPct?: number; weightKg?: number };
  warnings: string[];
  bfEstimated: boolean;
  /** Entscheidungsweg: welche Regel gegriffen hat (nur für den Coach) */
  decision: string[];
  /** Realitäts-Check: Ziel in der Zeit nicht (ganz) machbar oder dauert lange; mit Gesprächshilfe */
  reality?: { text: string; talk: string };
  /** Ausblick auf die nächste Etappe (nur für den Coach) */
  outlook?: string;
  /** Trainings-Schwerpunkt aus der Zielfigur (Hinweis für den Coach) */
  trainingHint?: string;
  /** tatsächlich geplantes Hauptziel („aussehen“ wird nach KFA aufgelöst) */
  main: Exclude<MainGoalId, 'aussehen'>;
}

export const WEEKS_PER_MONTH = 4.345;

/** Deurenberg et al. 1991: KFA-Schätzung aus BMI, nur als Notlösung */
export function deurenbergBf(sex: Sex, bmi: number, age: number) {
  return 1.2 * bmi + 0.23 * age - 10.8 * (sex === 'm' ? 1 : 0) - 5.4;
}

/** Realistische maximale Muskelzunahme in kg pro Woche (Aragon-Modell) */
export function muscleKgPerWeek(
  sex: Sex, weightKg: number, level: Experience, which: 'min' | 'mid' | 'max', cfg: EngineConfig = defaultConfig,
) {
  const r = cfg.muscleGainPctPerMonth[level];
  const pct = which === 'min' ? r.min : which === 'max' ? r.max : (r.min + r.max) / 2;
  const f = sex === 'f' ? cfg.femaleMuscleFactor : 1;
  return ((pct / 100) * weightKg * f) / WEEKS_PER_MONTH;
}

/** Anteil des maximalen Muskelaufbaus bei einem Überschuss (kcal/Tag) */
export function surplusShare(surplus: number, level: Experience, cfg: EngineConfig = defaultConfig) {
  const r = cfg.plan.surplusResponse[level];
  return 1 - (1 - r.base) * Math.exp(-Math.max(0, surplus) / r.tau);
}

/** Praktische Obergrenze im Cut nach KFA */
export function cutRateCap(sex: Sex, bfPct: number, cfg: EngineConfig = defaultConfig) {
  let r = cfg.plan.cutRateCaps[0].rate;
  for (const c of cfg.plan.cutRateCaps) if (bfPct >= c.minBf[sex]) r = c.rate;
  return r;
}

/** Schnellstes sinnvolles Cut-Tempo: Fettmasse (Alpert) und KFA-Obergrenze */
export function bestCutRatePct(sex: Sex, weightKg: number, bfPct: number, cfg: EngineConfig = defaultConfig) {
  return Math.min(alpertRatePct(weightKg, bfPct, cfg), cutRateCap(sex, bfPct, cfg));
}

/** Schnellstes muskelschonendes Tempo in % KG/Woche (Alpert 2005) */
export function alpertRatePct(weightKg: number, bfPct: number, cfg: EngineConfig = defaultConfig) {
  const fatKg = (weightKg * bfPct) / 100;
  return ((cfg.plan.alpertKcalPerKgFat * fatKg * 7) / cfg.kcalPerKg / weightKg) * 100;
}

const STD_CUTS = ['Harter Cut', 'Normaler Cut', 'Leichter Cut'];
const cutPhaseFor = (rate: number): PhaseId => (rate >= 0.9 ? 'harter_cut' : rate >= 0.55 ? 'normaler_cut' : 'leichter_cut');

type Rate = 'min' | 'mid' | 'max';

class Sim {
  week = 0;
  fat: number;
  lean: number;
  startFat: number;
  muscle = 0;
  fatGained = 0;
  maxBf: number;
  miniCuts = 0;
  /** Woche, in der das Abnehm-Ziel erstmals erreicht war (Zeitraum-Planung) */
  lossHitWeek?: number;
  lossCheck?: () => boolean;
  /** Woche, ab der der Abschluss-Cut läuft */
  finalCutFrom?: number;
  timeline: PlanSegment[] = [];
  series: SeriesPoint[] = [];
  weeksInDeficit = 0;
  private c: GoalClient;
  private cfg: EngineConfig;
  private rate: Rate;
  private realBf: boolean;
  constructor(c: GoalClient, bf: number, cfg: EngineConfig, rate: Rate, realBf: boolean) {
    this.c = c; this.cfg = cfg; this.rate = rate; this.realBf = realBf;
    this.fat = (c.weightKg * bf) / 100;
    this.startFat = this.fat;
    this.lean = c.weightKg - this.fat;
    this.maxBf = bf;
    this.point();
  }
  get weight() { return this.fat + this.lean; }
  get bf() { return (this.fat / this.weight) * 100; }
  get fatChange() { return this.fat - this.startFat; }
  get exp() {
    return assessExperience({
      trainingYears: this.c.trainingYears + this.week / 52, sex: this.c.sex, heightCm: this.c.heightCm,
      ffmKg: this.realBf ? this.lean : undefined,
    }, this.cfg);
  }
  private point() { this.series.push({ week: this.week, weightKg: round1(this.weight), bfPct: round1(this.bf), muscleKg: round1(this.muscle) }); }
  /** Stufe für Aufbau im Defizit: bei hohem KFA nach Trainingsjahren (FFMI ist bei Übergewicht zu hoch) */
  deficitLevel(): Experience {
    return this.bf > this.cfg.plan.cutMuscleMinBf[this.c.sex] ? experienceLevel(this.c.trainingYears + this.week / 52, this.cfg) : this.exp.level;
  }
  /** maximal möglicher Muskelaufbau pro Woche (0 am natürlichen Limit) */
  maxMuscle(level?: Experience) {
    const e = this.exp;
    if (e.potential != null && e.potential >= 1) return 0;
    return muscleKgPerWeek(this.c.sex, this.weight, level ?? e.level, this.rate, this.cfg);
  }
  /** Cut-Tempo dieser Woche */
  cutRate(pace?: number, aboveAlpert = false) {
    const p = this.cfg.plan;
    let r = alpertRatePct(this.weight, this.bf, this.cfg);
    const cap = this.c.noHardCut || this.c.age < 18 ? p.guardedCutRatePct : cutRateCap(this.c.sex, this.bf, this.cfg);
    if (aboveAlpert) r = cap;
    r = Math.min(r, cap);
    if (pace != null) r = Math.min(r, Math.max(pace, 0.2));
    return Math.max(r, 0.15);
  }

  private record(phase: PlanSegment['phase'], role: SegmentRole, label: string, sw: number, sb: number, kcalDelta: number) {
    this.week++;
    this.maxBf = Math.max(this.maxBf, this.bf);
    if (this.lossHitWeek == null && this.lossCheck?.()) this.lossHitWeek = this.week;
    this.point();
    const last = this.timeline[this.timeline.length - 1];
    // Cuts zu einer Phase zusammenfassen (sonst entstehen Mini-Phasen wie „Harter Cut 1 Woche“, wenn das Tempo mit dem KFA sinkt)
    const std = (l: string) => STD_CUTS.includes(l);
    const mergeAny = role === 'mini_cut' || label === 'Abschluss-Cut' || label === 'Moderater Cut' || (role === 'cut' && std(label));
    const sameKind = !!last && last.role === role && (last.label === label || (role === 'cut' && std(last.label) && std(label)));
    if (last && (last.phase === phase || mergeAny) && sameKind && last.startWeek + last.weeks === this.week - 1) {
      // zusammengefasste Cuts: Phase (Protein/Tempo-Stufe) nach dem mittleren Tempo
      if (mergeAny) {
        last.phase = cutPhaseFor(Math.abs(((this.weight - last.startWeight) / last.startWeight / (last.weeks + 1)) * 100));
        if (std(last.label)) last.label = phaseConfig(last.phase as PhaseId, this.cfg).label;
      }
      last.kcalDelta = (last.kcalDelta * last.weeks + kcalDelta) / (last.weeks + 1);
      last.weeks++; last.endWeight = this.weight; last.endBf = this.bf;
      last.ratePct = ((last.endWeight - last.startWeight) / last.startWeight / last.weeks) * 100;
    } else {
      this.timeline.push({
        phase, role, label, startWeek: this.week - 1, weeks: 1, startWeight: sw, endWeight: this.weight, startBf: sb, endBf: this.bf,
        ratePct: ((this.weight - sw) / sw) * 100, kcalDelta, until: '',
      });
    }
  }

  build(phase: 'lean_bulk' | 'bulk', surplus: number) {
    const sw = this.weight, sb = this.bf;
    const p = this.cfg.plan;
    const energy = surplus * 7;
    const m = Math.min(this.maxMuscle() * surplusShare(surplus, this.exp.level, this.cfg), energy / p.kcalPerKgLean);
    const fat = (energy - m * p.kcalPerKgLean) / this.cfg.kcalPerKg;
    this.lean += m; this.muscle += m; this.fat += fat; this.fatGained += Math.max(0, fat);
    this.weeksInDeficit = 0;
    this.record(phase, 'aufbau', `${phase === 'lean_bulk' ? 'Lean Bulk' : 'Bulk'} +${surplus} kcal`, sw, sb, surplus);
  }

  cutStep(ratePct: number, role: 'cut' | 'mini_cut', muscleFactor?: Record<Experience, number>, label?: string) {
    const sw = this.weight, sb = this.bf;
    const p = this.cfg.plan, cfg = this.cfg;
    const loss = (ratePct / 100) * this.weight;
    const deficit = (loss * cfg.kcalPerKg) / 7;
    const alpert = p.alpertKcalPerKgFat * this.fat;
    const excess = Math.max(0, deficit / alpert - 1);
    const leanFrac = Math.min(p.leanLossMax, p.leanLossBase + p.leanLossPerExcess * excess);
    const lvl = this.deficitLevel();
    // moderates Defizit (Hauptziel „formen“): Muskelaufbau auch bei niedrigerem KFA möglich, sonst nur bei höherem KFA
    const gain = muscleFactor ? this.maxMuscle(lvl) * muscleFactor[lvl]
      : this.bf > p.cutMuscleMinBf[this.c.sex] ? this.maxMuscle(lvl) * cfg.muscleRateFactor.cut[lvl] : 0;
    const leanChange = -loss * leanFrac + gain;
    this.lean += leanChange; this.fat += -loss - leanChange;
    // Muskelverlust zählt nur über dem Grundanteil (der ist v. a. Wasser/Glykogen)
    this.muscle += gain - loss * (leanFrac - p.leanLossBase);
    this.weeksInDeficit++;
    const phase = cutPhaseFor(ratePct);
    const final = role === 'cut' && this.finalCutFrom != null;
    this.record(phase, role, role === 'mini_cut' ? 'Mini-Cut' : final ? 'Abschluss-Cut' : label ?? phaseConfig(phase, cfg).label, sw, sb, -deficit);
  }

  /** ratePct: Gewichtsverlust pro Woche in % (Standard: leichtes Defizit; 0 = Gewicht halten) */
  recomp(ratePct = this.cfg.recompRatePct) {
    const sw = this.weight, sb = this.bf;
    const cfg = this.cfg;
    const loss = (ratePct / 100) * this.weight;
    const lvl = this.deficitLevel();
    const m = this.maxMuscle(lvl) * cfg.muscleRateFactor.rekomp[lvl];
    this.lean += m; this.muscle += m; this.fat -= loss + m;
    this.record('rekomp', 'rekomp', 'Rekomposition', sw, sb, -(loss * cfg.kcalPerKg) / 7);
  }

  maintain() {
    const sw = this.weight, sb = this.bf;
    this.weeksInDeficit = 0;
    this.record('diet_break', 'diet_break', 'Diet Break (Erhalt)', sw, sb, 0);
  }

  /** Cut bis Bedingung, mit Diet Breaks nur auf Wunsch */
  cut(role: 'cut' | 'mini_cut', until: () => boolean, maxWeek: number, wishes: Set<Wish>, pace?: () => number | undefined, aboveAlpert = false) {
    const db = this.cfg.plan.dietBreak;
    while (this.week < maxWeek && !until()) {
      if (wishes.has('diet_breaks') && this.weeksInDeficit >= db.afterWeeks) {
        for (let i = 0; i < db.lengthWeeks && this.week < maxWeek; i++) this.maintain();
        continue;
      }
      this.cutStep(this.cutRate(pace?.(), aboveAlpert), role);
    }
  }
}

// ---------------------------------------------------------------------------

interface Strategy {
  name: string;
  kind: 'build' | 'cut' | 'recomp' | 'formen';
  build?: { phase: 'lean_bulk' | 'bulk'; surplus: number };
  prefix: 'none' | 'cut' | 'recomp';
  /** Aufbau bei hohem KFA ohne Cut vorneweg: Korridor ab dem aktuellen KFA */
  fromHigh?: boolean;
}

interface Targets { muscle?: number; lossW?: number; lossBf?: number; gainW?: number }

interface Ctx {
  c: GoalClient; bf: number; realBf: boolean; cfg: EngineConfig; wishes: Set<Wish>;
  main: MainGoalId;
  /** Hauptziel „formen“: nicht unter dieses Gewicht */
  floorW?: number;
  t: Targets; maxWeek: number; horizon: boolean; paced: boolean;
  /** Endpunkt (Abschluss-Cut) */
  end?: { bf?: number; w?: number };
  /** Zeitraum fest (Zeitraum-Modus oder Termin): Abschluss-Cut muss bis maxWeek fertig sein */
  fixed: boolean;
}

const endDone = (s: Sim, x: Ctx) => !x.end || ((x.end.bf == null || s.bf <= x.end.bf + 0.05) && (x.end.w == null || s.weight <= x.end.w + 0.05));

const hasNumeric = (t: Targets) => t.muscle != null || t.lossW != null || t.lossBf != null || t.gainW != null;
const hasLoss = (t: Targets) => t.lossW != null || t.lossBf != null;
const lossDone = (s: Sim, t: Targets) => (t.lossW == null || s.weight <= t.lossW + 0.05) && (t.lossBf == null || s.bf <= t.lossBf + 0.05);
const buildDone = (s: Sim, t: Targets) => (t.muscle == null || s.muscle >= t.muscle - 0.05) && (t.gainW == null || s.weight >= t.gainW - 0.05);
const allDone = (s: Sim, t: Targets) => hasNumeric(t) && lossDone(s, t) && buildDone(s, t);
/** Ziel im Sinne der Planung erreicht: im Zeitraum-Modus zählt, ob das Abnehm-Ziel unterwegs erreicht wurde */
const reachedGoal = (s: Sim, x: Ctx) => (x.horizon ? (!hasLoss(x.t) || s.lossHitWeek != null) : allDone(s, x.t)) && endDone(s, x);
const finished = (s: Sim, x: Ctx) => !x.horizon && allDone(s, x.t);

function corridor(st: Strategy, x: Ctx) {
  const p = x.cfg.plan;
  const k = st.build?.phase === 'bulk' ? p.corridor.bulk : x.wishes.has('immer_lean') ? p.corridor.leanStrict : p.corridor.lean;
  if (st.fromHigh) return { ceiling: x.bf + p.highStartRoomPts, floor: x.bf - 1 };
  return { ceiling: k.ceiling[x.c.sex], floor: k.floor[x.c.sex] };
}

function run(st: Strategy, x: Ctx, rate: Rate = 'mid', aboveAlpert = false, buildUntil?: number) {
  const s = new Sim(x.c, x.bf, x.cfg, rate, x.realBf);
  s.weeksInDeficit = x.c.weeksInDeficit ?? 0;
  const { t, maxWeek, wishes } = x;
  const { ceiling, floor } = corridor(st, x);
  const wantsBuild = x.horizon || t.muscle != null || t.gainW != null;
  // Tempo im Cut bei festem Zeitraum: nicht schneller als nötig (muskelschonender)
  const pace = () => {
    if (!x.paced) return undefined;
    const left = maxWeek - s.week;
    if (left <= 0) return undefined;
    let need = 0;
    if (t.lossW != null) need = Math.max(need, ((s.weight - t.lossW) / s.weight / left) * 100);
    if (t.lossBf != null) {
      // nötige Abnahme für den Ziel-KFA (Annahme: Grundanteil Magermasse am Verlust)
      const l = x.cfg.plan.leanLossBase, tb = t.lossBf / 100;
      const kg = Math.max(0, (s.fat - tb * s.weight) / (1 - l - tb));
      need = Math.max(need, (kg / s.weight / left) * 100);
    }
    return need * 1.1 + 0.02;
  };
  let stall = 0;
  if (hasLoss(t)) {
    s.lossCheck = () => lossDone(s, t);
    if (lossDone(s, t)) s.lossHitWeek = 0;
  }

  // Hauptziel „formen“ / „halten“: zum Ziel und dann fertig (kein Aufbau hinterher)
  if (x.main === 'formen' || x.main === 'halten') {
    if (st.kind === 'formen') runFormen(s, x, pace, aboveAlpert);
    else {
      const cap = x.horizon ? maxWeek : Math.min(maxWeek, 104);
      while (s.week < cap && !(hasLoss(t) && lossDone(s, t))) s.recomp(x.floorW != null && s.weight <= x.floorW + 0.05 ? 0 : undefined);
    }
    annotate(s, x, ceiling, floor);
    return s;
  }

  // laufender Mini-Cut: bis zur Untergrenze zu Ende führen (sonst würde der Plan nach einer Woche wieder Aufbau sagen)
  if (x.c.activeRole === 'mini_cut' && st.kind === 'build' && s.bf > floor) {
    s.miniCuts++;
    s.cut('mini_cut', () => s.bf <= floor, maxWeek, wishes, undefined, aboveAlpert);
  }
  if (st.prefix === 'cut') s.cut('cut', () => (hasLoss(t) ? lossDone(s, t) : s.bf <= floor) || allDone(s, t), maxWeek, wishes, pace, aboveAlpert);
  if (st.prefix === 'recomp') {
    const until = Math.min(maxWeek, 26);
    while (s.week < until && s.bf > ceiling && !finished(s, x)) s.recomp();
  }

  const stopAt = buildUntil ?? maxWeek;
  while (s.week < stopAt && !finished(s, x)) {
    if (st.kind === 'recomp') {
      if (!x.horizon && (buildDone(s, t) && !lossDone(s, t) || s.week >= 104)) s.cut('cut', () => lossDone(s, t), maxWeek, wishes, pace, aboveAlpert);
      else s.recomp();
      if (!x.horizon && lossDone(s, t) && buildDone(s, t)) break;
      continue;
    }
    if (st.kind === 'cut' || !wantsBuild || (buildDone(s, t) && !x.horizon)) {
      // nur noch Abnehmen übrig
      if (lossDone(s, t)) break;
      s.cut('cut', () => lossDone(s, t), maxWeek, wishes, pace, aboveAlpert);
      continue;
    }
    if (s.bf >= ceiling - 0.05) {
      if (wishes.has('nie_diaeten')) {
        while (s.week < maxWeek && s.bf > ceiling - 1 && !allDone(s, t)) s.recomp();
      } else {
        s.miniCuts++;
        s.cut('mini_cut', () => s.bf <= floor, maxWeek, wishes, undefined, aboveAlpert);
      }
      continue;
    }
    const before = s.muscle;
    s.build(st.build!.phase, st.build!.surplus);
    stall = s.muscle - before < 0.002 && t.gainW == null ? stall + 1 : 0;
    if (stall > 8) break; // natürliches Limit
  }
  // Abschluss-Cut auf den gewünschten Endpunkt
  if (x.end && !endDone(s, x)) {
    s.finalCutFrom = s.week;
    s.cut('cut', () => endDone(s, x), x.fixed ? maxWeek : x.cfg.plan.maxWeeks, wishes, undefined, aboveAlpert);
  }
  annotate(s, x, ceiling, floor);
  return s;
}

/**
 * Moderates Defizit mit Muskelaufbau: höchstens ca. 500 kcal/Tag bzw. 0,7 % KG/Woche (Murphy & Koehler 2022, Garthe 2011).
 * Zielgewicht erreicht, KFA noch nicht: Rekomposition (Gewicht hält).
 */
function runFormen(s: Sim, x: Ctx, pace: () => number | undefined, fast: boolean) {
  const { t, maxWeek, wishes, cfg } = x;
  const f = cfg.plan.formen, db = cfg.plan.dietBreak;
  let recompWeeks = 0;
  while (s.week < maxWeek && !lossDone(s, t)) {
    if (x.floorW != null && s.weight <= x.floorW + 0.05) {
      if (recompWeeks++ >= f.maxRecompWeeks) break;
      s.recomp(0); // Zielgewicht hält, Fett wird gegen Muskeln getauscht
      continue;
    }
    if (wishes.has('diet_breaks') && s.weeksInDeficit >= db.afterWeeks) {
      for (let i = 0; i < db.lengthWeeks && s.week < maxWeek; i++) s.maintain();
      continue;
    }
    let r = s.cutRate(pace(), fast);
    if (!fast) r = Math.min(r, f.maxRatePct, ((f.maxDeficitKcal * 7) / cfg.kcalPerKg / s.weight) * 100);
    if (x.floorW != null) r = Math.min(r, Math.max(0.05, ((s.weight - x.floorW) / s.weight) * 100));
    s.cutStep(r, 'cut', fast ? undefined : f.muscleFactor, 'Moderater Cut');
  }
}

/** „Bis wann“ je Phase */
function annotate(s: Sim, x: Ctx, ceiling: number, floor: number) {
  const tl = s.timeline;
  tl.forEach((seg, i) => {
    seg.kcalDelta = Math.round(seg.kcalDelta / 10) * 10;
    const next = tl[i + 1];
    if (s.finalCutFrom != null && seg.startWeek >= s.finalCutFrom && seg.role === 'cut') {
      const e = x.end!;
      seg.until = next ? 'Tempo sinkt mit dem KFA' : `Endpunkt ${e.bf != null ? `ca. ${fmt(e.bf)} % KFA` : ''}${e.bf != null && e.w != null ? ' / ' : ''}${e.w != null ? `${fmt(e.w, 1)} kg` : ''} erreicht`;
      return;
    }
    if (s.finalCutFrom != null && next && next.startWeek >= s.finalCutFrom && next.role === 'cut' && seg.role !== 'cut') {
      seg.until = 'dann Abschluss-Cut';
      return;
    }
    if (!next) seg.until = finished(s, x) ? 'Ziel erreicht' : x.horizon || !x.paced ? 'Ende des Zeitraums' : 'Termin';
    else if (seg.role === 'aufbau' && (next.role === 'mini_cut' || next.role === 'rekomp')) seg.until = `bis KFA ca. ${fmt(ceiling)} %`;
    else if (seg.role === 'mini_cut' && next.role !== 'mini_cut') seg.until = `zurück auf ca. ${fmt(floor)} % KFA`;
    else if (next.role === 'diet_break') seg.until = `${x.cfg.plan.dietBreak.afterWeeks} Wochen Defizit, dann Pause`;
    else if (seg.role === 'diet_break') seg.until = '1 Woche auf Erhalt';
    else if (seg.role === next.role) seg.until = 'Tempo sinkt mit dem KFA';
    else if (seg.role === 'cut' && next.role === 'aufbau') seg.until = hasLoss(x.t) ? 'Abnehm-Ziel erreicht' : `bis KFA ca. ${fmt(floor)} %`;
    else if (seg.role === 'rekomp' && next.role === 'aufbau') seg.until = `bis KFA ca. ${fmt(ceiling)} %`;
    else if (seg.role === 'aufbau' && next.role === 'cut') seg.until = 'Aufbau-Ziel erreicht, dann Fett runter';
    else if (seg.role === 'rekomp' && next.role === 'cut') seg.until = 'Aufbau-Ziel erreicht, dann Fett runter';
    else seg.until = '';
  });
}

/** Untergewicht (BMI unter 18,5, WHO): hier ist ein größerer Überschuss sinnvoll */
const underweight = (c: GoalClient) => c.weightKg / (c.heightCm / 100) ** 2 < 18.5;

function candidates(x: Ctx): Strategy[] {
  const { cfg, wishes } = x;
  const p = cfg.plan;
  const out: Strategy[] = [];
  if (x.main === 'abnehmen') return [{ name: 'Cut, schnellstes muskelschonendes Tempo', kind: 'cut', prefix: 'none' }];
  if (x.main === 'formen') return [
    { name: 'Moderates Defizit mit Muskelaufbau', kind: 'formen', prefix: 'none' },
    { name: 'Rekomposition (Gewicht halten)', kind: 'recomp', prefix: 'none' },
  ];
  if (x.main === 'halten') return [{ name: 'Rekomposition (Gewicht halten)', kind: 'recomp', prefix: 'none' }];
  // Aufbau: Lean Bulk ist der Normalfall; Bulk nur bei Untergewicht
  const small = wishes.has('immer_lean') || wishes.has('wenig_appetit');
  const bulkOk = underweight(x.c);
  const lean = p.leanBulkSurplus.filter(v => !small || v <= p.smallSurplusMax);
  const bulk = bulkOk ? p.bulkSurplus : [];
  const builds = [...lean.map(v => ({ phase: 'lean_bulk' as const, surplus: v })), ...bulk.map(v => ({ phase: 'bulk' as const, surplus: v }))];
  // hoher KFA: direkter Weg, kein Cut vorneweg – entweder erst Rekomposition oder Lean Bulk ab dem aktuellen KFA (schnellerer gewinnt)
  const high = x.bf > p.corridor.lean.ceiling[x.c.sex];
  for (const b of builds) {
    const nm = `${b.phase === 'lean_bulk' ? 'Lean Bulk' : 'Bulk'} +${b.surplus} kcal`;
    if (high) {
      out.push({ name: `Rekomp → ${nm}`, kind: 'build', build: b, prefix: 'recomp' });
      out.push({ name: `${nm} (ab aktuellem KFA)`, kind: 'build', build: b, prefix: 'none', fromHigh: true });
    } else out.push({ name: nm, kind: 'build', build: b, prefix: 'none' });
  }
  return out;
}

function score(s: Sim, st: Strategy, x: Ctx) {
  const p = x.cfg.plan;
  const w = x.wishes;
  const fw = w.has('tempo_vor_optik') ? p.fatWeight.tempo : w.has('immer_lean') ? p.fatWeight.lean : w.has('kraft') ? p.fatWeight.normal / 2 : p.fatWeight.normal;
  const bulkPenalty = st.build?.phase === 'bulk' && !w.has('tempo_vor_optik') && !w.has('kraft') && !underweight(x.c) ? p.bulkPenaltyWeeks : 0;
  const reached = reachedGoal(s, x);
  // Ziel nicht erreicht: nach Fortschritt sortieren, immer hinter erreichten
  const miss = reached ? 0 : 10000 - s.muscle * 100 - (x.t.lossW != null ? (x.c.weightKg - s.weight) * 10 : 0) - (x.t.lossBf != null ? (x.bf - s.bf) * 10 : 0);
  // Zeitraum: Abnehm-Ziel früher erreicht ist besser
  return miss + (x.horizon && hasLoss(x.t) ? (s.lossHitWeek ?? s.week) : s.week) + fw * s.fatGained - p.muscleWeight * s.muscle + bulkPenalty;
}

interface Run { st: Strategy; s: Sim; sc: number }
interface Solved { best: Run; runs: Run[]; recommended: Run; overridden: boolean }

/**
 * Lauf mit Endpunkt bei festem Zeitraum: Aufbau so früh beenden, dass der Abschluss-Cut genau bis zum Ende fertig ist.
 */
function runEnd(st: Strategy, x: Ctx, rate: Rate = 'mid', aboveAlpert = false) {
  const first = run(st, x, rate, aboveAlpert);
  if (!x.end || !x.fixed || endDone(first, x)) return first;
  const at = (k: number) => run(st, x, rate, aboveAlpert, x.maxWeek - k);
  // Startschätzung aus dem Abstand zum Endpunkt (ca. 0,6 %-Pkt. KFA bzw. 0,7 % KG pro Woche), dann verdoppeln und halbieren
  const gapBf = x.end.bf != null ? (first.bf - x.end.bf) / 0.6 : 0;
  const gapW = x.end.w != null ? ((first.weight - x.end.w) / first.weight) * 100 / 0.7 : 0;
  let lo = 0, hi = Math.min(x.maxWeek, Math.max(1, Math.round(Math.max(gapBf, gapW))));
  let hiRun = at(hi);
  while (!endDone(hiRun, x) && hi < x.maxWeek) { lo = hi; hi = Math.min(x.maxWeek, hi * 2); hiRun = at(hi); }
  if (!endDone(hiRun, x)) return hiRun;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    const r = at(mid);
    if (endDone(r, x)) { hi = mid; hiRun = r; } else lo = mid;
  }
  return hiRun;
}

function solve(x: Ctx, override?: string, aboveAlpert = false): Solved {
  const runs = candidates(x).map(st => { const s = runEnd(st, x, 'mid', aboveAlpert); return { st, s, sc: score(s, st, x) }; });
  runs.sort((a, b) => a.sc - b.sc);
  const recommended = runs[0];
  const ov = override ? runs.find(r => r.st.name === override) : undefined;
  return { best: ov ?? recommended, runs, recommended, overridden: !!ov && ov !== recommended };
}

// ---------------------------------------------------------------------------

export function planGoal(c: GoalClient, g: GoalInput, cfg: EngineConfig = defaultConfig): GoalPlan {
  const p = cfg.plan;
  const warnings: string[] = [];
  let bf = c.bodyFatPct;
  const bfEstimated = bf == null;
  if (bf == null) {
    bf = deurenbergBf(c.sex, c.weightKg / (c.heightCm / 100) ** 2, c.age);
    warnings.push(`Kein KFA vorhanden: grob aus dem BMI geschätzt (${fmt(bf, 1)} %, Deurenberg 1991). Bei muskulösen Personen deutlich zu hoch. Für einen genauen Plan KFA messen.`);
  }
  const wishes = new Set(g.wishes ?? []);
  const decision: string[] = [];
  const kfaTxt = `KFA ${fmt(bf, 1)} %${bfEstimated ? ' (geschätzt)' : ''}`;
  // Ziel-KFA: Zahl schlägt Zielfigur
  const looks = g.looks ?? [];
  const lookBfs = looks.map(l => lookBf(l, c.sex, bf!, cfg)).filter((v): v is number => v != null);
  const wantBf = g.loss?.bfPct || (lookBfs.length ? Math.min(...lookBfs) : undefined);
  const muscleLook = looks.some(l => MUSCLE_LOOKS.includes(l));
  if (looks.length) decision.push(`Zielfigur: ${looks.map(l => LOOKS.find(x => x.id === l)?.label).join(', ')}${wantBf != null && !g.loss?.bfPct ? ` → Ziel-KFA ca. ${fmt(wantBf, 1)} %` : ''}${muscleLook ? ' · Muskelaufbau ist mit drin' : ''}.`);
  const trainingHint = lookTraining(looks);
  if (trainingHint) decision.push(trainingHint);
  // Hauptziel (altes Format: aus den Richtungen abgeleitet)
  const asked: MainGoalId = g.main ?? (g.loss && (g.muscle || g.gain) ? 'formen' : g.loss ? 'abnehmen' : g.muscle || g.gain ? 'aufbau' : 'halten');
  let main: Exclude<MainGoalId, 'aussehen'>;
  let outlook: string | undefined;
  let stageBf: number | undefined; // Etappenziel bei „besser aussehen“
  if (asked === 'aussehen' && muscleLook) {
    // „muskulöser / breiter / mehr Po“: bei zu viel Körperfett Abnehmen + Muskeln, sonst Lean Bulk
    const ceil = p.corridor.lean.ceiling[c.sex], target = wantBf ?? p.athleticBf[c.sex], high = p.aussehen.highBf[c.sex];
    if (bf > high) {
      // viel Körperfett: erst zügig abnehmen (Muskelaufbau im Cut ist bei hohem KFA ohnehin möglich)
      main = 'abnehmen'; stageBf = Math.max(p.aussehen.cutToBf[c.sex], target);
      decision.push(`Muskulöser aussehen bei ${kfaTxt} (über ${high} %): erst abnehmen bis ca. ${fmt(stageBf)} % KFA.`);
      outlook = `Danach: Abnehmen + Muskeln aufbauen bis ca. ${fmt(target)} % KFA, dann Lean Bulk. Die App schlägt den nächsten Schritt vor, sobald er fällig ist.`;
    } else if (bf > ceil || (wantBf != null && bf > wantBf + 0.5)) {
      main = 'formen'; stageBf = target;
      decision.push(`Muskulöser aussehen bei ${kfaTxt}: erst Abnehmen + Muskeln aufbauen bis ca. ${fmt(target)} % KFA.`);
      outlook = 'Danach: Lean Bulk (Muskeln aufbauen, schlank bleiben). Die App schlägt den Wechsel vor, sobald er fällig ist.';
    } else {
      main = 'aufbau';
      decision.push(`Muskulöser aussehen bei ${kfaTxt}: schlank genug, also Lean Bulk.`);
    }
  } else if (asked === 'aussehen') {
    const high = p.aussehen.highBf[c.sex], athletic = wantBf ?? p.athleticBf[c.sex];
    if (bf > high) {
      main = 'abnehmen'; stageBf = Math.max(p.aussehen.cutToBf[c.sex], athletic);
      decision.push(`Besser aussehen bei ${kfaTxt} (über ${high} %): erst abnehmen bis ca. ${fmt(stageBf)} % KFA.`);
      outlook = `Danach: Abnehmen + Muskeln aufbauen bis ca. ${fmt(athletic)} % KFA, anschließend Lean Bulk. Die App schlägt den nächsten Schritt vor, sobald er fällig ist.`;
    } else if (bf > athletic + 0.5) {
      main = 'formen'; stageBf = athletic;
      decision.push(`Besser aussehen bei ${kfaTxt}: Abnehmen + Muskeln aufbauen bis ca. ${fmt(athletic)} % KFA.`);
      outlook = 'Danach: Lean Bulk (Muskeln aufbauen, schlank bleiben). Die App schlägt den Wechsel vor, sobald er fällig ist.';
    } else {
      main = 'aufbau';
      decision.push(`Besser aussehen bei ${kfaTxt}: schon schlank, also Muskeln aufbauen (Lean Bulk).`);
    }
  } else {
    main = asked;
    const label: Record<string, string> = { abnehmen: 'Abnehmen', formen: 'Abnehmen + Muskeln aufbauen', aufbau: 'Muskeln aufbauen', halten: 'Halten / Rekomposition' };
    decision.push(`Hauptziel: ${label[main]} (${kfaTxt}).`);
  }
  const t: Targets = {};
  let floorW: number | undefined;
  if (main === 'aufbau') {
    if (g.muscle?.kg != null && g.muscle.kg > 0) t.muscle = g.muscle.kg;
    const gw = g.gain?.weightKg ?? (g.gain?.kg != null && g.gain.kg > 0 ? c.weightKg + g.gain.kg : undefined);
    if (gw != null && gw > c.weightKg + 0.05) t.gainW = gw;
  } else {
    const lw = asked === 'aussehen' ? undefined : g.loss?.weightKg ?? (g.loss?.kg != null && g.loss.kg > 0 ? c.weightKg - g.loss.kg : undefined);
    const tb = stageBf ?? wantBf;
    if (tb != null && tb > 0) t.lossBf = tb;
    if (main === 'abnehmen') {
      if (lw != null && lw < c.weightKg - 0.05) t.lossW = lw;
      if (t.lossW == null && t.lossBf == null) t.lossBf = Math.min(p.athleticBf[c.sex], bf);
    }
    if (main === 'formen') {
      if (t.lossBf == null) t.lossBf = Math.min(p.athleticBf[c.sex], bf);
      floorW = g.floorWeightKg ?? lw;
    }
    if (t.lossBf != null && t.lossBf >= bf - 0.05) {
      if (main !== 'halten') warnings.push(`Ziel-KFA ${fmt(t.lossBf, 1)} % liegt nicht unter dem aktuellen KFA (${fmt(bf, 1)} %): kein Defizit nötig.`);
      if (main === 'halten') delete t.lossBf; else t.lossBf = bf;
    }
    if (t.lossBf != null && t.lossBf < cfg.lowBf[c.sex]) warnings.push(`Ziel-KFA unter ${cfg.lowBf[c.sex]} %: nur kurzfristig (Wettkampf/Shooting) sinnvoll.`);
    if (floorW != null && floorW >= c.weightKg - 0.05 && main === 'formen') warnings.push(`Zielgewicht ${fmt(floorW, 1)} kg ist schon erreicht: Rekomposition bei gleichem Gewicht.`);
  }

  const asap = g.weeks == null;
  // offenes Ziel (Aufbau ohne Zahl, Halten ohne Ziel-KFA) → rollierender Planungszeitraum
  const horizon = !hasNumeric(t);
  const maxWeek = asap ? (horizon ? Math.max(1, Math.round(g.horizonWeeks ?? p.horizonWeeks)) : p.maxWeeks) : Math.max(1, Math.round(g.weeks!));
  // „besser aussehen“ mit Termin: nicht künstlich verlangsamen, sondern bis zum Termin so viel wie möglich (nächster Schritt folgt)
  const paced = !asap && asked !== 'aussehen' && (main === 'abnehmen' || main === 'formen');
  const buildGoal = main === 'aufbau';
  const end = buildGoal && g.end && (g.end.bfPct || g.end.weightKg) ? { bf: g.end.bfPct || undefined, w: g.end.weightKg || undefined } : undefined;
  const x: Ctx = { c, bf, realBf: !bfEstimated, cfg, wishes, main, floorW, t, maxWeek, horizon, paced, end, fixed: horizon || !asap };

  let solved = solve(x, g.strategy);
  let aboveAlpert = false;
  // fester Zeitraum beim Abnehmen nicht erreichbar → prüfen, ob es mit mehr Tempo (über dem muskelschonenden Limit) ginge
  if (!asap && !allDone(solved.best.s, t) && hasLoss(t)) {
    const faster = solve(x, g.strategy, true);
    if (allDone(faster.best.s, t)) { solved = faster; aboveAlpert = true; }
  }
  // Zeit vor Perfektion: bremst das Mindestgewicht stark (nur über lange Rekomposition erreichbar), zählt der KFA
  let floorNote: string | undefined;
  if (main === 'formen' && floorW != null && asap) {
    const free = solve({ ...x, floorW: undefined }, g.strategy);
    const fw = free.best.s.week, sw = solved.best.s.week;
    if (allDone(free.best.s, t) && (!allDone(solved.best.s, t) || sw > Math.max(fw * 1.5, fw + 8))) {
      floorNote = `Gewicht ${fmt(floorW, 1)} kg und ${fmt(t.lossBf!, 1)} % KFA passen nicht schnell zusammen (nur über lange Rekomposition, ca. ${fmt(sw / WEEKS_PER_MONTH, 1)} Monate). Zeit geht vor: Der KFA zählt, Ende bei ca. ${fmt(free.best.s.weight, 1)} kg nach ca. ${fmt(fw / WEEKS_PER_MONTH, 1)} Monaten.`;
      solved = free; floorW = undefined; x.floorW = undefined;
    }
  }
  const { best, runs, recommended, overridden } = solved;
  const s = best.s;
  if (floorNote) { warnings.push(floorNote); decision.push('Zielgewicht und Ziel-KFA passen nicht schnell zusammen: Zeit geht vor, der KFA zählt.'); }
  decision.push(asap ? (horizon ? `Zeit: kein Zielwert, also rollierend die nächsten ${maxWeek} Wochen.` : 'Zeit: so schnell wie sinnvoll, der Plan endet am Ziel.') : `Zeit: ${fmt(maxWeek / WEEKS_PER_MONTH, 1)} Monate vorgegeben.`);
  if (main === 'aufbau' && best.st.fromHigh) decision.push(`KFA über ${fmt(p.corridor.lean.ceiling[c.sex])} %: kein Cut vorneweg, Lean Bulk ab dem aktuellen KFA (höchstens ca. +${p.highStartRoomPts} %-Punkte, dann kurzer Mini-Cut).`);
  if (main === 'aufbau' && best.st.prefix === 'recomp') decision.push(`KFA über ${fmt(p.corridor.lean.ceiling[c.sex])} %: erst Rekomposition, dann Lean Bulk (kein Bulk, kein langer Cut vorneweg).`);
  if (best.st.build?.phase === 'bulk') decision.push('Untergewicht (BMI unter 18,5): größerer Überschuss (Bulk) sinnvoll.');
  decision.push(`Gewählter Weg: ${best.st.name}${overridden ? ' (von dir gewählt)' : ''}.`);
  const reached = reachedGoal(s, x);

  const startExp = assessExperience({ trainingYears: c.trainingYears, sex: c.sex, heightCm: c.heightCm, ffmKg: bfEstimated ? undefined : c.weightKg * (1 - bf / 100) }, cfg);
  const mo = (w: number) => fmt(w / WEEKS_PER_MONTH, w / WEEKS_PER_MONTH < 10 ? 1 : 0);
  const months = maxWeek / WEEKS_PER_MONTH;
  const signed = (v: number) => `${v >= 0 ? '+' : '−'}${fmt(Math.abs(v), 1)}`;

  // ---- Texte ----
  const parts: string[] = [];
  if (t.lossW != null) parts.push(`−${fmt(c.weightKg - t.lossW, 1)} kg`);
  if (t.lossBf != null && t.lossBf < bf) parts.push(`${fmt(t.lossBf, 1)} % KFA`);
  if (floorW != null) parts.push(`nicht unter ${fmt(floorW, 1)} kg`);
  if (t.muscle != null) parts.push(`+${fmt(t.muscle, 1)} kg Muskeln`);
  if (t.gainW != null) parts.push(`+${fmt(t.gainW - c.weightKg, 1)} kg Gewicht`);
  const goalText = parts.join(' und ') || 'Ziel';
  const extra: string[] = [];
  if ((main === 'aufbau' && t.muscle == null && !horizon) || main === 'formen' || main === 'abnehmen') extra.push(Math.abs(s.muscle) < 0.1 ? 'Muskeln bleiben erhalten' : `dabei ca. ${signed(s.muscle)} kg Muskeln`);
  if (main === 'formen' || main === 'abnehmen') extra.push(`Ende bei ca. ${fmt(s.weight, 1)} kg`);
  if (g.gain && t.gainW == null && t.muscle != null) extra.push(`Gewicht ${signed(s.weight - c.weightKg)} kg`);

  let ampel: Ampel = 'gruen';
  let headline: string;
  const alternatives: string[] = [];

  // Spanne je nach Veranlagung (nur wenn Muskeln eine Rolle spielen)
  const muscleRelevant = main === 'aufbau' || main === 'formen';
  const lo = muscleRelevant ? runEnd(best.st, x, 'max', aboveAlpert) : undefined;
  const hi = muscleRelevant ? runEnd(best.st, x, 'min', aboveAlpert) : undefined;

  if (horizon) {
    headline = `In ${mo(maxWeek)} Monaten realistisch: ca. ${signed(s.muscle)} kg Muskeln, Gewicht ${signed(s.weight - c.weightKg)} kg, KFA ${fmt(bf, 1)} → ${fmt(s.bf, 1)} %.`;
    if (hasLoss(t)) {
      if (s.lossHitWeek === 0) headline += ` ${goalText}: bereits erreicht.`;
      else if (s.lossHitWeek != null) headline += ` ${goalText} nach ca. ${mo(s.lossHitWeek)} Monaten erreicht.`;
      else { ampel = 'rot'; headline += ` ${goalText} wird im Zeitraum nicht erreicht.`; }
    }
    if (lo && hi) alternatives.push(`Je nach Veranlagung ca. ${fmt(hi.muscle, 1)}–${fmt(lo.muscle, 1)} kg Muskeln.`);
  } else if (asap) {
    if (reached) {
      headline = `${goalText}: ca. ${mo(s.week)} Monate${extra.length ? `, ${extra.join(', ')}` : ''}.`;
      if (lo && hi && t.muscle != null && allDone(lo, t) && allDone(hi, t)) alternatives.push(`Je nach Veranlagung ca. ${mo(lo.week)}–${mo(hi.week)} Monate.`);
    } else {
      ampel = 'rot';
      headline = `${goalText}: natürlich vermutlich nicht erreichbar (max. ca. ${fmt(s.muscle, 1)} kg Muskeln).`;
      warnings.push(`Natürliches Limit: Mit dem Modell sind ca. ${fmt(s.muscle, 1)} kg Muskeln erreichbar.`);
    }
  } else {
    if (reached) {
      ampel = aboveAlpert ? 'gelb' : 'gruen';
      const early = s.week < maxWeek - 1 ? ` (Ziel nach ca. ${mo(s.week)} Monaten erreicht)` : '';
      headline = aboveAlpert
        ? `${goalText} in ${fmt(months, 1)} Monaten: machbar, aber nur schneller als muskelschonend${extra.length ? `, ${extra.join(', ')}` : ''}.`
        : `${goalText} in ${fmt(months, 1)} Monaten: realistisch${early}${extra.length ? `, ${extra.join(', ')}` : ''}.`;
      if (aboveAlpert) warnings.push('Das Tempo liegt über dem muskelschonenden Limit (Alpert-Regel): mehr Muskelverlust wahrscheinlich. Protein hoch halten, Training schwer halten.');
    } else if (lo && allDone(lo, t)) {
      ampel = 'gelb';
      headline = `${goalText} in ${fmt(months, 1)} Monaten: ambitioniert, nur mit sehr guter Veranlagung.`;
    } else {
      ampel = 'rot';
      headline = `${goalText} in ${fmt(months, 1)} Monaten: unrealistisch.`;
    }
    if (ampel !== 'gruen') {
      const free = solve({ ...x, maxWeek: p.maxWeeks, paced: false });
      if (allDone(free.best.s, t)) alternatives.push(`Ohne Zeitvorgabe braucht das Ziel ca. ${mo(free.best.s.week)} Monate.`);
      const got: string[] = [];
      if (g.muscle) got.push(`${fmt(s.muscle, 1)} kg Muskeln`);
      if (g.loss || g.gain) got.push(`Gewicht ${signed(s.weight - c.weightKg)} kg, KFA ${fmt(s.bf, 1)} %`);
      alternatives.push(`In ${fmt(months, 1)} Monaten realistisch: ${got.join(', ')}.`);
    }
  }

  // Zielgewicht verlängert den Weg (Rekomposition nötig): zum Vergleich ohne Gewichtsgrenze
  if (main === 'formen' && floorW != null && s.timeline.some(seg => seg.role === 'rekomp')) {
    const free = solve({ ...x, floorW: undefined }).best.s;
    if (lossDone(free, t) && free.week < s.week - 2) warnings.push(`Das Mindestgewicht bremst: ohne Zielgewicht-Grenze ${fmt(t.lossBf!, 1)} % KFA schon nach ca. ${mo(free.week)} statt ${mo(s.week)} Monaten, dann bei ca. ${fmt(free.weight, 1)} kg (${signed(free.muscle)} kg Muskeln). Zielgewicht im Ziel ändern oder entfernen, wenn das okay ist.`);
  }

  if (end && reached) headline = headline.replace(/\.$/, '') + ` – inkl. Abschluss-Cut, Ende bei ca. ${fmt(s.bf, 1)} % KFA / ${fmt(s.weight, 1)} kg.`;
  else if (end && !reached && ampel === 'gruen') { ampel = 'gelb'; warnings.push(`Endpunkt (${end.bf != null ? `${fmt(end.bf)} % KFA` : `${fmt(end.w!, 1)} kg`}) wird im Zeitraum nicht ganz erreicht: Ende bei ca. ${fmt(s.bf, 1)} % / ${fmt(s.weight, 1)} kg.`); }

  // ohne Endpunkt: zeigen, wo der Plan landet und was ein Abschluss-Cut kosten würde
  let endHint: string | undefined;
  if (buildGoal && !end && best.st.kind !== 'cut' && !overridden) {
    const { floor } = corridor(best.st, x);
    if (s.bf > floor + 1) {
      const alt = runEnd(best.st, { ...x, end: { bf: floor } }, 'mid', aboveAlpert);
      const bits: string[] = [];
      if (x.fixed) {
        const dm = alt.muscle - s.muscle;
        bits.push(Math.abs(dm) >= 0.1 ? `${signed(dm)} kg Muskeln im gleichen Zeitraum` : 'kaum weniger Muskeln');
      } else bits.push(`ca. +${fmt(alt.week - s.week)} Wochen`);
      endHint = `Der Plan endet bei ca. ${fmt(s.bf, 1)} % KFA. Mit Abschluss-Cut auf ca. ${fmt(floor)} %: ${bits.join(', ')}. Endpunkt im Ziel unter „Ende bei“ festlegen.`;
    }
  }

  const reasons: string[] = [startExp.why];
  reasons.push(overridden
    ? `Vom Coach gewählt: „${best.st.name}“ (Empfehlung wäre „${recommended.st.name}“).`
    : runs.length > 1
      ? `Empfohlen: „${best.st.name}“. Verglichen mit ${runs.length - 1} anderen Wegen ${horizon ? 'bringt dieser im Zeitraum am meisten Muskeln bei wenig Fett' : 'ist das der schnellste zum Ziel bei möglichst viel Muskeln und wenig Fett'}.`
      : `Weg: „${best.st.name}“.`);
  if (best.st.build) {
    const { ceiling, floor } = corridor(best.st, x);
    const share = surplusShare(best.st.build.surplus, startExp.level, cfg);
    reasons.push(`${best.st.build.phase === 'lean_bulk' ? 'Lean Bulk' : 'Bulk'} mit +${best.st.build.surplus} kcal: bringt ca. ${fmt(share * 100)} % des maximal möglichen Muskelaufbaus (${experienceLabel[startExp.level]}). Mehr Überschuss würde vor allem Fett bringen (Helms 2023).`);
    if (wishes.has('nie_diaeten')) reasons.push(`KFA-Korridor bis ca. ${fmt(ceiling)} %: an der Obergrenze Rekomposition statt Mini-Cut (Wunsch „möglichst nie diäten“).`);
    else reasons.push(`KFA bleibt im Korridor ca. ${fmt(floor)}–${fmt(ceiling)} %: bei ${fmt(ceiling)} % Mini-Cut zurück auf ca. ${fmt(floor)} %${s.miniCuts ? ` (${s.miniCuts}× im Plan)` : ''}.`);
  }
  if (s.timeline.some(seg => seg.role === 'cut' || seg.role === 'mini_cut')) {
    const guarded = c.noHardCut || c.age < 18;
    const r0 = guarded ? Math.min(alpertRatePct(c.weightKg, bf, cfg), p.guardedCutRatePct) : bestCutRatePct(c.sex, c.weightKg, bf, cfg);
    reasons.push('Muskelerhalt ist im Defizit immer Ziel: Tempo nach Fettmasse begrenzt, Protein hoch (ca. 2,3–2,6 g/kg fettfreie Masse), Krafttraining schwer weiterführen.');
    if (main === 'formen' && best.st.kind === 'formen') reasons.push(`Abnehmen + Muskeln aufbauen: Defizit höchstens ca. ${cfg.plan.formen.maxDeficitKcal} kcal/Tag bzw. ${fmt(cfg.plan.formen.maxRatePct, 1)} % KG/Woche. Darüber wird Muskelaufbau deutlich gebremst (Murphy & Koehler 2022); in diesem Tempo nahmen Sportler Fett ab und Magermasse zu (Garthe 2011).${floorW != null ? ` Ist das Zielgewicht erreicht, bevor der KFA stimmt, folgt Rekomposition bei gleichem Gewicht.` : ''} Der Plan endet am Ziel, ohne Aufbau hinterher.`);
    reasons.push(`Cut-Tempo nach Fettmasse: Je mehr Fett, desto schneller geht es ohne Muskelverlust (Alpert 2005), höchstens ${fmt(cutRateCap(c.sex, bf, cfg), 2)} % KG/Woche bei diesem KFA (Helms 2014; schneller nur bei viel Körperfett). Start bei ca. ${fmt(r0, 2)} % KG/Woche, das Tempo sinkt mit dem KFA.`);
    if (guarded) reasons.push(`Tempo höchstens ${fmt(p.guardedCutRatePct, 1)} % KG/Woche (Angabe im Profil: Essstörung, Schwangerschaft/Stillzeit oder unter 18).`);
  }
  const ws = [...wishes].map(w => WISHES.find(v => v.id === w)?.label).filter(Boolean);
  if (ws.length) reasons.push(`Berücksichtigte Wünsche: ${ws.join(', ')}.`);

  // Was die Wünsche kosten
  let wishCost: string | undefined;
  if (wishes.size && !overridden) {
    const plain = solve({ ...x, wishes: new Set() }).best.s;
    const dw = s.week - plain.week, df = s.fatGained - plain.fatGained, dm = s.muscle - plain.muscle;
    const bits: string[] = [];
    if (!horizon && Math.abs(dw) >= 2) bits.push(`${dw > 0 ? '+' : '−'}${fmt(Math.abs(dw))} Wochen`);
    if (Math.abs(dm) >= 0.3) bits.push(`${signed(dm)} kg Muskeln`);
    if (Math.abs(df) >= 0.5) bits.push(`${signed(df)} kg Fettzunahme`);
    wishCost = bits.length ? `Die Wünsche bewirken: ${bits.join(', ')} (gegenüber dem Weg ohne Wünsche).` : 'Die Wünsche kosten hier praktisch nichts.';
  }

  // Realitäts-Check mit Gesprächshilfe
  let reality: GoalPlan['reality'];
  const at = (w: number) => s.series[Math.min(s.series.length - 1, Math.max(0, Math.round(w)))];
  const desc = (pt: SeriesPoint) => [main !== 'aufbau' || t.gainW != null ? `ca. ${fmt(pt.weightKg, 1)} kg` : '', `${fmt(pt.bfPct, 1)} % KFA`, muscleRelevant && pt.muscleKg >= 0.3 ? `+${fmt(pt.muscleKg, 1)} kg Muskeln` : ''].filter(Boolean).join(', ');
  if (!asap && !horizon && ampel !== 'gruen') {
    const free = solve({ ...x, maxWeek: p.maxWeeks, paced: false }).best.s;
    const full = allDone(free, t) ? ` Das komplette Ziel braucht ca. ${mo(free.week)} Monate.` : '';
    const got = desc(at(maxWeek));
    reality = {
      text: `Ziel in ${fmt(months, 1)} Monaten nicht realistisch. Machbar bis dahin: ${got}.${full}`,
      talk: `„Dein Ziel ist gut, aber in ${fmt(months, 1)} Monaten schaffen wir realistisch ${got}.${full ? ` Für das komplette Ziel brauchen wir ca. ${mo(free.week)} Monate.` : ''} Sollen wir das als erstes Etappenziel nehmen und danach weitermachen?“`,
    };
  } else if (!horizon && s.week > p.realisticWeeks) {
    const got = desc(at(p.realisticWeeks));
    reality = {
      text: `Das Ziel braucht ca. ${mo(s.week)} Monate. In 6 Monaten realistisch: ${got}.`,
      talk: `„Dein Ziel braucht realistisch ca. ${mo(s.week)} Monate. In den ersten 6 Monaten schaffen wir ${got}, das ist ein gutes erstes Etappenziel.“`,
    };
  }

  if (s.bf < cfg.lowBf[c.sex]) warnings.push(`End-KFA ca. ${fmt(s.bf, 1)} %: unter ${cfg.lowBf[c.sex]} %, nur kurzfristig halten.`);

  const strategies: StrategyResult[] = runs.map(r => ({
    name: r.st.name, weeks: r.s.week, muscleKg: round1(r.s.muscle), endBfPct: round1(r.s.bf), fatChangeKg: round1(r.s.fatChange),
    fatGainedKg: round1(r.s.fatGained), maxBfPct: round1(r.s.maxBf), reached: reachedGoal(r.s, x),
    chosen: r === best, recommended: r === recommended, timeline: r.s.timeline,
    family: r.st.kind === 'build' ? `${r.st.prefix}-${r.st.build!.phase}` : r.st.kind,
  }));

  return {
    ampel, headline, reasons, alternatives, warnings, bfEstimated, asap, horizon, strategies, wishCost, endHint, decision, reality, outlook, main, trainingHint,
    endTarget: end ? { bfPct: end.bf, weightKg: end.w } : undefined,
    chosen: best.st.name, overridden,
    timeline: s.timeline.map(seg => ({ ...seg, startWeight: round1(seg.startWeight), endWeight: round1(seg.endWeight), startBf: round1(seg.startBf), endBf: round1(seg.endBf) })),
    series: s.series, totalWeeks: s.week,
    end: { weightKg: round1(s.weight), bfPct: round1(s.bf), muscleKg: round1(s.muscle), fatChangeKg: round1(s.fatChange), fatGainedKg: round1(s.fatGained), maxBfPct: round1(s.maxBf) },
  };
}

/** Wochen zwischen zwei Daten (für Event-Ziele) */
export function weeksUntil(fromIso: string, toIso: string) {
  return (new Date(toIso + 'T00:00:00').getTime() - new Date(fromIso + 'T00:00:00').getTime()) / (7 * 86400000);
}
export const monthsToWeeks = (m: number) => m * WEEKS_PER_MONTH;
