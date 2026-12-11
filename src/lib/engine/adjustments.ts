import { defaultConfig, type EngineConfig } from './config';
import { weekWeight, type CheckInData } from './adaptive';
import { isCut } from './phases';
import type { PhaseId } from './types';
import { daysBetween, fmt, roundTo } from './util';

export interface AdjustmentSuggestion {
  kcalChange: number;
  carbsChangeG: number;
  fatChangeG: number;
  reason: string;
  /** Rate Ist vs. Soll in % KG/Woche */
  actualRatePct: number;
  targetRatePct: number;
  extra: string[];
  /** Vorschlag zurückgestellt: Gewicht wahrscheinlich durch Wassereinlagerung im Zyklus erhöht */
  deferred?: 'zyklus';
}

/**
 * Prüft die letzten Check-ins gegen die geplante Rate. Nur ein Vorschlag, der Coach bestätigt.
 * Nutzt den Wochentrend der letzten (minWeeksOffTrack + 1) Check-ins.
 */
export function suggestAdjustment(
  p: {
    phase: PhaseId;
    targetRatePct: number;
    currentFatG: number;
    fatMinG: number;
    checkIns: (CheckInData & { hunger?: number; energy?: number; period?: boolean; cyclePhase?: string })[];
    phaseStart?: string;
  },
  cfg: EngineConfig = defaultConfig,
): AdjustmentSuggestion | null {
  const a = cfg.adjust;
  const pts = p.checkIns
    .map(c => ({ ...c, w: weekWeight(c) }))
    .filter(c => c.w != null && (!p.phaseStart || c.date >= p.phaseStart))
    .sort((x, y) => x.date.localeCompare(y.date));
  const recent = pts.slice(-(a.minWeeksOffTrack + 1));
  if (recent.length < a.minWeeksOffTrack + 1) return null;
  const extra: string[] = [];
  if (p.phaseStart && daysBetween(p.phaseStart, recent[0].date) < cfg.adaptive.waterPhaseDays) {
    extra.push('Die Phase ist noch keine 2 Wochen alt. Wassereffekte verzerren die Rate, lieber noch abwarten.');
  }
  // Wochenraten zwischen aufeinanderfolgenden Check-ins
  const rates: number[] = [];
  for (let i = 1; i < recent.length; i++) {
    const d = daysBetween(recent[i - 1].date, recent[i].date);
    if (d <= 0) continue;
    rates.push(((recent[i].w! - recent[i - 1].w!) / recent[i - 1].w!) * 100 * (7 / d));
  }
  if (!rates.length) return null;
  const tgt = p.targetRatePct;
  const offs = rates.map(r => r - tgt);
  const allTooSlowForCut = isCut(p.phase) && offs.every(o => o > a.toleranceRatePct);
  const allTooFastForCut = isCut(p.phase) && offs.every(o => o < -a.toleranceRatePct);
  const allTooFastForBulk = !isCut(p.phase) && offs.every(o => o > a.toleranceRatePct);
  const allTooSlowForBulk = !isCut(p.phase) && offs.every(o => o < -a.toleranceRatePct);
  const actual = rates.reduce((x, y) => x + y, 0) / rates.length;
  const w = recent[recent.length - 1].w!;
  const last = recent[recent.length - 1];
  if (last.hunger != null && last.hunger >= 4 && last.energy != null && last.energy <= 2 && isCut(p.phase))
    extra.push('Hunger hoch und Energie niedrig: Diet Break oder Refeed-Tage erwägen.');

  if (!(allTooSlowForCut || allTooFastForCut || allTooFastForBulk || allTooSlowForBulk)) return extra.length ? {
    kcalChange: 0, carbsChangeG: 0, fatChangeG: 0, actualRatePct: actual, targetRatePct: tgt, extra,
    reason: `Rate im Plan (Ist ${fmt(actual, 2)} % vs. Soll ${fmt(tgt, 2)} % KG/Woche). Keine Kalorienänderung nötig.`,
  } : null;

  // Gewicht höher als geplant, und die letzte Woche lag kurz vor oder in der Periode: oft 0,5–1 kg Wasser [Studie].
  // Dann eine Woche abwarten statt Kalorien zu senken.
  const heavier = allTooSlowForCut || allTooFastForBulk;
  if (heavier && (last.period || last.cyclePhase === 'luteal' || last.cyclePhase === 'menstruation')) {
    return {
      kcalChange: 0, carbsChangeG: 0, fatChangeG: 0, actualRatePct: actual, targetRatePct: tgt, deferred: 'zyklus',
      extra: [...extra, 'Nächste Woche erneut prüfen. Bleibt es dann (nach der Periode) so, wird angepasst.'],
      reason: `${isCut(p.phase) ? 'Abnahme' : 'Zunahme'} scheinbar ${isCut(p.phase) ? 'zu langsam' : 'zu schnell'} (Ist ${fmt(actual, 2)} % vs. Soll ${fmt(tgt, 2)} % KG/Woche), aber die letzte Woche lag ${last.cyclePhase === 'luteal' ? 'in der zweiten Zyklushälfte' : 'in der Periode'}. Dann lagert der Körper oft 0,5–1 kg Wasser ein. Deshalb noch keine Kalorienänderung.`,
    };
  }
  const diffKgWeek = ((tgt - actual) / 100) * w;
  let kcal = (diffKgWeek * cfg.kcalPerKg) / 7;
  kcal = Math.sign(kcal) * Math.min(Math.abs(kcal), a.maxStepKcal);
  kcal = roundTo(kcal, a.roundTo);
  // Aufteilung: im Cut 2/3 aus Kohlenhydraten, 1/3 Fett (Fett nie unter Untergrenze); beim Erhöhen nur Kohlenhydrate
  let fatG = 0;
  if (kcal < 0) {
    fatG = Math.max(Math.round((kcal / 3) / 9), -Math.max(0, Math.floor(p.currentFatG - p.fatMinG)));
  }
  const carbsG = Math.round((kcal - fatG * 9) / 4);
  const dir = kcal < 0 ? 'zu langsam' : 'zu schnell';
  const label = isCut(p.phase)
    ? (kcal < 0 ? `Abnahme ${dir}` : 'Abnahme zu schnell')
    : (kcal < 0 ? 'Zunahme zu schnell' : 'Zunahme zu langsam');
  // genau ein praktischer Tipp zur Anpassung
  const tip = isCut(p.phase)
    ? (kcal < 0
      ? 'Vorher kurz prüfen: Wird alles getrackt (Öl, Soßen, Getränke, Wochenende) und stimmen die Schritte? Oft liegt es daran und nicht am Stoffwechsel.'
      : 'Zu schnelle Abnahme kostet eher Muskeln und Leistung: Protein hoch halten und auf Kraftwerte im Training achten.')
    : (kcal > 0
      ? 'Mehr Kalorien gelingen am leichtesten über energiedichte Kohlenhydrate (Reis, Haferflocken, Brot, Saft) statt über größere Portionen.'
      : 'Mehr Zunahme bringt hier vor allem Fett, nicht mehr Muskeln. Schritte stabil halten.');
  extra.push(tip);
  return {
    kcalChange: kcal, carbsChangeG: carbsG, fatChangeG: fatG, actualRatePct: actual, targetRatePct: tgt, extra,
    reason: `${label} seit ${rates.length} Wochen (Ist ${fmt(actual, 2)} % vs. Soll ${fmt(tgt, 2)} % KG/Woche). Differenz ${fmt(diffKgWeek, 2)} kg/Woche × ${fmt(cfg.kcalPerKg)} ÷ 7 ≈ ${fmt((diffKgWeek * cfg.kcalPerKg) / 7)} kcal/Tag, begrenzt auf ±${a.maxStepKcal} kcal pro Schritt → ${kcal > 0 ? '+' : ''}${kcal} kcal (${carbsG > 0 ? '+' : ''}${carbsG} g Kohlenhydrate${fatG ? `, ${fatG} g Fett` : ''}).`,
  };
}
