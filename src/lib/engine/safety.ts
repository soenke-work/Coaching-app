import { defaultConfig, type EngineConfig } from './config';
import type { PhaseId, SafetyInput, Sex } from './types';
import { fmt } from './util';
import { alpertRatePct } from './goalPlanner';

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
  if (p.weeksInDeficit != null && p.weeksInDeficit >= cfg.plan.dietBreak.afterWeeks)
    w.push({ level: 'info', text: `Schon ${p.weeksInDeficit} Wochen im Defizit. Wenn Hunger, Energie oder Leistung leiden: Diet Break (1–2 Wochen Erhalt) oder Refeeds.` });
  return w;
}

/** Energieverfügbarkeit in kcal pro kg fettfreie Masse: (Kalorien − Trainingsverbrauch) ÷ FFM */
export function energyAvailability(kcal: number, exerciseKcalPerDay: number, ffmKg: number) {
  return (kcal - exerciseKcalPerDay) / ffmKg;
}

/**
 * Zu wenig Energie? Mit KFA über die Energieverfügbarkeit [Studie], sonst über eine absolute Untergrenze [Praxis].
 * Unter dem Grundumsatz zu essen ist für sich allein kein Problem: entscheidend ist der Gesamtumsatz.
 */
export function lowEnergyWarning(
  p: { kcal: number; sex: Sex; exerciseKcalPerDay: number; ffmKg?: number },
  cfg: EngineConfig = defaultConfig,
): Warning | undefined {
  if (p.ffmKg) {
    const ea = energyAvailability(p.kcal, p.exerciseKcalPerDay, p.ffmKg);
    if (ea < cfg.energyAvailability.low) return { level: 'warnung', text: `Energieverfügbarkeit ca. ${fmt(ea)} kcal pro kg fettfreie Masse (Kalorien ${fmt(p.kcal)} minus Training ${fmt(p.exerciseKcalPerDay)}, geteilt durch ${fmt(p.ffmKg, 1)} kg). Unter ${cfg.energyAvailability.low} steigt das Risiko für RED-S (Hormone, Periode, Knochen, Leistung). Nur kurz so planen oder das Defizit verkleinern.` };
  }
  const min = cfg.minKcal[p.sex];
  if (p.kcal < min) return { level: 'warnung', text: `Unter ${fmt(min)} kcal: Alle Nährstoffe abzudecken wird schwer. Nur kurz und gut begleitet planen.` };
  return undefined;
}

export function phaseWarnings(
  p: { phase: PhaseId; sex: Sex; kcal: number; exerciseKcalPerDay: number; bodyFatPct?: number; weightKg?: number; fatG: number; fatMinG: number; safety?: SafetyInput },
  cfg: EngineConfig = defaultConfig,
): Warning[] {
  const w: Warning[] = [];
  const cut = p.phase.endsWith('_cut');
  const low = lowEnergyWarning({ kcal: p.kcal, sex: p.sex, exerciseKcalPerDay: p.exerciseKcalPerDay, ffmKg: p.weightKg != null && p.bodyFatPct != null ? p.weightKg * (1 - p.bodyFatPct / 100) : undefined }, cfg);
  if (low) w.push(low);
  if (p.phase === 'harter_cut') {
    if (p.weightKg != null && p.bodyFatPct != null) {
      const rate = p.bodyFatPct >= cfg.hardCutHighRate.minBf[p.sex] ? -cfg.hardCutHighRate.ratePctPerWeek : 1.0;
      const lim = alpertRatePct(p.weightKg, p.bodyFatPct, cfg);
      if (rate > lim * 1.05)
        w.push({ level: 'info', text: `Bei ${fmt(p.bodyFatPct, 1)} % KFA sind ca. ${fmt(lim, 2)} % KG/Woche muskelschonend möglich (Alpert-Regel). Darüber steigt der Muskelverlust.` });
    }
    if (p.safety?.eatingDisorderHistory) w.push({ level: 'kritisch', text: 'Harter Cut bei Essstörungs-Vorgeschichte nicht empfohlen.' });
  }
  if (cut && p.safety?.pregnantOrBreastfeeding) w.push({ level: 'kritisch', text: 'Kein Defizit in Schwangerschaft/Stillzeit.' });
  if (p.fatG < p.fatMinG - 0.5) w.push({ level: 'warnung', text: `Fett unter der Untergrenze (${fmt(p.fatMinG)} g).` });
  return w;
}
