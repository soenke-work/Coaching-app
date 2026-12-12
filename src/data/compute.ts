import { WISHES,
  adaptiveTdee, calculateClient, ex, fmt, defaultConfig, planGoal, monthsToWeeks, weeksUntil, weekWeight, suggestAdjustment,
  segmentNutrition, type NutritionBase, type SegmentNutrition, type GoalInput, type PlanSegment, type SegmentRole,
  type ClientInput, type EngineConfig, type ClientResult, type GoalPlan, type AdaptiveResult, type AdjustmentSuggestion,
} from '../lib/engine';
import type { CheckInRecord, ClientProfile, ClientRecord, GoalLook, GoalSettings, GoalWant, MainGoal, PhaseRecord } from './types';
import { isCut } from '../lib/engine';
import { recentSteps, stepOption, stepPlan, stepTargetAt, type StepOption, type StepPlan } from '../lib/steps';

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
  let lastBf = sorted.find(c => c.bodyFatPct != null);
  // im Profil neu eingetragener KFA (nach der letzten Check-in-Messung) zählt sofort
  if (lastBf && p.bodyFatPct != null && p.bodyFatSetAt && p.bodyFatSetAt >= lastBf.date) lastBf = undefined;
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
  /** Basis zum Berechnen von kcal/Makros für andere Wege */
  goalBase?: NutritionBase;
  /** Zeitraum des Ziels ist abgelaufen */
  goalExpired?: boolean;
  /** kein KFA vorhanden und keine BMI-Schätzung freigegeben: kein Plan */
  bfMissing?: boolean;
  /** KFA für die Planung aus dem Gewichtsverlauf geschätzt (keine neue Messung seit Phasenstart) */
  planBf?: { value: number; estimated: boolean };
  /** Laufende Plan-Phase passt nicht mehr zum Plan: nächster Schritt fällig */
  phaseDue?: PhaseDue;
  /** persönliches Schritt-Ziel */
  steps: StepPlan;
  /** Ø Schritte der letzten Check-ins: ersetzt im Gesamtumsatz den Fragebogen-Wert */
  stepsFromCheckIns?: number;
  /** Abnahme zu langsam: Alternative über Schritte */
  stepOption?: StepOption;
  /** Soll/Ist gegenüber dem Plan beim Start (nur für den Coach) */
  track?: PlanTrack;
}

export interface PlanTrack {
  sollKg: number;
  istKg: number;
  /** Wochen voraus (+) bzw. hinter Plan (−) */
  weeksAhead: number;
  plannedEnd: string;
  expectedEnd?: string;
}

const addDaysIso = (iso: string, days: number) => { const d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + Math.round(days)); return d.toISOString().slice(0, 10); };

/** Soll laut Plan beim Start vs. Ist (7-Tage-Schnitt) zum letzten Check-in */
export function planTrack(g: GoalSettings, istKg: number, atIso: string, goal?: GoalPlan): PlanTrack | undefined {
  const ser = g.startSeries, start = g.startedAt;
  if (!ser || ser.length < 2 || !start || g.startTotalWeeks == null) return undefined;
  const e = weeksBetween(start, atIso);
  if (e < 0.5) return undefined;
  const last = ser[ser.length - 1];
  const at = (w: number) => {
    if (w >= last[0]) return last[1];
    const i = Math.max(0, ser.findIndex(p => p[0] > w) - 1);
    const [w0, k0] = ser[i], [w1, k1] = ser[i + 1];
    return k0 + ((k1 - k0) * (w - w0)) / (w1 - w0);
  };
  const soll = at(e);
  const rate = at(Math.min(last[0], e + 1)) - at(Math.max(0, Math.min(last[0], e + 1) - 1));
  const weeksAhead = Math.abs(rate) >= 0.05 ? (istKg - soll) / rate : 0;
  return {
    sollKg: Math.round(soll * 10) / 10, istKg: Math.round(istKg * 10) / 10, weeksAhead: Math.round(weeksAhead * 10) / 10,
    plannedEnd: addDaysIso(start, g.startTotalWeeks * 7),
    expectedEnd: goal && !goal.horizon ? addDaysIso(atIso, goal.totalWeeks * 7) : undefined,
  };
}

