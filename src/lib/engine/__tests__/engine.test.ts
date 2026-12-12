import { describe, expect, it } from 'vitest';
import {
  mifflin, katchMcArdle, cunningham, tenHaafWeight, tenHaafFfm, calcBmr, navyBodyFat, fatFreeMass, referenceWeight,
  calcTdee, netMetKcal, stepsKcal, phaseTarget, experienceLevel, calcMacros, adaptiveTdee, weekWeight, slope,
  suggestAdjustment, planGoal, alpertRatePct, bestCutRatePct, surplusShare, segmentNutrition, weeklyTargets, adherenceNote, assessExperience, normalizedFfmi, monthsToWeeks, calculateClient, ageAt, defaultConfig, ALL_PHASES, recommendSplit, clientWarnings, phaseWarnings, energyAvailability,
  type ClientInput,
} from '..';

const cm2in = (c: number) => c / 2.54;

describe('Grundumsatz-Formeln (gegen Originalformeln von Hand nachgerechnet)', () => {
  it('Mifflin-St Jeor: Mann 85 kg, 180 cm, 25 J = 1855 kcal', () => {
    expect(mifflin('m', 85, 180, 25)).toBeCloseTo(850 + 1125 - 125 + 5, 6);
  });
  it('Mifflin-St Jeor: Frau 68 kg, 168 cm, 32 J = 1409 kcal', () => {
    expect(mifflin('f', 68, 168, 32)).toBeCloseTo(680 + 1050 - 160 - 161, 6);
  });
  it('Katch-McArdle: 370 + 21,6 × 69,7 = 1875,52', () => {
    expect(katchMcArdle(69.7)).toBeCloseTo(1875.52, 2);
  });
  it('Cunningham 1980: 500 + 22 × 69,7 = 2033,4', () => {
    expect(cunningham(69.7)).toBeCloseTo(2033.4, 2);
  });
  it('Ten Haaf 2014 (Gewicht) = kJ-Version ÷ 4,184', () => {
    const kj = 49.94 * 85 + 2459.053 * 1.8 - 34.014 * 25 + 799.257 * 1 + 122.502;
    expect(tenHaafWeight('m', 85, 180, 25)).toBeCloseTo(kj / 4.184, 0);
    expect(tenHaafWeight('m', 85, 180, 25)).toBeCloseTo(2089.55, 1);
  });
  it('Ten Haaf 2014 (FFM) = kJ-Version (95,272 × FFM + 2026,161) ÷ 4,184', () => {
    expect(tenHaafFfm(69.7)).toBeCloseTo((95.272 * 69.7 + 2026.161) / 4.184, 0);
  });
  it('Hauptwert: Cunningham bei Caliper, Mittelwert bei BIA, Mifflin bei visuell/ohne KFA', () => {
    const base = { sex: 'm' as const, weightKg: 85, heightCm: 180, age: 25, bodyFatPct: 18 };
    expect(calcBmr({ ...base, bodyFatMethod: 'caliper' }).formula).toBe('cunningham');
    const bia = calcBmr({ ...base, bodyFatMethod: 'bia' });
    expect(bia.formula).toBe('mittelwert');
    expect(bia.main.value).toBeCloseTo((1855 + 500 + 22 * 69.7) / 2, 6);
    expect(calcBmr({ ...base, bodyFatMethod: 'visual' }).formula).toBe('mifflin');
    expect(calcBmr({ sex: 'm', weightKg: 85, heightCm: 180, age: 25 }).main.value).toBeCloseTo(1855, 6);
  });
  it('Abweichung der Formeln wird berechnet', () => {
    const r = calcBmr({ sex: 'm', weightKg: 85, heightCm: 180, age: 25, bodyFatPct: 18, bodyFatMethod: 'dexa' });
    expect(r.all).toHaveLength(5);
    expect(r.spread.value).toBeGreaterThan(0);
  });
});

describe('Körperzusammensetzung', () => {
  it('Navy Männer (metrisch) stimmt mit der Original-Zoll-Formel überein', () => {
    const [h, n, w] = [180, 38, 85];
    const imperial = 86.01 * Math.log10(cm2in(w) - cm2in(n)) - 70.041 * Math.log10(cm2in(h)) + 36.76;
    expect(navyBodyFat('m', h, n, w)).toBeCloseTo(imperial, 0);
    expect(navyBodyFat('m', h, n, w)).toBeCloseTo(16.1, 1);
  });
  it('Navy Frauen (metrisch) stimmt mit der Original-Zoll-Formel überein', () => {
    const [h, n, w, hip] = [168, 32, 72, 100];
    const imperial = 163.205 * Math.log10(cm2in(w + hip - n)) - 97.684 * Math.log10(cm2in(h)) - 78.387;
    expect(navyBodyFat('f', h, n, w, hip)).toBeCloseTo(imperial, 0);
  });
  it('Navy: Fehler bei unmöglichen Werten', () => {
    expect(() => navyBodyFat('m', 180, 40, 38)).toThrow();
    expect(() => navyBodyFat('f', 168, 32, 72)).toThrow();
  });
  it('FFM = Gewicht × (1 − KFA)', () => {
    expect(fatFreeMass(85, 18)).toBeCloseTo(69.7, 6);
  });
  it('Referenzgewicht bei hohem KFA: FFM ÷ (1 − 15 %)', () => {
    expect(referenceWeight('m', 105, 182, 30).value).toBeCloseTo(73.5 / 0.85, 1);
    expect(referenceWeight('m', 85, 180, 18).value).toBe(85);
  });
  it('Referenzgewicht ohne KFA bei BMI > 30: Gewicht bei BMI 25', () => {
    expect(referenceWeight('m', 110, 180, undefined).value).toBeCloseTo(25 * 1.8 ** 2, 1);
  });
});

