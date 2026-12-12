import { describe, expect, it } from 'vitest';
import { generateReportPdf } from '../reportPdf';
import { goalType, progressReport, quarterDue, quarterReport, quarters, reportPreview, type ReportCtx } from '../reports';
import { evaluateWeeks } from '../weeks';
import { defaultConfig } from '../engine/config';
import type { CheckInRecord, ClientRecord, PhaseRecord, WorkoutRecord } from '../../data/types';

const ci = (date: string, x: Partial<CheckInRecord>): CheckInRecord => ({ id: date, clientId: 'k', date, updatedAt: 0, ...x });
const w = (start: string, ex: string, kg: number, reps: number): WorkoutRecord => ({ id: start + ex, clientId: 'k', key: start + ex, day: 'Push', start, source: 'hevy', updatedAt: 0, sets: [{ exercise: ex, set: 0, type: 'normal', kg, reps }] });
const add = (iso: string, d: number) => new Date(Date.parse(iso) + d * 864e5).toISOString().slice(0, 10);

const client = (goal: ClientRecord['goal']): ClientRecord => ({
  id: 'k', name: 'Anna', createdAt: Date.parse('2026-01-01'), updatedAt: 0, goal,
  profile: { sex: 'f', weightKg: 80, waistCm: 92, bodyFatPct: 32, bodyFatMethod: 'navy', strengthSessionsPerWeek: 3 } as ClientRecord['profile'],
});
const cut: PhaseRecord = { id: 'p', clientId: 'k', phase: 'normaler_cut', startDate: '2026-01-01', kcal: 1800, proteinG: 140, fatG: 55, carbsG: 180, targetRatePct: -0.5, adjustments: [], updatedAt: 0, planLabel: 'Cut' };

/** 12 Wochen ab 2026-01-01, Woche 5 fehlt, kcal in Wochen 1–10 getroffen, Protein in 8 Wochen */
function makeCheckIns(): CheckInRecord[] {
  const out: CheckInRecord[] = [ci('2026-01-01', { weightKg: 80, waistCm: 92, bodyFatPct: 32, bodyFatMethod: 'navy' })];
  for (let k = 1; k <= 12; k++) {
    if (k === 5) continue;
    out.push(ci(add('2026-01-01', 7 * k), {
      weightKg: 80 - 0.4 * k, avgKcal: k <= 10 ? 1800 : 2300, avgProteinG: k <= 8 ? 140 : 90, trainingSessions: 3,
      ...(k === 12 ? { waistCm: 87, bodyFatPct: 29, bodyFatMethod: 'navy' as const } : {}),
    }));
  }
  return out;
}

function ctx(c: ClientRecord, checkIns: CheckInRecord[], workouts: WorkoutRecord[] = []): ReportCtx {
  return {
    client: c, checkIns, phases: [cut], workouts,
    weeks: evaluateWeeks(checkIns, [cut], () => undefined, 3, defaultConfig),
    hasSteps: () => false, phaseLabel: p => p.planLabel ?? p.phase,
  };
}

describe('Quartale', () => {
  it('fest ab dem ersten Check-in, fällig nach Ende', () => {
    const qs = quarters('2026-01-01', '2026-04-10');
    expect(qs.map(q => [q.n, q.to, q.complete])).toEqual([[1, '2026-03-26', true], [2, '2026-06-18', false]]);
    expect(quarterDue('2026-01-01', undefined, '2026-03-20')).toBeUndefined();
    expect(quarterDue('2026-01-01', undefined, '2026-03-26')).toBe('2026-03-26');
    expect(quarterDue('2026-01-01', '2026-03-26', '2026-04-10')).toBeUndefined();
  });
});

describe('Quartalsbericht', () => {
  const cis = makeCheckIns();
  const r = quarterReport(ctx(client({ directions: ['abnehmen'], mode: 'asap' }), cis), quarters('2026-01-01', '2026-04-10')[0], false);
  it('Wochenziele: X von 12, nicht eingetragen zählt als nicht erreicht', () => {
    const t = Object.fromEntries(r.targets.map(x => [x.label, x]));
    expect(t.Kalorien).toMatchObject({ reached: 9, total: 12, missing: 1, ok: false });
    expect(t.Protein).toMatchObject({ reached: 7, total: 12, missing: 1 });
    expect(t.Krafttraining).toMatchObject({ reached: 11, total: 12, missing: 1, ok: true });
  });
  it('Körper nur im Quartal, Fett-/Magermasse bei gleicher Methode', () => {
    const rows = Object.fromEntries(r.rows.map(x => [x.label, x]));
    expect(rows.Gewicht.change).toBeCloseTo(-4.8);
    expect(rows.Taille.change).toBe(-5);
    expect(rows.Fettmasse.approx).toBe(true);
    expect(rows.Fettmasse.change).toBeCloseTo(75.2 * 0.29 - 80 * 0.32);
  });
  it('Phase: geplant und erreicht', () => {
    expect(r.phases).toHaveLength(1);
    expect(r.phases[0].label).toBe('Cut');
    expect(r.phases[0].actual).toBeCloseTo(-4.8);
    expect(r.phases[0].planned!).toBeLessThan(0);
  });
  it('laufendes Quartal: kommende Wochen zählen nicht', () => {
    const part = cis.filter(c => c.date <= '2026-02-05');
    const r3 = quarterReport(ctx(client({ directions: ['abnehmen'], mode: 'asap' }), part), quarters('2026-01-01', '2026-02-09')[0], false, '2026-02-09');
    const kcal = r3.targets.find(t => t.label === 'Kalorien')!;
    expect(kcal).toMatchObject({ total: 5, missing: 1, reached: 4 });
  });
  it('keine Fettmasse bei unterschiedlicher Methode', () => {
    const other = cis.map(c => (c.date === '2026-03-26' ? { ...c, bodyFatMethod: 'bia' as const } : c));
    const r2 = quarterReport(ctx(client({ directions: ['abnehmen'], mode: 'asap' }), other), quarters('2026-01-01', '2026-04-10')[0], false);
    expect(r2.rows.find(x => x.label === 'Fettmasse')).toBeUndefined();
  });
});