export interface PhaseDue {
  /** nächste Phase laut Plan; fehlt sie, ist das Ziel erreicht */
  seg?: PlanSegment;
  nut?: SegmentNutrition;
  reason: string;
}

const ROLE_TEXT: Record<SegmentRole, string> = { aufbau: 'Aufbau', mini_cut: 'Mini-Cut', cut: 'Cut', rekomp: 'Rekomposition', diet_break: 'Diet Break' };

/** Geschätzter KFA ohne neue Messung: Fettanteil der Gewichtsänderung laut Plan */
export function estimateBf(phase: PhaseRecord, weightKg: number): number | undefined {
  if (phase.planFatFrac == null || phase.startBfPct == null || phase.startWeightKg == null) return undefined;
  const fat0 = phase.startWeightKg * phase.startBfPct / 100;
  const fat = fat0 + phase.planFatFrac * (weightKg - phase.startWeightKg);
  return Math.max(3, (fat / weightKg) * 100);
}

const weeksBetween = (a: string, b: string) => Math.max(0, (Date.parse(b) - Date.parse(a)) / (7 * 864e5));

export function computeAll(
  client: ClientRecord, checkIns: CheckInRecord[], phases: PhaseRecord[], cfg: EngineConfig, today = new Date(),
): FullResult {
  const cur = currentState(client.profile, checkIns);
  const input = toEngineInput(client.profile, cur);
  // Schritte laut Check-ins statt Fragebogen (sobald vorhanden): der Gesamtumsatz rechnet mit dem, was wirklich gelaufen wird
  const stepsFromCheckIns = input.activity.mode === 'detailliert' ? recentSteps(checkIns) : undefined;
  if (stepsFromCheckIns != null) input.activity = { ...input.activity, stepsPerDay: Math.round(stepsFromCheckIns) };
  const steps = stepPlan(client.profile, phases, cfg);
  const base = calculateClient(input, today, cfg);
  const activePhase = phases.filter(p => !p.endDate).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
  const manual = client.profile.tdeeManualKcal;
  const prior = manual
    ? ex('Gesamtumsatz (TDEE)', manual, 'kcal', `Manuell festgelegt${client.profile.tdeeManualNote ? ` (${client.profile.tdeeManualNote})` : ''}. Ersetzt den Formelwert von ${fmt(base.tdeeDetail.main.value)} kcal als Startwert; die Check-ins passen ihn weiter an.`)
    : undefined;
  const adaptive = adaptiveTdee(checkIns, prior?.value ?? base.tdeeDetail.main.value, { phaseStart: activePhase?.startDate, priorLabel: prior ? 'manueller Wert' : undefined, weightKg: input.weightKg, heightCm: input.heightCm }, cfg);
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
  let goalBase: NutritionBase | undefined;
  let goalExpired = false;
  let planBf: FullResult['planBf'];
  let phaseDue: PhaseDue | undefined;
  const g = client.goal ? normalizeGoal(client.goal, client.goal.startWeightKg ?? input.weightKg) : undefined;
  const bfMissing = !!g?.main && input.bodyFatPct == null && !client.profile.allowBfEstimate;
  if (g?.main && !bfMissing) {
    const todayIso = today.toISOString().slice(0, 10);
    const elapsed = g.startedAt ? weeksBetween(g.startedAt, todayIso) : 0;
    const weeks = g.mode === 'asap' ? undefined
      : g.mode === 'datum' && g.eventDate ? weeksUntil(todayIso, g.eventDate) : monthsToWeeks(g.months ?? 6) - elapsed;
    // offenes Ziel: rollierender Planungszeitraum ab heute
    const horizonWeeks = cfg.plan.horizonWeeks;
    // laufende Plan-Phase: KFA ohne neue Messung aus dem Gewichtsverlauf schätzen
    const planPhase = activePhase?.planRole ? activePhase : undefined;
    let bfForPlan = input.bodyFatPct;
    if (planPhase) {
      const measuredSince = checkIns.some(c => c.bodyFatPct != null && c.date >= planPhase.startDate)
        || (client.profile.bodyFatPct != null && !!client.profile.bodyFatSetAt && client.profile.bodyFatSetAt >= planPhase.startDate);
      const est = measuredSince ? undefined : estimateBf(planPhase, input.weightKg);
      if (est != null) bfForPlan = est;
      if (bfForPlan != null) planBf = { value: bfForPlan, estimated: est != null };
    }
    const deficitRole = planPhase && (planPhase.planRole === 'cut' || planPhase.planRole === 'mini_cut');
    if (weeks == null || weeks > 0.5) {
      goal = planGoal({
        sex: input.sex, age: result.age, heightCm: input.heightCm, weightKg: input.weightKg, bodyFatPct: bfForPlan,
        trainingYears: input.trainingYears,
        noHardCut: !!(client.profile.eatingDisorderHistory || client.profile.pregnantOrBreastfeeding),
        activeRole: planPhase?.planRole,
        weeksInDeficit: deficitRole ? Math.floor(weeksBetween(planPhase!.startDate, todayIso)) : 0,
      }, { ...progressAdjusted(toGoalInput(g, weeks), g, input.weightKg, bfForPlan), horizonWeeks }, cfg);
      const WL: Record<string, string> = { abnehmen: 'Abnehmen', muskeln: 'Muskeln aufbauen', halten: 'Gewicht halten', aussehen: 'Einfach besser aussehen' };
      if (g.wants?.length) goal.decision.unshift(`Angekreuzt: ${g.wants.map(w => WL[w]).join(', ')}.`);
      if (g.wants?.includes('abnehmen') && g.wants.includes('halten')) goal.decision.splice(1, 0, 'Abnehmen und Gewicht halten widersprechen sich: Abnehmen zählt.');
    }
    if (goal) {
      const base: NutritionBase = {
        tdee: result.tdee.value, startWeightKg: input.weightKg, sex: input.sex, heightCm: input.heightCm, bfKnown: !goal.bfEstimated,
        strengthKcalPerSession: result.tdeeDetail.strengthKcalPerSession,
        strengthSessionsPerWeek: input.activity.strength.sessionsPerWeek, strengthMinutes: input.activity.strength.minutesPerSession,
        mealsPerDay: input.mealsPerDay,
      };
      goalNutrition = goal.timeline.map(seg => segmentNutrition(seg, base, cfg));
      goalBase = base;
      // Phasenwechsel fällig? Nur für Phasen, die aus dem Plan gestartet wurden
      if (planPhase) {
        const seg = goal.timeline[0], nut = goalNutrition[0];
        const bfTxt = planBf ? `KFA ${planBf.estimated ? 'geschätzt ' : ''}${fmt(planBf.value, 1)} %` : '';
        if (!seg || !nut) phaseDue = { reason: `Ziel erreicht (${fmt(input.weightKg, 1)} kg${bfTxt ? `, ${bfTxt}` : ''}).` };
        else if (nut.phaseId !== planPhase.phase) {
          const why = seg.label === 'Abschluss-Cut' && planPhase.planLabel !== 'Abschluss-Cut'
            ? `Zeit für den Abschluss-Cut, damit der Endpunkt${goal.endTarget?.bfPct != null ? ` (${fmt(goal.endTarget.bfPct)} % KFA)` : goal.endTarget?.weightKg != null ? ` (${fmt(goal.endTarget.weightKg, 1)} kg)` : ''} rechtzeitig erreicht ist`
            : seg.role !== planPhase.planRole
            ? planPhase.planRole === 'aufbau' && seg.role === 'mini_cut' ? `KFA-Obergrenze erreicht (${bfTxt})`
              : planPhase.planRole === 'mini_cut' ? `Mini-Cut fertig (${bfTxt})`
                : planPhase.planRole === 'cut' ? `Abnehm-Ziel erreicht (${bfTxt || `${fmt(input.weightKg, 1)} kg`})`
                  : seg.role === 'diet_break' ? `${cfg.plan.dietBreak.afterWeeks} Wochen Defizit: Diet Break (Wunsch)`
                    : `${ROLE_TEXT[planPhase.planRole!]} abgeschlossen`
            : `Tempo passt sich an (${bfTxt || 'aktueller Stand'})`;
          phaseDue = { seg, nut, reason: why };
        }
      }
    }
    else if (!goalExpired) goalExpired = true;
  }
  // fälliger Phasenwechsel ersetzt die kcal-Anpassung der alten Phase
  if (phaseDue) suggestion = null;
  let stepOpt: StepOption | undefined;
  if (suggestion && activePhase && isCut(activePhase.phase) && suggestion.kcalChange < 0) {
    const lastCi = [...checkIns].sort((a, b) => b.date.localeCompare(a.date))[0];
    stepOpt = stepOption({
      kcalChange: suggestion.kcalChange, avgSteps: recentSteps(checkIns),
      target: stepTargetAt(steps, lastCi?.date ?? today.toISOString().slice(0, 10), cfg),
      weightKg: input.weightKg, heightCm: input.heightCm,
    }, cfg);
  }
  const lastCi = [...checkIns].sort((a, b) => b.date.localeCompare(a.date))[0];
  const track = g && lastCi ? planTrack(g, input.weightKg, lastCi.date, goal) : undefined;
  return { track, cur, input, result, adaptive, activePhase, suggestion, goal, goalNutrition, goalBase, goalExpired, bfMissing, planBf, phaseDue, steps, stepsFromCheckIns, stepOption: stepOpt };
}