describe('Gesamtumsatz', () => {
  it('Netto-MET zieht den Ruheumsatz ab: (6 − 1) × 85 kg × 1 h = 425 kcal', () => {
    expect(netMetKcal(6, 85, 60)).toBeCloseTo(425, 6);
  });
  it('Schritte: 10.000 × 0,415 × 1,80 m = 7,47 km × 85 kg × 0,5 = 317 kcal', () => {
    expect(stepsKcal(10000, 85, 180)).toBeCloseTo(7.47 * 85 * 0.5, 1);
  });
  it('TEF macht 10 % des Gesamtumsatzes aus', () => {
    const r = calcTdee({ weightKg: 85, heightCm: 180, activity: { mode: 'detailliert', stepsPerDay: 8000, strength: { sessionsPerWeek: 4, minutesPerSession: 60, intensity: 'mittel' }, cardio: [] } }, 2000);
    const tef = r.components.find(c => c.label.startsWith('Verdauung'))!.value;
    expect(tef / r.main.value).toBeCloseTo(0.1, 6);
  });
  it('PAL-Fallback: BMR × PAL', () => {
    const r = calcTdee({ weightKg: 85, heightCm: 180, activity: { mode: 'pal', pal: 1.6, stepsPerDay: 0, strength: { sessionsPerWeek: 0, minutesPerSession: 0, intensity: 'mittel' }, cardio: [] } }, 2000);
    expect(r.main.value).toBeCloseTo(3200, 6);
  });
  it('Genau getrackte Aufnahme bei stabilem Gewicht hat Vorrang, geschätzte zählt zur Hälfte', () => {
    const act = { mode: 'pal' as const, pal: 1.5, stepsPerDay: 0, strength: { sessionsPerWeek: 0, minutesPerSession: 0, intensity: 'mittel' as const }, cardio: [] };
    expect(calcTdee({ weightKg: 80, heightCm: 180, activity: act, currentIntake: { kcal: 2600, weightStable: true, tracking: 'genau' } }, 2000).main.value).toBe(2600);
    expect(calcTdee({ weightKg: 80, heightCm: 180, activity: act, currentIntake: { kcal: 2600, weightStable: true, tracking: 'geschaetzt' } }, 2000).main.value).toBe(2800);
    expect(calcTdee({ weightKg: 80, heightCm: 180, activity: act, currentIntake: { kcal: 2600, weightStable: false, tracking: 'genau' } }, 2000).main.value).toBe(3000);
  });
  it('Cardio wird nicht doppelt gezählt, wenn die Schritte es enthalten', () => {
    const base = { mode: 'detailliert' as const, stepsPerDay: 10000, strength: { sessionsPerWeek: 0, minutesPerSession: 0, intensity: 'mittel' as const }, cardio: [{ type: 'laufen' as const, minutesPerSession: 30, sessionsPerWeek: 3 }] };
    const a = calcTdee({ weightKg: 80, heightCm: 180, activity: base }, 1800).main.value;
    const b = calcTdee({ weightKg: 80, heightCm: 180, activity: { ...base, stepsIncludeCardio: true } }, 1800).main.value;
    expect(a).toBeGreaterThan(b);
  });
});

describe('Erfahrung nach natürlichem Limit (FFMI)', () => {
  it('Normalisierter FFMI nach Kouri 1995', () => {
    expect(normalizedFfmi(69.7, 180)).toBeCloseTo(69.7 / 3.24, 6);
    expect(normalizedFfmi(60, 170)).toBeCloseTo(60 / 2.89 + 6.1 * 0.1, 6);
  });
  it('Potenzial: untrainiert 0 %, am Limit 100 %', () => {
    expect(assessExperience({ trainingYears: 0, sex: 'm', heightCm: 180, ffmKg: 18.5 * 3.24 }).potential).toBeCloseTo(0, 6);
    expect(assessExperience({ trainingYears: 5, sex: 'm', heightCm: 180, ffmKg: 25 * 3.24 }).potential).toBeCloseTo(1, 6);
  });
  it('Stufen: < 50 % Anfänger, ab 50 % Fortgeschritten, ab 80 % Erfahren', () => {
    const at = (p: number) => assessExperience({ trainingYears: 0, sex: 'm', heightCm: 180, ffmKg: (18.5 + p * 6.5) * 3.24 }).level;
    expect(at(0.3)).toBe('anfaenger');
    expect(at(0.6)).toBe('fortgeschritten');
    expect(at(0.85)).toBe('erfahren');
  });
  it('Ab 1 Trainingsjahr mindestens Fortgeschritten', () => {
    expect(assessExperience({ trainingYears: 3, sex: 'm', heightCm: 180, ffmKg: 69.7 }).level).toBe('fortgeschritten');
  });
  it('Ohne KFA: Fallback auf Trainingsjahre', () => {
    expect(assessExperience({ trainingYears: 3, sex: 'm', heightCm: 180 }).level).toBe('erfahren');
  });
  it('Am Limit kein weiterer Muskelaufbau im Ziel-Planer', () => {
    const g = planGoal({ sex: 'm', age: 30, heightCm: 180, weightKg: 85, bodyFatPct: 4.7, trainingYears: 10 }, { muscle: { kg: 1 }, weeks: 20 });
    expect(g.end.muscleKg).toBeLessThan(0.3);
  });
});

