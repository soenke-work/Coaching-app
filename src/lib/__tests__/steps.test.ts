import { describe, expect, it } from 'vitest';
import { recentSteps, stepMiss, stepOption, stepPlan, stepTargetAt } from '../steps';
import type { CheckInRecord, PhaseRecord } from '../../data/types';

const ph = (startDate: string) => ({ startDate } as PhaseRecord);
const ci = (date: string, avgSteps?: number) => ({ id: date, clientId: 'x', updatedAt: 0, date, avgSteps } as CheckInRecord);

describe('Schritt-Ziel', () => {
  it('unter 10.000: Ziel 10.000, steigt +1.000 pro Woche ab Phasenstart', () => {
    const p = stepPlan({ stepsPerDay: 4200 }, [ph('2026-01-01')]);
    expect(p.goal).toBe(10000);
    expect(stepTargetAt(p, '2026-01-08')).toBe(5000);
    expect(stepTargetAt(p, '2026-01-15')).toBe(6000);
    expect(stepTargetAt(p, '2026-03-01')).toBe(10000);
  });
  it('mehr als 10.000: behält seinen Wert (abgerundet auf 500)', () => {
    const p = stepPlan({ stepsPerDay: 13700 }, []);
    expect(p.goal).toBe(13500);
    expect(stepTargetAt(p, '2026-01-08')).toBe(13500);
  });
  it('ohne Steigerung sofort das Ziel; Handwert ersetzt das Ziel', () => {
    expect(stepTargetAt(stepPlan({ stepsPerDay: 4000, stepRamp: false }, [ph('2026-01-01')]), '2026-01-08')).toBe(10000);
    expect(stepTargetAt(stepPlan({ stepsPerDay: 4000, stepGoal: 7000 }, [ph('2026-01-01')]), '2026-03-08')).toBe(7000);
    expect(stepPlan({}, []).goal).toBe(10000);
  });
  it('Ø der letzten 2 Check-ins mit Schritten', () => {
    expect(recentSteps([ci('2026-01-08', 6000), ci('2026-01-15'), ci('2026-01-22', 8000), ci('2026-01-01', 1000)])).toBe(7000);
  });
});

describe('kcal oder Schritte', () => {
  const base = { kcalChange: -150, weightKg: 80, heightCm: 180 };
  it('Ziel nicht erreicht: erst Schritte', () => {
    const o = stepOption({ ...base, avgSteps: 7000, target: 10000 })!;
    expect(o.recommend).toBe('schritte');
    expect(o.newGoal).toBe(10000);
    expect(o.combo.newGoal).toBe(10000);
  });
  it('Ziel erreicht, viele Schritte nötig: Kombination', () => {
    expect(stepOption({ ...base, avgSteps: 10500, target: 10000 })!.recommend).toBe('kombi');
  });
  it('Ziel erreicht, wenig nötig: kcal', () => {
    expect(stepOption({ ...base, kcalChange: -50, avgSteps: 10500, target: 10000 })!.recommend).toBe('kcal');
  });
  it('kcal hoch: keine Schritt-Variante', () => {
    expect(stepOption({ ...base, kcalChange: 100, target: 10000 })).toBeUndefined();
  });
});

describe('Hinweis Schritte verfehlt', () => {
  const plan = stepPlan({ stepsPerDay: 8000, stepRamp: false }, []);
  it('2 Wochen unter 90 %: Hinweis mit kcal', () => {
    const m = stepMiss([{ c: ci('a', 6000), target: 10000 }, { c: ci('b', 6400), target: 10000 }], plan, 80, 180)!;
    expect(m.avg).toBe(6200);
    expect(m.missedKcal).toBeGreaterThan(100);
    expect(m.belowStartKcal).toBeGreaterThan(0);
  });
  it('eine Woche ok: kein Hinweis', () => {
    expect(stepMiss([{ c: ci('a', 9500), target: 10000 }, { c: ci('b', 6400), target: 10000 }], plan, 80, 180)).toBeUndefined();
  });
});
