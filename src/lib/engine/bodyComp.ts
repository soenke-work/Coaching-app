import { defaultConfig, type EngineConfig } from './config';
import type { BfMethod, Sex } from './types';
import { ex, fmt, round1 } from './util';

/**
 * Navy-Methode (Hodgdon & Beckett 1984), metrische Form.
 * Männer: Bauchumfang auf Nabelhöhe. Frauen: Taille an der schmalsten Stelle, Hüfte an der breitesten Stelle des Gesäßes.
 */
export function navyBodyFat(sex: Sex, heightCm: number, neckCm: number, waistCm: number, hipCm?: number): number {
  if (sex === 'm') {
    if (waistCm <= neckCm) throw new Error('Bauchumfang muss größer als Halsumfang sein');
    return 495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450;
  }
  if (hipCm == null) throw new Error('Für Frauen wird der Hüftumfang benötigt');
  return 495 / (1.29579 - 0.35004 * Math.log10(waistCm + hipCm - neckCm) + 0.221 * Math.log10(heightCm)) - 450;
}

export const navyMeasureGuide: Record<Sex, string> = {
  m: 'Hals: direkt unter dem Kehlkopf. Bauch: waagerecht auf Nabelhöhe, entspannt ausgeatmet.',
  f: 'Hals: direkt unter dem Kehlkopf. Taille: an der schmalsten Stelle. Hüfte: an der breitesten Stelle des Gesäßes.',
};

export function fatFreeMass(weightKg: number, bodyFatPct: number) {
  return weightKg * (1 - bodyFatPct / 100);
}

export function bmi(weightKg: number, heightCm: number) {
  return weightKg / (heightCm / 100) ** 2;
}

export function bfAccuracy(method: BfMethod | undefined, cfg: EngineConfig = defaultConfig) {
  return cfg.bfMethodAccuracy[method ?? 'visual'];
}

/**
 * Referenzgewicht für Protein/Fett bei hohem KFA bzw. hohem BMI.
 * Mit KFA: FFM / (1 − Referenz-KFA). Ohne KFA und BMI > 30: Gewicht bei BMI 25.
 */
export function referenceWeight(
  sex: Sex, weightKg: number, heightCm: number, bodyFatPct?: number, cfg: EngineConfig = defaultConfig,
) {
  if (bodyFatPct != null) {
    if (bodyFatPct > cfg.highBf[sex]) {
      const ffm = fatFreeMass(weightKg, bodyFatPct);
      const ref = ffm / (1 - cfg.referenceBf[sex] / 100);
      return ex('Referenzgewicht', round1(ref), 'kg',
        `KFA ${fmt(bodyFatPct, 1)} % liegt über ${cfg.highBf[sex]} %, deshalb beziehen sich Protein und Fett nicht aufs Gesamtgewicht, sondern auf das Gewicht bei ${cfg.referenceBf[sex]} % KFA: FFM ${fmt(ffm, 1)} kg ÷ (1 − ${cfg.referenceBf[sex] / 100}) = ${fmt(ref, 1)} kg.`);
    }
  } else {
    const b = bmi(weightKg, heightCm);
    if (b > cfg.referenceBmi.threshold) {
      const ref = cfg.referenceBmi.target * (heightCm / 100) ** 2;
      return ex('Referenzgewicht', round1(ref), 'kg',
        `Kein KFA bekannt und BMI ${fmt(b, 1)} > ${cfg.referenceBmi.threshold}: Protein und Fett beziehen sich auf das Gewicht bei BMI ${cfg.referenceBmi.target} = ${fmt(ref, 1)} kg.`);
    }
  }
  return ex('Referenzgewicht', weightKg, 'kg', 'Aktuelles Körpergewicht (kein Übergewicht, daher keine Umrechnung nötig).');
}