describe('Phasen', () => {
  it('Erfahrungsstufen nach Jahren', () => {
    expect(experienceLevel(0.5)).toBe('anfaenger');
    expect(experienceLevel(1)).toBe('fortgeschritten');
    expect(experienceLevel(3)).toBe('erfahren');
  });
  it('Normaler Cut: 0,7 % von 85 kg × 7700 ÷ 7 = 654,5 kcal Defizit', () => {
    const t = phaseTarget('normaler_cut', { tdee: 3000, weightKg: 85, sex: 'm', experience: 'fortgeschritten' });
    expect(3000 - t.kcal.value).toBeCloseTo(0.007 * 85 * 7700 / 7, 6);
  });
  it('Harter Cut erlaubt 1,25 % erst ab hohem KFA', () => {
    expect(phaseTarget('harter_cut', { tdee: 3000, weightKg: 100, sex: 'm', bodyFatPct: 20, experience: 'anfaenger' }).ratePctPerWeek).toBe(-1);
    expect(phaseTarget('harter_cut', { tdee: 3000, weightKg: 100, sex: 'm', bodyFatPct: 28, experience: 'anfaenger' }).ratePctPerWeek).toBe(-1.25);
  });
  it('Lean Bulk: Überschuss nach Erfahrung (Iraki 2019)', () => {
    expect(phaseTarget('lean_bulk', { tdee: 3000, weightKg: 80, sex: 'm', experience: 'anfaenger' }).kcal.value).toBeCloseTo(3300, 6);
    expect(phaseTarget('lean_bulk', { tdee: 3000, weightKg: 80, sex: 'm', experience: 'erfahren' }).kcal.value).toBeCloseTo(3150, 6);
  });
});

describe('Makros', () => {
  const base = { sex: 'm' as const, weightKg: 85, referenceWeightKg: 85, bodyFatPct: 18, strengthKcalPerSession: 400, strengthSessionsPerWeek: 4, strengthMinutes: 75, mealsPerDay: 4 };
  it('Kalorien aus Makros ergeben genau das Ziel', () => {
    for (const phase of ALL_PHASES) {
      const m = calcMacros({ ...base, phase, kcal: 2500 });
      expect(m.protein.value * 4 + m.fat.value * 9 + m.carbs.value * 4).toBeCloseTo(2500, 6);
    }
  });
  it('Protein im Cut liegt in 2,3–3,1 g/kg FFM (Helms 2014)', () => {
    for (const phase of ['harter_cut', 'normaler_cut', 'leichter_cut'] as const) {
      for (const bf of [8, 12, 18, 25]) {
        const m = calcMacros({ ...base, bodyFatPct: bf, phase, kcal: 2200 });
        const perFfm = m.protein.value / fatFreeMass(85, bf);
        expect(perFfm).toBeGreaterThanOrEqual(2.3 - 1e-9);
        expect(perFfm).toBeLessThanOrEqual(3.1 + 1e-9);
      }
    }
  });
  it('Protein steigt mit härterem Cut und niedrigerem KFA', () => {
    const p = (phase: 'harter_cut' | 'leichter_cut', bf: number) => calcMacros({ ...base, bodyFatPct: bf, phase, kcal: 2200 }).protein.value / fatFreeMass(85, bf);
    expect(p('harter_cut', 18)).toBeGreaterThan(p('leichter_cut', 18));
    expect(p('leichter_cut', 10)).toBeGreaterThan(p('leichter_cut', 18));
  });
  it('Protein Erhalt/Aufbau liegt in 1,6–2,2 g/kg (Morton 2018)', () => {
    for (const phase of ['erhalt', 'rekomp', 'lean_bulk', 'bulk'] as const) {
      const g = calcMacros({ ...base, phase, kcal: 3000 }).protein.value / 85;
      expect(g).toBeGreaterThanOrEqual(1.6); expect(g).toBeLessThanOrEqual(2.2);
    }
  });
  it('Fett nie unter der Untergrenze (Männer 0,6, Frauen 0,8 g/kg)', () => {
    const m = calcMacros({ ...base, phase: 'harter_cut', kcal: 1500 });
    expect(m.fat.value).toBeGreaterThanOrEqual(0.6 * 85 - 1e-9);
    const f = calcMacros({ ...base, sex: 'f', weightKg: 60, referenceWeightKg: 60, phase: 'harter_cut', kcal: 1300 });
    expect(f.fat.value).toBeGreaterThanOrEqual(0.8 * 60 - 1e-9);
  });
  it('Ballaststoffe: 14 g/1000 kcal, mind. 30 g', () => {
    expect(calcMacros({ ...base, phase: 'erhalt', kcal: 3000 }).fiber.value).toBeCloseTo(42, 6);
    expect(calcMacros({ ...base, phase: 'harter_cut', kcal: 1800 }).fiber.value).toBe(30);
  });
  it('Trainingstag/Ruhetag: gleiche Wochenkalorien, Unterschied nur in Kohlenhydraten', () => {
    const m = calcMacros({ ...base, phase: 'erhalt', kcal: 3000 });
    expect(4 * m.trainingDay.kcal + 3 * m.restDay.kcal).toBeCloseTo(7 * 3000, 6);
    expect(m.trainingDay.kcal - m.restDay.kcal).toBeCloseTo(400, 6);
    expect(m.trainingDay.proteinG).toBe(m.restDay.proteinG);
    expect(m.trainingDay.fatG).toBe(m.restDay.fatG);
    expect((m.trainingDay.carbsG - m.restDay.carbsG) * 4).toBeCloseTo(400, 6);
  });
});

