import { describe, expect, it } from 'vitest';
import { computeAll, estimateBf } from '../compute';
import { defaultConfig } from '../../lib/engine';
import type { CheckInRecord, ClientRecord, PhaseRecord } from '../types';

const client = (goal: ClientRecord['goal']): ClientRecord => ({
  id: 'c1', createdAt: 0, updatedAt: 0, name: 'Test', consentDate: '2026-01-01',
  profile: {
    sex: 'm', birthDate: '2000-01-01', heightCm: 180, weightKg: 85, bodyFatPct: 18,
    activityMode: 'detail', stepsPerDay: 8000, strengthSessionsPerWeek: 4, strengthMinutes: 60, trainingYears: 3,
  } as unknown as ClientRecord['profile'],
  goal,
});
const ci = (date: string, w: number, bf?: number): CheckInRecord => ({ id: date, clientId: 'c1', date, updatedAt: 0, weightKg: w, bodyFatPct: bf });
const phase = (p: Partial<PhaseRecord>): PhaseRecord => ({
  id: 'p1', clientId: 'c1', phase: 'harter_cut', startDate: '2026-01-05', updatedAt: 0, startWeightKg: 85, startBfPct: 18,
  kcal: 2300, proteinG: 190, fatG: 55, carbsG: 250, targetRatePct: -1, adjustments: [], ...p,
});
const goal = { directions: ['muskel', 'abnehmen'] as const, mode: 'asap' as const, startedAt: '2026-01-05' };
const today = new Date('2026-03-16');

describe('Plan im Alltag: Start, KFA-Schätzung, Phasenwechsel', () => {
  it('KFA-Schätzung aus dem Gewichtsverlauf', () => {
    // 90 % Fett am Verlust: 85 kg/18 % → 78 kg
    const bf = estimateBf(phase({ planFatFrac: 0.9 }), 78)!;
    expect(bf).toBeCloseTo(((85 * 0.18 - 0.9 * 7) / 78) * 100, 5);
  });

  it('läuft der Cut noch, ist kein Wechsel fällig', () => {
    const f = computeAll(client({ main: 'abnehmen', mode: 'asap', startedAt: '2026-01-05' }), [ci('2026-01-12', 84.2), ci('2026-01-19', 83.4)],
      [phase({ planRole: 'cut', planFatFrac: 0.9, phase: 'normaler_cut' })], defaultConfig, new Date('2026-01-20'));
    expect(f.goal).toBeDefined();
    expect(f.phaseDue).toBeUndefined();
    expect(f.planBf?.estimated).toBe(true);
  });

  it('Abnehm-Ziel erreicht → Plan endet, kein Aufbau angehängt', () => {
    const f = computeAll(client({ main: 'formen', mode: 'asap', startedAt: '2026-01-05' }), [ci('2026-03-09', 78.5), ci('2026-03-15', 78)],
      [phase({ planRole: 'cut', planFatFrac: 0.9, phase: 'normaler_cut' })], defaultConfig, today);
    expect(f.phaseDue?.seg).toBeUndefined();
    expect(f.phaseDue?.reason).toMatch(/Ziel erreicht/);
  });

  it('neu eingetragener Profil-KFA zählt sofort, auch bei laufender Plan-Phase', () => {
    const c = client({ main: 'abnehmen', mode: 'asap', startedAt: '2026-01-05' });
    c.profile = { ...c.profile, bodyFatPct: 14, bodyFatSetAt: '2026-03-10' };
    const f = computeAll(c, [ci('2026-01-12', 84.2, 17), ci('2026-03-15', 80)], [phase({ planRole: 'cut', planFatFrac: 0.9 })], defaultConfig, today);
    expect(f.cur.bodyFatPct).toBe(14);
    expect(f.planBf).toEqual({ value: 14, estimated: false });
  });

  it('ohne KFA kein stiller BMI-Plan, erst nach Freigabe', () => {
    const c = client({ main: 'abnehmen', mode: 'asap' });
    c.profile = { ...c.profile, bodyFatPct: undefined };
    expect(computeAll(c, [], [], defaultConfig, today)).toMatchObject({ bfMissing: true, goal: undefined });
    c.profile.allowBfEstimate = true;
    const f = computeAll(c, [], [], defaultConfig, today);
    expect(f.goal?.bfEstimated).toBe(true);
  });

  it('laufender Mini-Cut wird bis zur Untergrenze zu Ende geführt', () => {
    // KFA gemessen 13,5 %: unter der Obergrenze 15 %, aber über der Untergrenze 11 % → Mini-Cut bleibt
    const f = computeAll(client({ main: 'aufbau', mode: 'asap', startedAt: '2026-01-05' }), [ci('2026-03-15', 84, 13.5)],
      [phase({ phase: 'normaler_cut', planRole: 'mini_cut', startDate: '2026-03-01' })], defaultConfig, today);
    expect(f.goal!.timeline[0].role).toBe('mini_cut');
    expect(f.phaseDue).toBeUndefined();
  });

  it('manuell gestartete Phase löst keinen Wechsel-Vorschlag aus', () => {
    const f = computeAll(client({ ...goal, directions: [...goal.directions] }), [ci('2026-03-15', 78)],
      [phase({})], defaultConfig, today);
    expect(f.phaseDue).toBeUndefined();
  });
});

