import { defaultConfig, type EngineConfig } from './config';
import { isCut, phaseConfig } from './phases';
import type { Explained, PhaseId, Sex } from './types';
import { clamp, ex, fmt } from './util';

export interface DayMacros {
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
}

export interface MacroResult {
  protein: Explained;
  fat: Explained;
  carbs: Explained;
  fiber: Explained;
  waterRestDay: Explained;
  waterTrainingDay: Explained;
  /** Durchschnittstag */
  avg: DayMacros;
  trainingDay: DayMacros;
  restDay: DayMacros;
  trainingSplitWhy: string;
  perMeal?: { meals: number; proteinG: number; carbsG: number; fatG: number; why: string };
  warnings: string[];
}

export interface MacroInput {
  phase: PhaseId;
  kcal: number;
  sex: Sex;
  weightKg: number;
  referenceWeightKg: number;
  bodyFatPct?: number;
  strengthKcalPerSession: number;
  strengthSessionsPerWeek: number;
  strengthMinutes: number;
  mealsPerDay?: number;
}

export function calcProtein(i: MacroInput, cfg: EngineConfig = defaultConfig): Explained {
  const pc = cfg.protein;
  if (isCut(i.phase)) {
    if (i.bodyFatPct != null) {
      const ffm = i.weightKg * (1 - i.bodyFatPct / 100);
      const base = pc.cutPerKgFfm[i.phase]!;
      const bonus = pc.leanBonus.find(b => i.bodyFatPct! <= b.maxBf[i.sex])?.bonus ?? 0;
      const perKg = clamp(base + bonus, pc.cutMin, pc.cutMax);
      const g = perKg * ffm;
      return ex('Protein', g, 'g',
        `${fmt(perKg, 2)} g/kg FFM × ${fmt(ffm, 1)} kg FFM = ${fmt(g)} g (${fmt(g / i.weightKg, 2)} g/kg KG). Helms et al. 2014: 2,3–3,1 g/kg FFM im Cut; hier eher die untere Hälfte, je härter der Cut${bonus ? ' und je niedriger der KFA (+' + fmt(bonus, 2) + ')' : ''}, desto höher.`);
    }
    const perKg = pc.cutPerKgBwNoBf[i.phase]!;
    const g = perKg * i.referenceWeightKg;
    return ex('Protein', g, 'g',
      `Kein KFA bekannt: ${fmt(perKg, 1)} g/kg × ${fmt(i.referenceWeightKg, 1)} kg = ${fmt(g)} g (Phillips & van Loon 2011: 1,8–2,7 g/kg im Defizit; Morton 2018: Nutzen bis ca. 1,6, obere Grenze 2,2 g/kg).`);
  }
  const perKg = pc.perKgBw[i.phase]!;
  const g = perKg * i.referenceWeightKg;
  const refNote = i.referenceWeightKg !== i.weightKg ? ' (Referenzgewicht wegen hohem KFA)' : '';
  return ex('Protein', g, 'g',
    `${fmt(perKg, 1)} g/kg × ${fmt(i.referenceWeightKg, 1)} kg${refNote} = ${fmt(g)} g. Morton et al. 2018: Nutzen bis ca. 1,6 g/kg, obere Grenze des Konfidenzintervalls 2,2 g/kg.`);
}

const kcalOf = (p: number, f: number, c: number) => p * 4 + f * 9 + c * 4;