describe('Adaptiver TDEE', () => {
  const ci = (weeks: number, startW: number, perWeek: number, kcal: number) =>
    Array.from({ length: weeks + 1 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 0, 1 + 7 * i));
      return { date: d.toISOString().slice(0, 10), weightKg: startW + perWeek * i, avgKcal: kcal };
    });
  it('Wochengewicht = Mittelwert der Tageswerte', () => {
    expect(weekWeight({ date: '2026-01-01', dailyWeightsKg: [80, 81, 79, 80, 80, 81, 79] })).toBeCloseTo(80, 6);
  });
  it('Regression liefert exakte Steigung', () => {
    expect(slope([0, 1, 2, 3], [1, 3, 5, 7])).toBeCloseTo(2, 9);
  });
  it('2500 kcal und −0,5 kg/Woche → 2500 + 0,5 × 7700 ÷ 7 = 3050 kcal', () => {
    const r = adaptiveTdee(ci(4, 85, -0.5, 2500), 2800);
    expect(r.available).toBe(true);
    expect(r.tdeeReal!.value).toBeCloseTo(3050, 3);
    expect(r.blend).toBe(1);
    expect(r.tdee.value).toBeCloseTo(3050, 3);
  });
  it('Unter 14 Tagen Daten: Formelwert', () => {
    const r = adaptiveTdee(ci(1, 85, -0.5, 2500), 2800);
    expect(r.available).toBe(false);
    expect(r.tdee.value).toBe(2800);
  });
  it('Schritte gestiegen: Unterschied letzte Woche vs. Schnitt wird dazugerechnet', () => {
    const cis = ci(4, 85, -0.5, 2500).map((c, i) => ({ ...c, avgSteps: [6000, 6000, 7000, 8000, 9000][i] }));
    const r = adaptiveTdee(cis, 2800, { weightKg: 85, heightCm: 180 });
    // Schnitt der Wochen 1–4: 7.500; letzte Woche 9.000 → +1.500 Schritte
    const corr = stepsKcal(9000, 85, 180) - stepsKcal(7500, 85, 180);
    expect(r.tdeeReal!.value).toBeCloseTo(3050 + corr, 3);
    expect(r.tdeeReal!.why).toContain('Schritte mehr');
    // ohne Gewicht/Größe keine Korrektur
    expect(adaptiveTdee(cis, 2800).tdeeReal!.value).toBeCloseTo(3050, 3);
  });
  it('Nach 2 Wochen: halb adaptiv, halb Formel', () => {
    const r = adaptiveTdee(ci(2, 85, -0.5, 2500), 2800);
    expect(r.blend).toBeCloseTo(0.5, 6);
    expect(r.tdee.value).toBeCloseTo((3050 + 2800) / 2, 3);
  });
});

describe('Anpassungsvorschläge', () => {
  const mk = (rates: number[]) => {
    let w = 85; const out = [{ date: '2026-02-01', weightKg: w, avgKcal: 2400 }];
    rates.forEach((r, i) => { w = w * (1 + r / 100); out.push({ date: new Date(Date.UTC(2026, 1, 8 + 7 * i)).toISOString().slice(0, 10), weightKg: w, avgKcal: 2400 }); });
    return out;
  };
  it('Cut zu langsam seit 2 Wochen → Kalorien runter, Fett nicht unter Untergrenze', () => {
    const s = suggestAdjustment({ phase: 'normaler_cut', targetRatePct: -0.7, currentFatG: 70, fatMinG: 51, checkIns: mk([-0.2, -0.2]) })!;
    expect(s.kcalChange).toBeLessThan(0);
    expect(s.kcalChange).toBeGreaterThanOrEqual(-250);
    expect(s.carbsChangeG * 4 + s.fatChangeG * 9).toBeCloseTo(s.kcalChange, -1);
  });
  it('Rate im Plan → keine Änderung', () => {
    expect(suggestAdjustment({ phase: 'normaler_cut', targetRatePct: -0.7, currentFatG: 70, fatMinG: 51, checkIns: mk([-0.7, -0.65]) })).toBeNull();
  });
  it('Zyklus: Gewicht zu hoch in der zweiten Zyklushälfte oder Periode → eine Woche abwarten', () => {
    const base = mk([-0.2, -0.2]);
    const luteal = base.map((c, i) => i === base.length - 1 ? { ...c, cyclePhase: 'luteal' } : c);
    const s = suggestAdjustment({ phase: 'normaler_cut', targetRatePct: -0.7, currentFatG: 70, fatMinG: 51, checkIns: luteal })!;
    expect(s.kcalChange).toBe(0);
    expect(s.deferred).toBe('zyklus');
    const period = base.map((c, i) => i === base.length - 1 ? { ...c, period: true } : c);
    expect(suggestAdjustment({ phase: 'normaler_cut', targetRatePct: -0.7, currentFatG: 70, fatMinG: 51, checkIns: period })!.deferred).toBe('zyklus');
    // Abnahme zu schnell: Zyklus ändert nichts (Wasser würde das Gewicht eher erhöhen)
    const fast = mk([-1.3, -1.3]).map((c, i, a) => i === a.length - 1 ? { ...c, cyclePhase: 'luteal' } : c);
    expect(suggestAdjustment({ phase: 'normaler_cut', targetRatePct: -0.7, currentFatG: 70, fatMinG: 51, checkIns: fast })!.kcalChange).toBeGreaterThan(0);
  });
  it('Bulk zu schnell → Kalorien runter', () => {
    const s = suggestAdjustment({ phase: 'lean_bulk', targetRatePct: 0.25, currentFatG: 90, fatMinG: 51, checkIns: mk([0.8, 0.7]) })!;
    expect(s.kcalChange).toBeLessThan(0);
  });
});