/**
 * Älteres Zielformat in das aktuelle übersetzen (Hauptziel + absolute Zielwerte).
 * baseWeightKg: Ausgangsgewicht für alte „x kg ab/zu“-Ziele (Planstart, sonst aktuelles Gewicht).
 */
export function normalizeGoal(goal: GoalSettings, baseWeightKg?: number): GoalSettings {
  // entfernte Wünsche (z. B. früheres „muskelerhalt“) still herausfiltern
  const known = new Set<string>(WISHES.map(w => w.id));
  const g: GoalSettings = goal.wishes?.some(w => !known.has(w)) ? { ...goal, wishes: goal.wishes.filter(w => known.has(w)) } : goal;
  if (g.wants) return { ...g, main: mainFromWants(g.wants, g.looks) };
  if (g.main) return { ...g, wants: wantsFromMain(g.main) };
  let d = new Set(g.directions ?? []);
  let o: GoalSettings = g;
  if (!g.directions && g.type) {
    // ganz altes Format (ein Zieltyp)
    o = { ...g, ...(g.type === 'muskel' ? { muscleMode: 'kg', muscleKg: g.amountKg } : g.type === 'gewicht_zu' ? { gainMode: 'kg', gainKg: g.amountKg }
      : g.type === 'kfa' ? { lossMode: 'kfa' } : { lossMode: 'kg', lossKg: g.amountKg }) } as GoalSettings;
    d = new Set([g.type === 'muskel' ? 'muskel' : g.type === 'gewicht_zu' ? 'zunehmen' : 'abnehmen'] as const);
  }
  const base = baseWeightKg;
  const lossW = o.lossMode === 'kg' && o.lossKg && base ? Math.round((base - o.lossKg) * 10) / 10 : undefined;
  const gainW = o.gainMode === 'kg' && o.gainKg && base ? Math.round((base + o.gainKg) * 10) / 10 : undefined;
  const bf = o.lossMode === 'kfa' || !o.lossMode || (d.has('abnehmen') && (d.has('muskel') || d.has('zunehmen'))) ? o.targetBfPct : undefined;
  const common: GoalSettings = {
    mode: o.mode, months: o.months, eventDate: o.eventDate, eventName: o.eventName, wishes: g.wishes, strategy: o.strategy,
    startedAt: o.startedAt, startWeightKg: o.startWeightKg, startBfPct: o.startBfPct,
  };
  const build = d.has('muskel') || d.has('zunehmen');
  const w = (main: MainGoal, x: Partial<GoalSettings>): GoalSettings => ({ ...common, ...x, main, wants: wantsFromMain(main) });
  if (d.has('abnehmen') && build) return w('formen', { targetBfPct: bf, targetWeightKg: lossW });
  if (d.has('abnehmen')) return w('abnehmen', { targetBfPct: bf, targetWeightKg: lossW });
  if (build) return w('aufbau', {
    muscleKg: o.muscleMode === 'kg' ? o.muscleKg : undefined, targetWeightKg: gainW,
    endMode: o.endMode, endBfPct: o.endBfPct, endWeightKg: o.endWeightKg,
  });
  return w(d.size ? 'halten' : 'aussehen', {});
}

