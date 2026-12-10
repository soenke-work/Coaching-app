import { defaultConfig, type EngineConfig, type PhaseConfig } from './config';
import type { Experience, Explained, PhaseId, Sex } from './types';
import { ex, fmt } from './util';

export function experienceLevel(years: number, cfg: EngineConfig = defaultConfig): Experience {
  if (years >= cfg.experienceYears.erfahren) return 'erfahren';
  if (years >= cfg.experienceYears.fortgeschritten) return 'fortgeschritten';
  return 'anfaenger';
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