describe('Ziel-Planer', () => {
  const man = { sex: 'm' as const, age: 25, heightCm: 180, weightKg: 85, bodyFatPct: 14, trainingYears: 3 };
  it('10 kg Muskeln in 12 Monaten bei Erfahrenen: rot, mit Alternative', () => {
    const g = planGoal(man, { muscle: { kg: 10 }, weeks: monthsToWeeks(12) });
    expect(g.ampel).toBe('rot');
    expect(g.alternatives.length).toBeGreaterThan(0);
  });
  it('2 kg Muskeln in 12 Monaten bei Erfahrenen: grün', () => {
    expect(planGoal(man, { muscle: { kg: 2 }, weeks: monthsToWeeks(12) }).ampel).toBe('gruen');
  });
  it('Abnehmen 6 kg in 4 Monaten bei 68 kg: grün; 12 kg in 2 Monaten: nicht grün', () => {
    const w = { sex: 'f' as const, age: 32, heightCm: 168, weightKg: 68, bodyFatPct: 28, trainingYears: 0 };
    expect(planGoal(w, { loss: { kg: 6 }, weeks: monthsToWeeks(4) }).ampel).toBe('gruen');
    expect(planGoal(w, { loss: { kg: 12 }, weeks: monthsToWeeks(2) }).ampel).not.toBe('gruen');
  });
  it('Ziel-KFA: erreicht am Ende ungefähr den Ziel-KFA', () => {
    const g = planGoal(man, { loss: { bfPct: 10 }, weeks: 30 });
    expect(g.end.bfPct).toBeLessThanOrEqual(10.2);
  });
  it('Ohne KFA wird geschätzt und gewarnt', () => {
    const g = planGoal({ ...man, bodyFatPct: undefined }, { loss: { kg: 5 }, weeks: 12 });
    expect(g.bfEstimated).toBe(true);
  });
  it('Cut-Tempo nach Fettmasse (Alpert) und KFA-Obergrenze', () => {
    // 80 kg, 13 %: 10,4 kg Fett × 69 kcal = 718 kcal/Tag → 718 × 7 / 7700 / 80 = 0,82 %/Woche
    expect(alpertRatePct(80, 13)).toBeCloseTo(0.816, 2);
    expect(bestCutRatePct('m', 80, 13)).toBeCloseTo(0.816, 2);
    // 120 kg, 35 %: Alpert erlaubt > 2 %, Obergrenze 1,5 %
    expect(bestCutRatePct('m', 120, 35)).toBe(1.5);
    // Frau 62 kg, 26 %: Alpert ~1,6 %, aber Obergrenze 1,0 % unter 33 %
    expect(bestCutRatePct('f', 62, 26)).toBe(1.0);
  });
  it('Überschuss: mehr kcal bringen bei Trainierten kaum mehr Muskeln, bei Anfängern mehr', () => {
    const t = surplusShare(450, 'fortgeschritten') - surplusShare(150, 'fortgeschritten');
    const a = surplusShare(450, 'anfaenger') - surplusShare(150, 'anfaenger');
    expect(t).toBeLessThan(0.2);
    expect(a).toBeGreaterThan(t);
  });
});