/** Häkchen → Hauptziel (Priorität im Hintergrund) */
export function mainFromWants(wants: GoalWant[], looks: GoalLook[] = []): MainGoal {
  const h = new Set(wants);
  // Muskel-Optionen der Zielfigur zählen wie „Muskeln aufbauen“, wenn auch Abnehmen/Halten angekreuzt ist
  if (looks.some(l => l === 'muskuloeser' || l === 'breiter' || l === 'po_beine') && (h.has('abnehmen') || h.has('halten'))) h.add('muskeln');
  if (h.has('abnehmen') && h.has('muskeln')) return 'formen';
  if (h.has('abnehmen')) return 'abnehmen';
  if (h.has('muskeln') && h.has('halten')) return 'halten';
  if (h.has('muskeln')) return 'aufbau';
  if (h.has('halten')) return 'halten';
  return 'aussehen';
}
export function wantsFromMain(main: MainGoal): GoalWant[] {
  return main === 'formen' ? ['abnehmen', 'muskeln'] : main === 'abnehmen' ? ['abnehmen'] : main === 'aufbau' ? ['muskeln'] : main === 'halten' ? ['halten'] : ['aussehen'];
}
export const MAIN_LABEL: Record<MainGoal, string> = {
  abnehmen: 'Abnehmen', formen: 'Abnehmen + Muskeln aufbauen', aufbau: 'Muskeln aufbauen', halten: 'Halten / Rekomposition', aussehen: 'Einfach besser aussehen',
};

