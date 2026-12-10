import { defaultConfig, type EngineConfig } from './config';
import type { PhaseId, SafetyInput, Sex } from './types';
import { fmt } from './util';

export interface Warning {
  level: 'info' | 'warnung' | 'kritisch';
  text: string;
}

export function clientWarnings(
  p: { sex: Sex; age: number; bodyFatPct?: number; safety?: SafetyInput; weeksInDeficit?: number },
  cfg: EngineConfig = defaultConfig,
): Warning[] {
  const w: Warning[] = [];
  const s = p.safety ?? {};
  if (s.pregnantOrBreastfeeding) w.push({ level: 'kritisch', text: 'Schwangerschaft/Stillzeit: kein Kaloriendefizit planen. Ernährung nur in Absprache mit Arzt/Hebamme.' });
  if (s.eatingDisorderHistory) w.push({ level: 'kritisch', text: 'Essstörung in der Vorgeschichte: keine harten Cuts, kein striktes Tracking ohne therapeutische Absprache.' });
  if (s.medicalConditions?.trim()) w.push({ level: 'kritisch', text: `Vorerkrankungen angegeben („${s.medicalConditions.trim()}“): ärztliche Abklärung vor Diät.` });
  if (s.weightAffectingMeds?.trim()) w.push({ level: 'warnung', text: `Gewichtsrelevante Medikamente („${s.weightAffectingMeds.trim()}“): Formeln können deutlich danebenliegen, auf adaptiven TDEE setzen. Ärztliche Abklärung empfohlen.` });
  if (p.age < 18) w.push({ level: 'kritisch', text: 'Unter 18: Einwilligung der Erziehungsberechtigten nötig, keine aggressiven Defizite (Wachstum).' });
  if (p.bodyFatPct != null && p.bodyFatPct < cfg.lowBf[p.sex])
    w.push({ level: 'warnung', text: `Sehr niedriger KFA (${fmt(p.bodyFatPct, 1)} % < ${cfg.lowBf[p.sex]} %): weiteres Defizit nur kurz und mit Bedacht.` });
  if (p.weeksInDeficit != null && p.weeksInDeficit >= cfg.dietBreak.afterWeeks)
    w.push({ level: 'warnung', text: `Schon ${p.weeksInDeficit} Wochen im Defizit: Diet Break (${cfg.dietBreak.lengthWeeks}–2 Wochen auf Erhaltungskalorien) oder Refeeds einplanen.` });
  return w;
}

export function phaseWarnings(
  p: { phase: PhaseId; sex: Sex; kcal: number; bmr: number; bodyFatPct?: number; fatG: number; fatMinG: number; safety?: SafetyInput },
  cfg: EngineConfig = defaultConfig,
): Warning[] {
  const w: Warning[] = [];
  const cut = p.phase.endsWith('_cut');
  if (p.kcal < p.bmr) w.push({ level: 'warnung', text: `Kalorien (${fmt(p.kcal)}) liegen unter dem Grundumsatz (${fmt(p.bmr)}).` });
  if (p.phase === 'harter_cut') {
    w.push({ level: 'info', text: `Harter Cut: maximal ca. ${cfg.maxHardCutWeeks} Wochen.` });
    if (p.bodyFatPct != null && p.bodyFatPct < cfg.hardCutMinBf[p.sex])
      w.push({ level: 'warnung', text: `Harter Cut bei schon niedrigem KFA (< ${cfg.hardCutMinBf[p.sex]} %): hohes Risiko für Muskelverlust. Leichter Cut empfohlen.` });
    if (p.safety?.eatingDisorderHistory) w.push({ level: 'kritisch', text: 'Harter Cut bei Essstörungs-Vorgeschichte nicht empfohlen.' });
  }
  if (cut && p.safety?.pregnantOrBreastfeeding) w.push({ level: 'kritisch', text: 'Kein Defizit in Schwangerschaft/Stillzeit.' });
  if (p.fatG < p.fatMinG - 0.5) w.push({ level: 'warnung', text: `Fett unter der Untergrenze (${fmt(p.fatMinG)} g).` });
  return w;
}