describe('Split und Sicherheit', () => {
  it('Split nach Trainingstagen', () => {
    expect(recommendSplit({ days: 3, minutesPerSession: 60, experience: 'anfaenger', phase: 'erhalt' }).name).toBe('Ganzkörper');
    expect(recommendSplit({ days: 4, minutesPerSession: 60, experience: 'anfaenger', phase: 'erhalt' }).name).toMatch(/Oberkörper/);
    expect(recommendSplit({ days: 6, minutesPerSession: 60, experience: 'erfahren', phase: 'erhalt' }).name).toMatch(/Push/);
  });
  it('Warnungen: Schwangerschaft, Vorerkrankung, niedriger KFA, lange Diät', () => {
    const w = clientWarnings({ sex: 'm', age: 30, bodyFatPct: 7, weeksInDeficit: 14, safety: { pregnantOrBreastfeeding: false, medicalConditions: 'Diabetes Typ 2' } });
    expect(w.map(x => x.text).join(' ')).toMatch(/ärztliche Abklärung/);
    expect(w.map(x => x.text).join(' ')).toMatch(/niedriger KFA/);
    expect(w.map(x => x.text).join(' ')).toMatch(/Diet Break/);
  });
  it('Zu wenig Energie: Energieverfügbarkeit mit KFA, Untergrenze ohne KFA, nicht der Grundumsatz', () => {
    const base = { phase: 'normaler_cut' as const, fatG: 60, fatMinG: 50 };
    // 60 kg, 25 % KFA → 45 kg FFM; (1.500 − 200) ÷ 45 = 28,9 < 30
    expect(energyAvailability(1500, 200, 45)).toBeCloseTo(28.9, 1);
    expect(phaseWarnings({ ...base, sex: 'f', kcal: 1500, exerciseKcalPerDay: 200, weightKg: 60, bodyFatPct: 25 }).map(x => x.text).join(' ')).toMatch(/Energieverfügbarkeit/);
    // (1.600 − 100) ÷ 45 = 33 → keine Warnung, obwohl 1.600 kcal unter dem Grundumsatz liegen können
    expect(phaseWarnings({ ...base, sex: 'f', kcal: 1600, exerciseKcalPerDay: 100, weightKg: 60, bodyFatPct: 25 })).toEqual([]);
    // ohne KFA: Untergrenze 1.200 (Frauen) / 1.500 (Männer)
    expect(phaseWarnings({ ...base, sex: 'm', kcal: 1450, exerciseKcalPerDay: 0 }).map(x => x.text).join(' ')).toMatch(/Unter 1500 kcal|Unter 1\.500 kcal/);
    expect(phaseWarnings({ ...base, sex: 'f', kcal: 1450, exerciseKcalPerDay: 0 })).toEqual([]);
  });
});

describe('Gesamtberechnung', () => {
  const c: ClientInput = {
    sex: 'm', birthDate: '2001-06-01', heightCm: 180, weightKg: 85, bodyFatPct: 18, bodyFatMethod: 'caliper', trainingYears: 3,
    activity: { mode: 'detailliert', stepsPerDay: 8000, strength: { sessionsPerWeek: 4, minutesPerSession: 75, intensity: 'hart' }, cardio: [] },
  };
  it('Alter wird korrekt berechnet', () => {
    expect(ageAt('2001-06-01', new Date('2026-05-31T00:00:00'))).toBe(24);
    expect(ageAt('2001-06-01', new Date('2026-06-01T00:00:00'))).toBe(25);
  });
  it('liefert alle 7 Phasen mit Herleitung', () => {
    const r = calculateClient(c, new Date('2026-12-10T00:00:00'));
    expect(Object.keys(r.phases)).toHaveLength(7);
    for (const p of Object.values(r.phases)) {
      expect(p.target.kcal.why.length).toBeGreaterThan(10);
      expect(p.macros.protein.why.length).toBeGreaterThan(10);
    }
    expect(r.phases.harter_cut.target.kcal.value).toBeLessThan(r.phases.bulk.target.kcal.value);
  });
  it('Konfiguration ist überschreibbar', () => {
    const cfg = { ...defaultConfig, kcalPerKg: 7000 };
    const a = calculateClient(c, new Date('2026-12-10T00:00:00'));
    const b = calculateClient(c, new Date('2026-12-10T00:00:00'), cfg);
    expect(b.phases.normaler_cut.target.kcal.value).toBeGreaterThan(a.phases.normaler_cut.target.kcal.value);
  });
});

