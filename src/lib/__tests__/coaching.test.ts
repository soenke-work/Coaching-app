import { describe, expect, it } from 'vitest';
import { checkInSchedule, checkInSignals, deleteFrom } from '../coaching';
import type { CheckInRecord, PhaseRecord } from '../../data/types';

const client = (anchor: string, sheetSentFor?: string) => ({ checkInAnchor: anchor, createdAt: 0, sheetSentFor });
const ci = (date: string, x: Partial<CheckInRecord> = {}): CheckInRecord => ({ id: date, clientId: 'k', date, updatedAt: 0, ...x });

describe('Check-in-Rhythmus', () => {
  it('erste Woche nach dem Anlegen', () => {
    const s = checkInSchedule(client('2026-12-01'), [], '2026-12-03');
    expect(s).toMatchObject({ nextDue: '2026-12-08', status: 'start', sheetMissing: true });
    expect(checkInSchedule(client('2026-12-01', '2026-12-08'), [], '2026-12-07')).toMatchObject({ status: 'bald', sheetMissing: false });
  });
  it('heute fällig, überfällig, erledigt', () => {
    expect(checkInSchedule(client('2026-12-01'), [], '2026-12-08')).toMatchObject({ status: 'heute', nextDue: '2026-12-08' });
    expect(checkInSchedule(client('2026-12-01'), [], '2026-12-10')).toMatchObject({ status: 'ueberfaellig', overdueDays: 2, nextDue: '2026-12-08' });
    expect(checkInSchedule(client('2026-12-01'), [ci('2026-12-09')], '2026-12-10')).toMatchObject({ status: 'erledigt', nextDue: '2026-12-15', sheetMissing: true });
    expect(checkInSchedule(client('2026-12-01', '2026-12-15'), [ci('2026-12-09')], '2026-12-10')).toMatchObject({ sheetMissing: false });
  });
  it('früher Check-in zählt für den kommenden Termin', () => {
    expect(checkInSchedule(client('2026-12-01'), [ci('2026-12-01'), ci('2026-12-13')], '2026-12-13')).toMatchObject({ status: 'erledigt', nextDue: '2026-12-22' });
  });
});

const cut: PhaseRecord = { id: 'p', clientId: 'k', phase: 'normaler_cut', startDate: '2026-09-01', kcal: 1800, proteinG: 140, fatG: 55, carbsG: 180, targetRatePct: -0.7, adjustments: [], updatedAt: 0 };

describe('Warnsignale', () => {
  const base = { phases: [cut], today: '2026-12-10' };
  it('Periode bleibt aus', () => {
    const weeks = ['2026-10-01', '2026-10-08', '2026-10-15', '2026-10-22', '2026-10-29', '2026-11-05', '2026-11-12', '2026-11-19', '2026-11-26', '2026-12-03', '2026-12-10'];
    const cis = weeks.map((d, i) => ci(d, { period: i === 0 }));
    const s = checkInSignals({ ...base, checkIns: cis, sex: 'f', cycleTracking: true });
    expect(s.find(x => x.id === 'periode')).toMatchObject({ level: 'hinweis' });
    expect(checkInSignals({ ...base, checkIns: cis, sex: 'm' }).find(x => x.id === 'periode')).toBeUndefined();
    expect(checkInSignals({ ...base, checkIns: cis.map(c => ({ ...c, period: c.date === '2026-11-26' })), sex: 'f', cycleTracking: true }).find(x => x.id === 'periode')).toBeUndefined();
  });
  it('Energie, Schlaf, Hunger, sehr wenig gegessen', () => {
    const cis = [ci('2026-11-26', { energy: 2 }), ci('2026-12-03', { energy: 1, sleepHours: 5.5, hunger: 5, avgKcal: 1400 }), ci('2026-12-10', { energy: 2, sleepHours: 5, hunger: 5, avgKcal: 1350 })];
    const ids = checkInSignals({ ...base, checkIns: cis, sex: 'm' }).map(x => x.id);
    expect(ids).toEqual(expect.arrayContaining(['energie', 'schlaf', 'hunger', 'kcal']));
    // Frau ohne KFA: 1.350 kcal liegt über der Untergrenze 1.200
    expect(checkInSignals({ ...base, checkIns: cis, sex: 'f' }).find(x => x.id === 'kcal')).toBeUndefined();
  });
  it('Energieverfügbarkeit mit KFA statt Grundumsatz', () => {
    const cis = [ci('2026-12-03', { avgKcal: 1700 }), ci('2026-12-10', { avgKcal: 1650 })];
    // (1.650 − 300) ÷ 50 kg = 27 < 30
    expect(checkInSignals({ ...base, checkIns: cis, sex: 'f', ffmKg: 50, exerciseKcalPerDay: 300 }).find(x => x.id === 'kcal')).toMatchObject({ title: 'Energieverfügbarkeit niedrig' });
    // (1.650 − 100) ÷ 50 = 31: ok, obwohl unter einem typischen Grundumsatz
    expect(checkInSignals({ ...base, checkIns: cis, sex: 'f', ffmKg: 50, exerciseKcalPerDay: 100 }).find(x => x.id === 'kcal')).toBeUndefined();
  });
  it('Abnahme zu schnell, aber nicht in den ersten 2 Wochen', () => {
    const cis = [ci('2026-11-26', { weightKg: 80 }), ci('2026-12-03', { weightKg: 78.9 }), ci('2026-12-10', { weightKg: 77.8 })];
    expect(checkInSignals({ ...base, checkIns: cis }).find(x => x.id === 'tempo')).toMatchObject({ level: 'hinweis' });
    expect(checkInSignals({ ...base, phases: [{ ...cut, startDate: '2026-11-20' }], checkIns: cis }).find(x => x.id === 'tempo')).toBeUndefined();
  });
  it('alte Daten lösen nichts aus', () => {
    const cis = [ci('2026-09-01', { energy: 1 }), ci('2026-09-08', { energy: 1 }), ci('2026-09-15', { energy: 1 })];
    expect(checkInSignals({ ...base, checkIns: cis })).toEqual([]);
  });
});

describe('Löschfrist', () => {
  it('Verjährung: Ende des 3. Jahres nach Ende', () => {
    expect(deleteFrom('2026-03-15')).toBe('2030-01-01');
    expect(deleteFrom('2026-03-15', 12)).toBe('2027-03-15');
    expect(deleteFrom('2026-03-15', 'sofort')).toBe('2026-03-15');
  });
});