describe('Endpunkt und Fortschritt seit Planstart', () => {
  const lean = (g: object) => client({ directions: ['muskel'], mode: 'monate', months: 6, ...g } as ClientRecord['goal']);
  it('Ende bei KFA: Plan endet mit Abschluss-Cut auf den Endpunkt', () => {
    const f = computeAll({ ...lean({ endMode: 'kfa', endBfPct: 11 }), profile: { ...lean({}).profile, bodyFatPct: 12, weightKg: 80 } }, [], [], defaultConfig, today);
    const tl = f.goal!.timeline;
    expect(tl[tl.length - 1].label).toBe('Abschluss-Cut');
    expect(f.goal!.end.bfPct).toBeLessThanOrEqual(11.1);
    expect(f.goal!.totalWeeks).toBeLessThanOrEqual(27);
  });
  it('ohne Endpunkt: Hinweis, wo der Plan landet', () => {
    const f = computeAll({ ...lean({}), profile: { ...lean({}).profile, bodyFatPct: 12, weightKg: 80 } }, [], [], defaultConfig, today);
    expect(f.goal!.endHint).toMatch(/endet bei ca\./);
  });
  it('Muskelziel zählt ab Planstart: schon Erreichtes wird abgezogen', () => {
    const goal = { directions: ['muskel'], muscleMode: 'kg', muscleKg: 3, mode: 'asap', startedAt: '2026-01-05', startWeightKg: 80, startBfPct: 12 } as ClientRecord['goal'];
    // fettfreie Masse 70,4 → 73,6 kg: +3,2 kg → Ziel erreicht
    const f = computeAll({ ...client(goal), profile: { ...client(goal).profile, weightKg: 80, bodyFatPct: 12 } },
      [ci('2026-03-15', 84, 12.4)], [], defaultConfig, today);
    expect(f.goal!.timeline.length).toBe(0);
  });
});

describe('Häkchen-Ziele und Soll/Ist', async () => {
  const { mainFromWants, planTrack } = await import('../compute');
  it('Häkchen → Hauptziel', () => {
    expect(mainFromWants(['abnehmen', 'muskeln'])).toBe('formen');
    expect(mainFromWants(['abnehmen', 'halten'])).toBe('abnehmen');
    expect(mainFromWants(['muskeln', 'halten'])).toBe('halten');
    expect(mainFromWants(['aussehen', 'muskeln'])).toBe('aufbau');
    expect(mainFromWants([])).toBe('aussehen');
    expect(mainFromWants(['abnehmen'], ['breiter'])).toBe('formen');
  });
  it('Soll/Ist: schwerer als geplant → Wochen hinter Plan', () => {
    const t = planTrack({ mode: 'asap', startedAt: '2026-01-05', startSeries: [[0, 85], [4, 83], [8, 81]], startTotalWeeks: 8 }, 84, '2026-02-02')!;
    expect(t.sollKg).toBe(83);
    expect(t.weeksAhead).toBeCloseTo(-2, 1);
    expect(t.plannedEnd).toBe('2026-03-02');
  });
});
