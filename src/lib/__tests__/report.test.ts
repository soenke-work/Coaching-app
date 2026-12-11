import { describe, expect, it } from 'vitest';
import { generateReportPdf, reportData } from '../reportPdf';
import type { CheckInRecord, WorkoutRecord } from '../../data/types';

const ci = (date: string, x: Partial<CheckInRecord>): CheckInRecord => ({ id: date, clientId: 'k', date, updatedAt: 0, ...x });
const w = (start: string, kg: number, reps: number): WorkoutRecord => ({ id: start, clientId: 'k', key: start, day: 'Push', start, source: 'hevy', updatedAt: 0, sets: [{ exercise: 'Bankdrücken', set: 0, type: 'normal', kg, reps }] });

describe('Monatsbericht', () => {
  const checkIns = [
    ci('2026-11-05', { weightKg: 82, waistCm: 90 }), ci('2026-11-12', { weightKg: 81.6 }), ci('2026-11-19', { weightKg: 81.1 }),
    ci('2026-11-26', { weightKg: 80.9 }), ci('2026-12-03', { weightKg: 80.4, waistCm: 88.5 }),
  ];
  const workouts = [w('2026-11-04T18:00', 80, 6), w('2026-11-18T18:00', 80, 8), w('2026-12-02T18:00', 82.5, 7)];
  it('Körper im Zeitraum und seit Start, Training nur auf Wunsch', () => {
    const r = reportData({ checkIns, workouts, from: '2026-11-12', to: '2026-12-03', withTraining: true });
    expect(r.rows.map(x => x.label)).toEqual(['Gewicht', 'Taille']);
    expect(r.rows[0].now).toBe(80.4);
    expect(r.rows[0].period).toBeCloseTo(-1.2);
    expect(r.rows[0].start).toBeCloseTo(-1.6);
    expect(r.rows[1]).toMatchObject({ now: 88.5, period: -1.5, start: -1.5 });
    expect(r.series[1].points).toHaveLength(2);
    expect(r.training?.sessions).toBe(2);
    expect(r.training?.highlights[0]).toMatchObject({ exercise: 'Bankdrücken', before: '80 × 6', after: '82,5 × 7' });
    expect(reportData({ checkIns, workouts, from: '2026-11-12', to: '2026-12-03' }).training).toBeUndefined();
  });
  it('PDF entsteht', async () => {
    const d = reportData({ checkIns, workouts, from: '2026-11-05', to: '2026-12-03' });
    const bytes = await generateReportPdf({ ...d, clientName: 'Anna', note: 'Super Monat!' });
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