describe('Ziel-Planer: Kombi-Ziele, Wünsche, Korridore', () => {
  const fort = { sex: 'm' as const, age: 25, heightCm: 180, weightKg: 80, bodyFatPct: 13, trainingYears: 2 };
  it('Abnehmen + Muskeln: endet am Ziel, kein Aufbau angehängt', () => {
    const p = planGoal({ ...fort, weightKg: 85, bodyFatPct: 18 }, { muscle: {}, loss: {} });
    expect(p.horizon).toBe(false);
    expect(p.end.bfPct).toBeLessThanOrEqual(12.1);
    expect(p.timeline.some(s => s.role === 'aufbau')).toBe(false);
    expect(p.totalWeeks).toBeLessThan(30);
  });
  it('Mindestgewicht, das nur über lange Rekomposition ginge: Zeit geht vor, der KFA zählt', () => {
    const p = planGoal({ ...fort, weightKg: 72, bodyFatPct: 13 }, { main: 'formen', loss: { bfPct: 10 }, floorWeightKg: 70.5 });
    expect(p.totalWeeks).toBeLessThan(10);
    expect(p.warnings.join(' ')).toMatch(/Zeit geht vor/);
  });
  it('Mindestgewicht, das kaum bremst, wird eingehalten', () => {
    const p = planGoal({ ...fort, weightKg: 72, bodyFatPct: 13 }, { main: 'formen', loss: { bfPct: 11 }, floorWeightKg: 70 });
    expect(Math.min(...p.series.map(x => x.weightKg))).toBeGreaterThanOrEqual(69.9);
  });
  it('Besser aussehen: nach KFA erst abnehmen, dann Abnehmen + Muskeln, schlank → Lean Bulk', () => {
    expect(planGoal({ ...fort, weightKg: 95, bodyFatPct: 28 }, { main: 'aussehen' })).toMatchObject({ main: 'abnehmen' });
    expect(planGoal({ ...fort, weightKg: 80, bodyFatPct: 15 }, { main: 'aussehen' })).toMatchObject({ main: 'formen' });
    expect(planGoal({ ...fort, weightKg: 75, bodyFatPct: 11 }, { main: 'aussehen' })).toMatchObject({ main: 'aufbau', horizon: true });
  });
  it('Zielfigur „Bauchmuskeln sichtbar“ wird zum Ziel-KFA', () => {
    const p = planGoal({ ...fort, weightKg: 80, bodyFatPct: 16 }, { main: 'formen', looks: ['bauchmuskeln'] });
    expect(p.end.bfPct).toBeLessThanOrEqual(11.1);
  });
  it('Zielfigur „Breiter“: Muskelaufbau mit drin, Trainings-Hinweis', () => {
    expect(planGoal({ ...fort, weightKg: 78, bodyFatPct: 12 }, { main: 'aussehen', looks: ['breiter'] })).toMatchObject({ main: 'aufbau' });
    const p = planGoal({ ...fort, weightKg: 85, bodyFatPct: 16 }, { main: 'aussehen', looks: ['breiter', 'bauchmuskeln'] });
    expect(p.main).toBe('formen');
    expect(p.end.bfPct).toBeLessThanOrEqual(11.1);
    expect(planGoal({ ...fort, weightKg: 95, bodyFatPct: 28 }, { main: 'aussehen', looks: ['breiter'] }).main).toBe('abnehmen');
    expect(p.trainingHint).toMatch(/Oberkörper/);
  });
  it('Realitäts-Check: Ziel in der Zeit nicht machbar → was realistisch ist, plus Gesprächshilfe', () => {
    const p = planGoal({ ...fort, weightKg: 90, bodyFatPct: 25 }, { main: 'abnehmen', loss: { weightKg: 80 }, weeks: 6 });
    expect(p.reality?.text).toMatch(/nicht realistisch/);
    expect(p.reality?.talk).toMatch(/Etappenziel/);
    expect(p.decision.length).toBeGreaterThan(1);
  });
  it('Abnehmen + Muskeln: moderates Tempo (höchstens ca. 0,7 % pro Woche)', () => {
    const p = planGoal({ ...fort, weightKg: 85, bodyFatPct: 20 }, { main: 'formen', loss: { bfPct: 12 } });
    for (const seg of p.timeline.filter(s => s.role === 'cut')) expect(seg.ratePct).toBeGreaterThanOrEqual(-0.75);
    expect(p.end.muscleKg).toBeGreaterThan(0);
  });
  it('Abnehmen: ein zusammengefasster Cut statt vieler Mini-Phasen', () => {
    const p = planGoal({ ...fort, weightKg: 95, bodyFatPct: 28 }, { main: 'abnehmen', loss: { weightKg: 80 } });
    expect(p.timeline.filter(s => s.role === 'cut').length).toBe(1);
    expect(p.end.weightKg).toBeLessThanOrEqual(80.05);
  });
  const thin = { sex: 'm' as const, age: 20, heightCm: 175, weightKg: 65, bodyFatPct: 11, trainingYears: 0 };
  const big = { sex: 'm' as const, age: 35, heightCm: 182, weightKg: 120, bodyFatPct: 35, trainingYears: 0.5 };
  it('Muskeln ohne Zeitvorgabe: Lean Bulk, KFA bleibt im Korridor 11–15 %', () => {
    const g = planGoal(fort, { muscle: { kg: 5 } });
    expect(g.asap).toBe(true);
    expect(g.end.muscleKg).toBeGreaterThanOrEqual(4.95);
    expect(g.chosen).toMatch(/^Lean Bulk/);
    expect(g.end.maxBfPct).toBeLessThanOrEqual(15.3);
    expect(g.series[0].week).toBe(0);
    expect(g.series.at(-1)!.week).toBe(g.totalWeeks);
  });
  it('„Immer lean“: engerer Korridor (max. 13 %) und kleiner Überschuss', () => {
    const g = planGoal(fort, { muscle: { kg: 5 }, wishes: ['immer_lean'] });
    expect(g.end.maxBfPct).toBeLessThanOrEqual(13.3);
    expect(g.strategies.every(s => !s.name.includes('Bulk +') || s.name.startsWith('Lean'))).toBe(true);
    expect(g.wishCost).toBeTruthy();
  });
  it('Aufbau: Lean Bulk, Bulk nur bei Untergewicht, bei hohem KFA kein Cut vorneweg', () => {
    expect(planGoal(thin, { muscle: { kg: 8 } }).chosen).toMatch(/^Lean Bulk/);
    expect(planGoal({ ...thin, weightKg: 54 }, { muscle: { kg: 8 } }).strategies.some(s => /^Bulk/.test(s.name))).toBe(true);
    const fat = planGoal({ ...fort, weightKg: 85, bodyFatPct: 20 }, { main: 'aufbau', muscle: { kg: 3 } });
    expect(fat.timeline[0].role).not.toBe('mini_cut');
    expect(fat.timeline[0].role).not.toBe('cut');
  });
  it('Aufbau offen: rollierender Planungszeitraum (12 Wochen)', () => {
    const g = planGoal(thin, { muscle: {}, gain: {} });
    expect(g.horizon).toBe(true);
    expect(g.totalWeeks).toBe(12);
    expect(g.end.muscleKg).toBeGreaterThan(0.5);
  });
  it('Abnehmen offen = bis athletischer KFA (12 %)', () => {
    const g = planGoal(big, { loss: {} });
    expect(g.end.bfPct).toBeLessThanOrEqual(12.1);
  });
  it('Kein festes Limit für harte Cuts: bei viel Fett länger schnell', () => {
    const g = planGoal(big, { loss: {} });
    const hard = g.timeline.filter(t => t.phase === 'harter_cut').reduce((a, t) => a + t.weeks, 0);
    expect(hard).toBeGreaterThan(8);
  });
  it('Abnehmen + Muskeln (Zahl) endet erst, wenn beides erreicht ist', () => {
    const g = planGoal(big, { loss: { kg: 15 }, muscle: { kg: 3 } });
    expect(g.end.muscleKg).toBeGreaterThanOrEqual(2.95);
    expect(g.end.weightKg).toBeLessThanOrEqual(105.1);
  });
  it('Fester Termin beim Abnehmen: nicht schneller als nötig (muskelschonend)', () => {
    const g = planGoal(fort, { loss: { bfPct: 9 }, weeks: monthsToWeeks(3) });
    expect(g.ampel).toBe('gruen');
    expect(g.totalWeeks).toBeGreaterThanOrEqual(12);
  });
  it('Muskelziel über dem natürlichen Limit ist rot', () => {
    expect(planGoal({ ...fort, bodyFatPct: 10, trainingYears: 10, weightKg: 92 }, { muscle: { kg: 25 } }).ampel).toBe('rot');
  });
  it('Leitplanke: Essstörung in der Vorgeschichte → höchstens 0,7 %/Woche', () => {
    const g = planGoal({ ...big, noHardCut: true }, { loss: { kg: 10 } });
    expect(g.timeline.every(t => t.ratePct >= -0.71)).toBe(true);
  });
  it('Coach kann eine andere Strategie wählen', () => {
    const rec = planGoal(fort, { muscle: { kg: 5 } });
    const other = rec.strategies.find(s => !s.recommended)!;
    const g = planGoal(fort, { muscle: { kg: 5 }, strategy: other.name });
    expect(g.chosen).toBe(other.name);
    expect(g.overridden).toBe(true);
  });
  it('Plan → kcal/Makros je Phase: Aufbau über, Cut unter dem Bedarf', () => {
    const g = planGoal(fort, { muscle: { kg: 5 } });
    const base = { tdee: 2800, startWeightKg: 80, sex: 'm' as const, heightCm: 180, bfKnown: true, strengthKcalPerSession: 300, strengthSessionsPerWeek: 4, strengthMinutes: 60 };
    const build = g.timeline.find(t => t.role === 'aufbau')!;
    const cut = g.timeline.find(t => t.role === 'mini_cut')!;
    const nb = segmentNutrition(build, base), nc = segmentNutrition(cut, base);
    expect(nb.kcal).toBeGreaterThan(nb.tdee);
    expect(nc.kcal).toBeLessThan(nc.tdee);
    const m = nb.macros;
    expect(m.protein.value * 4 + m.fat.value * 9 + m.carbs.value * 4).toBeCloseTo(nb.kcal, 0);
  });
});