describe('Zwischen- und Abschlussbericht', () => {
  const cis = makeCheckIns();
  it('Ziel-Typ', () => {
    expect(goalType({ mode: 'asap', directions: ['abnehmen', 'muskel'] })).toBe('rekomp');
    expect(goalType({ mode: 'asap', main: 'aufbau' })).toBe('muskel');
  });
  it('Ziel erreicht nur ab 100 %', () => {
    const ok = progressReport(ctx(client({ directions: ['abnehmen'], lossMode: 'kg', lossKg: 4, mode: 'asap' }), cis), 'abschluss', false);
    expect(ok.achieved).toHaveLength(1);
    expect(ok.rows[0].label).toBe('Gewicht');
    expect(ok.highlights.join(' ')).toContain('leichter');
    const no = progressReport(ctx(client({ directions: ['abnehmen'], lossMode: 'kg', lossKg: 6, mode: 'asap' }), cis), 'zwischen', false);
    expect(no.achieved).toHaveLength(0);
  });
  it('Muskelaufbau: Magermasse zuerst, Training seit Start', () => {
    const ws = [w('2026-01-02T18:00', 'Bankdrücken', 40, 8), w('2026-02-02T18:00', 'Bankdrücken', 42.5, 8), w('2026-03-20T18:00', 'Bankdrücken', 45, 8),
      w('2026-02-10T18:00', 'Dips', 0, 8), w('2026-03-21T18:00', 'Dips', 0, 6)];
    const r = progressReport(ctx(client({ directions: ['muskel'], mode: 'asap' }), cis, ws), 'abschluss', true);
    expect(r.rows[0].label).toBe('Magermasse');
    expect(r.training).toMatchObject({ compared: 2, stronger: 1 });
    expect(r.training?.highlights[0]).toMatchObject({ before: '40 × 8', after: '45 × 8' });
  });
  it('PDF entsteht', async () => {
    const r = progressReport(ctx(client({ directions: ['abnehmen'], lossMode: 'kg', lossKg: 4, mode: 'asap' }), cis), 'abschluss', false);
    const bytes = await generateReportPdf(r, { clientName: 'Anna', note: 'Stark gemacht!' });
    expect(bytes.length).toBeGreaterThan(1000);
  });
  it('Zwischenbericht: nur Positives, Zahlen unverändert; Abschluss bleibt vollständig', () => {
    // Taille wird größer (gegen das Ziel), Gewicht sinkt
    const bad = cis.map(c => (c.date === '2026-03-26' ? { ...c, waistCm: 93 } : c));
    const ws = [w('2026-01-02T18:00', 'Bankdrücken', 40, 8), w('2026-03-20T18:00', 'Bankdrücken', 45, 8),
      w('2026-01-03T18:00', 'Dips', 0, 10), w('2026-03-21T18:00', 'Dips', 0, 6)];
    const c = client({ directions: ['abnehmen'], mode: 'asap' });
    const z = progressReport(ctx(c, bad, ws), 'zwischen', true);
    const a = progressReport(ctx(c, bad, ws), 'abschluss', true);
    expect(z.positiveOnly).toBe(true);
    expect(z.rows.find(r => r.label === 'Taille')).toBeUndefined();
    expect(a.rows.find(r => r.label === 'Taille')?.change).toBe(1);
    // gezeigte Werte identisch mit dem vollständigen Bericht
    for (const r of z.rows) expect(r).toEqual(a.rows.find(x => x.label === r.label));
    expect(z.rows.find(r => r.label === 'Magermasse')).toBeUndefined();
    expect(z.series.map(s => s.label)).toEqual(['Gewicht (Wochenschnitt)']);
    expect(a.series).toHaveLength(2);
    expect(z.targets.every(t => t.ok && t.missing === 0)).toBe(true);
    expect(a.targets.some(t => !t.ok)).toBe(true);
    expect(z.highlights).toContain('bei 1 Übung stärker geworden');
    expect(a.highlights).toContain('bei 1 von 2 Übungen stärker geworden');
    const pv = reportPreview(z, a);
    expect(pv.omitted).toEqual(expect.arrayContaining(['Taille', 'Magermasse', 'Kurve Taille']));
    expect(pv.parts.find(p => p.label === 'Körper')?.value).not.toContain('Taille');
    expect(reportPreview(a).omitted).toEqual([]);
  });
  it('ausgetauschte Übung nach 2 Wochen raus', () => {
    const c = client({ directions: ['muskel'], mode: 'asap' });
    const base = [w('2026-01-02T18:00', 'Bankdrücken', 40, 8), w('2026-01-02T18:01', 'Fliegende', 10, 10), w('2026-01-20T18:00', 'Fliegende', 12, 10)];
    // Bankdrücken läuft weiter, Fliegende 10 Tage nicht mehr: zählt noch
    const three = [...base, w('2026-01-30T18:00', 'Bankdrücken', 45, 8)];
    expect(progressReport(ctx(c, cis, three), 'abschluss', true).training?.compared).toBe(2);
    // 5 Wochen nicht mehr: ausgetauscht, zählt im Bericht nicht
    const five = [...base, w('2026-02-24T18:00', 'Bankdrücken', 45, 8)];
    expect(progressReport(ctx(c, cis, five), 'abschluss', true).training?.compared).toBe(1);
  });
});