/**
 * Laufender Plan: Ziele in kg zählen ab dem Planstart. Bereits Erreichtes wird abgezogen
 * (Muskeln über die Änderung der fettfreien Masse), sonst finge der Plan bei jedem Check-in von vorn an.
 */
export function progressAdjusted(gi: GoalInput, g: GoalSettings, weightKg: number, bfPct?: number): GoalInput {
  if (!g.startedAt || g.startWeightKg == null) return gi;
  const DONE = 0.01; // „erreicht“: winziger Rest, damit das Ziel als Zahl bestehen bleibt
  const out: GoalInput = { ...gi };
  if (gi.muscle?.kg != null && g.startBfPct != null && bfPct != null) {
    const gained = weightKg * (1 - bfPct / 100) - g.startWeightKg * (1 - g.startBfPct / 100);
    out.muscle = { kg: Math.max(DONE, gi.muscle.kg - Math.max(0, gained)) };
  }
  return out;
}

/** Ziel (aktuelles Format) → Eingabe für den Ziel-Planer */
export function toGoalInput(goal: GoalSettings, weeks?: number): GoalInput {
  const g = normalizeGoal(goal);
  const main = g.main ?? 'halten';
  const tw = g.targetWeightKg || undefined, bf = g.targetBfPct || undefined;
  const base = { main, weeks, strategy: g.strategy, looks: g.looks };
  if (main === 'abnehmen') return { ...base, loss: { weightKg: tw, bfPct: bf } };
  if (main === 'formen') return { ...base, loss: { bfPct: bf }, floorWeightKg: tw };
  if (main === 'halten' || main === 'aussehen') return { ...base, loss: bf ? { bfPct: bf } : undefined };
  return {
    ...base, muscle: { kg: g.muscleKg || undefined }, gain: tw ? { weightKg: tw } : undefined,
    end: g.endMode === 'kfa' && g.endBfPct ? { bfPct: g.endBfPct } : g.endMode === 'kg' && g.endWeightKg ? { weightKg: g.endWeightKg } : undefined,
  };
}

export const fmtDate = (iso: string) => {
  if (!iso) return '';
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
};
