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
  it('Kennzahlen und Trainingsfortschritt im Zeitraum', () => {
    const r = reportData({ checkIns, workouts, from: '2026-11-05', to: '2026-12-03', weekTargets: { met: 9, total: 12 } });
    expect(r.tiles.map(t => t.label)).toEqual(['Gewicht (Wochenschnitt)', 'Taille', 'Wochenziele erreicht']);
    expect(r.tiles[0]).toMatchObject({ value: '80,4 kg', sub: '-1,6 kg seit 05.11.' });
    expect(r.tiles[1].sub).toBe('-1,5 cm seit 05.11.');
    expect(r.tiles[2].value).toBe('75 %');
    expect(r.training?.sessions).toBe(2);
    expect(r.training?.highlights[0]).toMatchObject({ exercise: 'Bankdrücken', before: '80 × 6', after: '82,5 × 7' });
  });
  it('PDF entsteht', async () => {
    const d = reportData({ checkIns, workouts, from: '2026-11-05', to: '2026-12-03' });
    const bytes = await generateReportPdf({ ...d, clientName: 'Anna', note: 'Super Monat!' });
    expect(bytes.length).toBeGreaterThan(1000);
  });
});
