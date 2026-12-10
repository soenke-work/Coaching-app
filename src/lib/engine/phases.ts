import { defaultConfig, type EngineConfig, type PhaseConfig } from './config';
import type { Experience, Explained, PhaseId, Sex } from './types';
import { clamp, ex, fmt } from './util';

export function experienceLevel(years: number, cfg: EngineConfig = defaultConfig): Experience {
  if (years >= cfg.experienceYears.erfahren) return 'erfahren';
  if (years >= cfg.experienceYears.fortgeschritten) return 'fortgeschritten';
  return 'anfaenger';
}

export interface ExperienceAssessment {
  level: Experience;
  /** normalisierter FFMI, falls KFA vorhanden */
  ffmi?: number;
  /** Anteil des natürlichen Potenzials (0–1) */
  potential?: number;
  why: string;
}

/** Normalisierter FFMI (Kouri et al. 1995): FFM/h² + 6,1 × (1,8 − h) */
export function normalizedFfmi(ffmKg: number, heightCm: number) {
  const h = heightCm / 100;
  return ffmKg / (h * h) + 6.1 * (1.8 - h);
}

/**
 * Erfahrungsstufe nach Abstand zum natürlichen Limit.
 * Mit KFA: Anteil des Potenzials = (FFMI − untrainiert) ÷ (Limit − untrainiert).
 * Unter 50 % Anfänger, ab 50 % Fortgeschritten, ab 80 % Erfahren. Die Grenzen folgen dem Jahresmodell
 * (Aragon/McDonald): im 1. Jahr wird etwa die Hälfte, nach 2–3 Jahren ca. 80 % des Potenzials erreicht.
 * Wer schon ≥ 1 Jahr trainiert, hat die schnellen Anfängergewinne verbraucht und ist mindestens fortgeschritten.
 */
export function assessExperience(
  p: { trainingYears: number; sex: Sex; heightCm: number; ffmKg?: number },
  cfg: EngineConfig = defaultConfig,
): ExperienceAssessment {
  if (p.ffmKg == null) {
    const level = experienceLevel(p.trainingYears, cfg);
    return { level, why: `Kein KFA vorhanden, deshalb nach Trainingsjahren (${fmt(p.trainingYears, 1)} J): ${experienceLabel[level]}.` };
  }
  const f = cfg.ffmi;
  const ffmi = normalizedFfmi(p.ffmKg, p.heightCm);
  const potential = clamp((ffmi - f.untrained[p.sex]) / (f.limit[p.sex] - f.untrained[p.sex]), 0, 1.2);
  let level: Experience = potential >= f.levelThresholds.erfahren ? 'erfahren'
    : potential >= f.levelThresholds.fortgeschritten ? 'fortgeschritten' : 'anfaenger';
  let extra = '';
  if (level === 'anfaenger' && p.trainingYears >= cfg.experienceYears.fortgeschritten) {
    level = 'fortgeschritten';
    extra = ` Da schon ${fmt(p.trainingYears, 1)} Jahre Training: Anfängergewinne verbraucht, deshalb mindestens Fortgeschritten.`;
  }
  return {
    level, ffmi, potential,
    why: `Normalisierter FFMI ${fmt(ffmi, 1)} (Limit ca. ${f.limit[p.sex]}, untrainiert ca. ${fmt(f.untrained[p.sex], 1)}) = ${fmt(Math.min(potential, 1) * 100)} % des natürlichen Potenzials → ${experienceLabel[level]} (unter ${f.levelThresholds.fortgeschritten * 100} % Anfänger, ab ${f.levelThresholds.erfahren * 100} % Erfahren).${extra}`,
  };
}

export const experienceLabel: Record<Experience, string> = {
  anfaenger: 'Anfänger', fortgeschritten: 'Fortgeschritten', erfahren: 'Erfahren',
};

export function phaseConfig(id: PhaseId, cfg: EngineConfig = defaultConfig): PhaseConfig {
  const p = cfg.phases.find(x => x.id === id);
  if (!p) throw new Error('Unbekannte Phase ' + id);
  return p;
}

export const isCut = (id: PhaseId) => id === 'harter_cut' || id === 'normaler_cut' || id === 'leichter_cut';

export interface PhaseTarget {
  id: PhaseId;
  label: string;
  kcal: Explained;
  /** geplante Rate in % KG/Woche */
  ratePctPerWeek: number;
  rateKgPerWeek: number;
}

export function phaseTarget(
  id: PhaseId,
  p: { tdee: number; weightKg: number; sex: Sex; bodyFatPct?: number; experience: Experience },
  cfg: EngineConfig = defaultConfig,
): PhaseTarget {
  const pc = phaseConfig(id, cfg);
  if (isCut(id)) {
    let rate = pc.ratePctPerWeek;
    let extra = '';
    if (id === 'harter_cut' && p.bodyFatPct != null && p.bodyFatPct >= cfg.hardCutHighRate.minBf[p.sex]) {
      rate = cfg.hardCutHighRate.ratePctPerWeek;
      extra = ` Wegen höherem KFA (≥ ${cfg.hardCutHighRate.minBf[p.sex]} %) sind ${fmt(-rate, 2)} % möglich.`;
    }
    const kgWeek = (rate / 100) * p.weightKg;
    const deficit = (-kgWeek * cfg.kcalPerKg) / 7;
    const kcal = p.tdee - deficit;
    return {
      id, label: pc.label, ratePctPerWeek: rate, rateKgPerWeek: kgWeek,
      kcal: ex('Kalorien', kcal, 'kcal',
        `Ziel ${fmt(-rate, 2)} % KG/Woche = ${fmt(-kgWeek, 2)} kg × ${fmt(cfg.kcalPerKg)} kcal ÷ 7 = ${fmt(deficit)} kcal Defizit/Tag. TDEE ${fmt(p.tdee)} − ${fmt(deficit)} = ${fmt(kcal)} kcal (Helms et al. 2014: 0,5–1 % KG/Woche).${extra}`),
    };
  }
  const s = pc.surplusPct?.[p.experience] ?? 0;
  const kcal = p.tdee * (1 + s);
  const rate = pc.expectedRatePct?.[p.experience] ?? 0;
  let why: string;
  if (id === 'erhalt') why = `Kalorien = TDEE ${fmt(p.tdee)} kcal.`;
  else if (id === 'rekomp') why = `TDEE ${fmt(p.tdee)} ${fmt(s * 100)} % = ${fmt(kcal)} kcal. Leichtes Defizit plus hohes Protein: Fett runter, Muskel rauf bei etwa gleichem Gewicht.`;
  else why = `TDEE ${fmt(p.tdee)} + ${fmt(s * 100, 1)} % Überschuss (${experienceLabel[p.experience]}) = ${fmt(kcal)} kcal. Erwartete Zunahme ca. ${fmt(rate, 2)} % KG/Woche = ${fmt((rate / 100) * p.weightKg, 2)} kg. Nachsteuern über die Check-ins (Iraki et al. 2019: 10–20 % Überschuss, 0,25–0,5 % KG/Woche, Erfahrene konservativer).`;
  return {
    id, label: pc.label, ratePctPerWeek: rate, rateKgPerWeek: (rate / 100) * p.weightKg,
    kcal: ex('Kalorien', kcal, 'kcal', why),
  };
}
