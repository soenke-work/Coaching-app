import { defaultConfig, type EngineConfig } from './config';
import type { ActivityInput, ClientInput, Explained } from './types';
import { ex, fmt } from './util';

export interface TdeeResult {
  /** Formel-TDEE (vor Abgleich mit tatsächlicher Aufnahme) */
  formula: Explained;
  /** Verwendeter TDEE */
  main: Explained;
  components: Explained[];
  /** Verbrauch pro Krafttrainingseinheit (netto), für Trainingstag/Ruhetag */
  strengthKcalPerSession: number;
  /** Trainingsverbrauch pro Tag (Kraft + Cardio, netto, Wochenschnitt), für die Energieverfügbarkeit */
  exerciseKcalPerDay: number;
  /** Effektiver PAL (TDEE ÷ BMR) */
  impliedPal: number;
  notes: string[];
}

/** Netto-kcal einer Aktivität: (MET − 1) × kg × Stunden. Der Ruheumsatz steckt schon im BMR. */
export function netMetKcal(met: number, weightKg: number, minutes: number) {
  return (met - 1) * weightKg * (minutes / 60);
}

export function stepsKcal(steps: number, weightKg: number, heightCm: number, cfg: EngineConfig = defaultConfig) {
  const km = (steps * (heightCm / 100) * cfg.stepLengthFactor) / 1000;
  return km * weightKg * cfg.walkingNetKcalPerKgKm;
}

export function calcTdee(
  input: Pick<ClientInput, 'weightKg' | 'heightCm' | 'currentIntake'> & { activity: ActivityInput },
  bmr: number,
  cfg: EngineConfig = defaultConfig,
): TdeeResult {
  const a = input.activity;
  const w = input.weightKg;
  const notes: string[] = [];
  const components: Explained[] = [ex('Grundumsatz', bmr, 'kcal', 'Siehe Grundumsatz.')];
  const strengthPerSession = netMetKcal(cfg.strengthMet[a.strength.intensity], w, a.strength.minutesPerSession);
  let formulaTdee: number;
  let formulaWhy: string;
  let exerciseKcalPerDay = (strengthPerSession * a.strength.sessionsPerWeek) / 7;

  if (a.mode === 'pal') {
    const pal = a.pal ?? 1.5;
    formulaTdee = bmr * pal;
    formulaWhy = `Grundumsatz ${fmt(bmr)} × PAL ${fmt(pal, 2)} = ${fmt(formulaTdee)} kcal (pauschaler Faktor, ungenauer als die Aufschlüsselung).`;
  } else {
    const jobKcal = bmr * cfg.dailyLifeNeatFactor;
    components.push(ex('Alltagsbewegung (ohne Schritte)', jobKcal, 'kcal',
      `Pauschal ${Math.round(cfg.dailyLifeNeatFactor * 100)} % vom Grundumsatz für Stehen, Haushalt usw. Schritte werden separat gezählt.`));
    const sk = stepsKcal(a.stepsPerDay, w, input.heightCm, cfg);
    const km = (a.stepsPerDay * (input.heightCm / 100) * cfg.stepLengthFactor) / 1000;
    components.push(ex('Schritte', sk, 'kcal',
      `${fmt(a.stepsPerDay)} Schritte ≈ ${fmt(km, 1)} km (Schrittlänge ${cfg.stepLengthFactor} × Größe) × ${fmt(w, 1)} kg × ${cfg.walkingNetKcalPerKgKm} kcal/kg/km (netto über Ruheumsatz).`));
    const strengthWeek = strengthPerSession * a.strength.sessionsPerWeek;
    components.push(ex('Krafttraining', strengthWeek / 7, 'kcal',
      `${a.strength.sessionsPerWeek} × ${a.strength.minutesPerSession} min, MET ${cfg.strengthMet[a.strength.intensity]} (${a.strength.intensity}): netto (MET − 1) × ${fmt(w, 1)} kg × Std = ${fmt(strengthPerSession)} kcal pro Einheit, ${fmt(strengthWeek)} kcal/Woche ÷ 7.`));
    let cardioDay = 0;
    const cardioParts: string[] = [];
    for (const c of a.cardio) {
      const isWalkRun = c.type === 'gehen_steigung' || c.type === 'laufen';
      if (a.stepsIncludeCardio && isWalkRun) {
        cardioParts.push(`${c.type.replace('_', ' ')} nicht gezählt (in Schritten enthalten)`);
        continue;
      }
      const perSession = netMetKcal(cfg.cardioMet[c.type], w, c.minutesPerSession);
      cardioDay += (perSession * c.sessionsPerWeek) / 7;
      cardioParts.push(`${c.type.replace('_', ' ')} ${c.sessionsPerWeek} × ${c.minutesPerSession} min, MET ${cfg.cardioMet[c.type]} → ${fmt(perSession)} kcal/Einheit`);
    }
    exerciseKcalPerDay += cardioDay;
    if (a.cardio.length) components.push(ex('Cardio', cardioDay, 'kcal', cardioParts.join('; ') + ' (Wochensumme ÷ 7, netto).'));
    const sub = bmr + jobKcal + sk + strengthWeek / 7 + cardioDay;
    const tef = (sub * cfg.tef) / (1 - cfg.tef);
    components.push(ex('Verdauung (TEF)', tef, 'kcal', `ca. ${cfg.tef * 100} % des Gesamtumsatzes.`));
    formulaTdee = sub + tef;
    formulaWhy = `Summe aus Grundumsatz, Alltag, Schritten, Training und Verdauung = ${fmt(formulaTdee)} kcal.`;
  }

  const formula = ex('Gesamtumsatz (Formel)', formulaTdee, 'kcal', formulaWhy);
  let main = ex('Gesamtumsatz (TDEE)', formulaTdee, 'kcal', formulaWhy);
  const ci = input.currentIntake;
  if (ci && ci.weightStable && ci.kcal > 0) {
    const wt = cfg.intakeWeight[ci.tracking];
    if (wt > 0) {
      const v = wt * ci.kcal + (1 - wt) * formulaTdee;
      main = ex('Gesamtumsatz (TDEE)', v, 'kcal', wt === 1
        ? `Klient trackt genau und hält bei ${fmt(ci.kcal)} kcal sein Gewicht. Dieser echte Wert hat Vorrang vor der Formel (${fmt(formulaTdee)} kcal).`
        : `Klient hält bei geschätzt ${fmt(ci.kcal)} kcal sein Gewicht. Weil nur geschätzt wird, Mittelwert aus Angabe und Formel (${fmt(formulaTdee)} kcal) = ${fmt(v)} kcal.`);
      notes.push('Die tatsächliche Kalorienaufnahme bei stabilem Gewicht wurde berücksichtigt.');
      const diff = (ci.kcal - formulaTdee) / formulaTdee;
      if (Math.abs(diff) > 0.15) notes.push(`Angabe weicht ${fmt(diff * 100)} % von der Formel ab. Tracking-Genauigkeit prüfen.`);
    }
  }
  return {
    formula, main, components,
    strengthKcalPerSession: a.mode === 'pal' ? 0 : strengthPerSession,
    exerciseKcalPerDay,
    impliedPal: main.value / bmr,
    notes,
  };
}