describe('Wochenziele', () => {
  it('hakt erfüllt / knapp / verfehlt ab', () => {
    const t = weeklyTargets({
      ratePct: -0.65, targetRatePct: -0.75, kcal: 2400, targetKcal: 2300, proteinG: 150, targetProteinG: 180,
      steps: 7000, targetSteps: 10000, sessions: 3, targetSessions: 4,
    });
    const st = Object.fromEntries(t.map(x => [x.key, x.status]));
    expect(st).toEqual({ gewicht: 'ok', kcal: 'ok', protein: 'nah', schritte: 'verfehlt', training: 'nah' });
  });
  it('lässt Ziele ohne Ist-Wert weg', () => {
    expect(weeklyTargets({ kcal: 2000, targetKcal: 2000, targetProteinG: 180 }).map(t => t.key)).toEqual(['kcal']);
  });
  it('Umsetzungs-Hinweis erst nach 2 Wochen deutlich daneben', () => {
    expect(adherenceNote([{ kcal: 2600, targetKcal: 2300 }])).toBeUndefined();
    expect(adherenceNote([{ kcal: 2600, targetKcal: 2300 }, { kcal: 2400, targetKcal: 2300 }])).toBeUndefined();
    expect(adherenceNote([{ kcal: 2600, targetKcal: 2300 }, { kcal: 2700, targetKcal: 2300 }])).toMatch(/über dem Ziel/);
  });
});