export function calcMacros(i: MacroInput, cfg: EngineConfig = defaultConfig): MacroResult {
  const warnings: string[] = [];
  const protein = calcProtein(i, cfg);
  const pc = phaseConfig(i.phase, cfg);
  const minPerKg = cfg.fat.minPerKg[i.sex];
  const fatMin = minPerKg * i.referenceWeightKg;
  let fatG = (pc.fatPctOfKcal * i.kcal) / 9;
  let fatWhy = `${fmt(pc.fatPctOfKcal * 100)} % von ${fmt(i.kcal)} kcal ÷ 9 = ${fmt(fatG)} g.`;
  if (fatG < fatMin) {
    fatWhy += ` Angehoben auf die Untergrenze ${fmt(minPerKg, 1)} g/kg × ${fmt(i.referenceWeightKg, 1)} kg = ${fmt(fatMin)} g (Hormonhaushalt).`;
    fatG = fatMin;
  } else {
    fatWhy += ` Liegt über der Untergrenze von ${fmt(fatMin)} g (${fmt(minPerKg, 1)} g/kg).`;
  }
  const carbsG = (i.kcal - protein.value * 4 - fatG * 9) / 4;
  if (carbsG < 50) warnings.push(`Nur ${fmt(carbsG)} g Kohlenhydrate übrig. Kalorien sehr niedrig für Protein und Fett.`);
  const fat = ex('Fett', fatG, 'g', fatWhy + ` Entspricht ${fmt((fatG * 9 / i.kcal) * 100)} % der Kalorien.`);
  const carbs = ex('Kohlenhydrate', Math.max(0, carbsG), 'g',
    `Rest: (${fmt(i.kcal)} − ${fmt(protein.value)} g × 4 − ${fmt(fatG)} g × 9) ÷ 4 = ${fmt(carbsG)} g.`);

  const fiberCalc = (cfg.fiber.perThousandKcal * i.kcal) / 1000;
  const fiberG = Math.max(fiberCalc, cfg.fiber.minPerDay);
  const fiber = ex('Ballaststoffe', fiberG, 'g',
    `${cfg.fiber.perThousandKcal} g pro 1000 kcal = ${fmt(fiberCalc)} g (US-Empfehlung), mindestens ${cfg.fiber.minPerDay} g (DGE).`);

  const waterBase = (cfg.water.mlPerKg * i.weightKg) / 1000;
  const waterTrain = waterBase + (cfg.water.mlPerTrainingHour * i.strengthMinutes) / 60 / 1000;
  const waterRestDay = ex('Trinken (Ruhetag)', waterBase, 'l', `${cfg.water.mlPerKg} ml × ${fmt(i.weightKg, 1)} kg zum Trinken; Wasser aus dem Essen (ca. 20 %) kommt dazu (EFSA 2010). Richtwert, mehr bei Hitze.`);
  const waterTrainingDay = ex('Trinken (Trainingstag)', waterTrain, 'l', `Ruhetag + ${cfg.water.mlPerTrainingHour} ml pro Trainingsstunde (Schweiß).`);

  // Trainingstag vs. Ruhetag: Protein + Fett konstant, Trainingsverbrauch als Kohlenhydrate verschoben
  const t = clamp(i.strengthSessionsPerWeek, 0, 7);
  const e = i.strengthKcalPerSession;
  const avg: DayMacros = { kcal: i.kcal, proteinG: protein.value, fatG, carbsG: Math.max(0, carbsG) };
  let trainingDay = avg, restDay = avg;
  let trainingSplitWhy = 'Keine Aufteilung (kein Krafttraining angegeben oder jeden Tag Training).';
  if (t > 0 && t < 7 && e > 0) {
    const tdKcal = i.kcal + (e * (7 - t)) / 7;
    const rdKcal = i.kcal - (e * t) / 7;
    trainingDay = { kcal: tdKcal, proteinG: protein.value, fatG, carbsG: avg.carbsG + (tdKcal - i.kcal) / 4 };
    restDay = { kcal: rdKcal, proteinG: protein.value, fatG, carbsG: Math.max(0, avg.carbsG + (rdKcal - i.kcal) / 4) };
    trainingSplitWhy = `Ein Training verbraucht ca. ${fmt(e)} kcal. Diese gibt es an Trainingstagen zusätzlich als Kohlenhydrate. Protein und Fett bleiben gleich, die Wochenkalorien auch: ${t} × ${fmt(tdKcal)} + ${7 - t} × ${fmt(rdKcal)} = 7 × ${fmt(i.kcal)} kcal.`;
  }

  let perMeal: MacroResult['perMeal'];
  if (i.mealsPerDay && i.mealsPerDay > 0) {
    const n = i.mealsPerDay;
    const pm = protein.value / n;
    const perKg = pm / i.referenceWeightKg;
    let why = `${fmt(protein.value)} g ÷ ${n} Mahlzeiten = ${fmt(pm)} g Protein (${fmt(perKg, 2)} g/kg).`;
    if (perKg < cfg.protein.perMealPerKg.min) why += ` Etwas unter ${cfg.protein.perMealPerKg.min} g/kg pro Mahlzeit. Entscheidend ist die Tagesmenge; wer mag, packt in einzelne Mahlzeiten etwas mehr (Schoenfeld & Aragon 2018).`;
    else why += ` Gut verteilt (Schoenfeld & Aragon 2018: ca. ${cfg.protein.perMealPerKg.min}–${cfg.protein.perMealPerKg.max} g/kg). Ein Maximum pro Mahlzeit gibt es nicht, die Tagesmenge zählt am meisten (Trommelen 2023).`;
    perMeal = { meals: n, proteinG: pm, carbsG: avg.carbsG / n, fatG: fatG / n, why };
  }

  // Plausibilitätscheck
  const check = kcalOf(protein.value, fatG, Math.max(0, carbsG));
  if (Math.abs(check - i.kcal) > 1 && carbsG >= 0) warnings.push('Interner Rechenfehler bei Makros.');

  return { protein, fat, carbs, fiber, waterRestDay, waterTrainingDay, avg, trainingDay, restDay, trainingSplitWhy, perMeal, warnings };
}
