import { describe, expect, it } from 'vitest';
import { normalizeDay, parseCsv, parseHevyCsv, parseHevyDate } from '../hevy';
import { nextWeight, parseSetText, sessionsInWeek, setTarget, trainingOverview, usesHevy } from '../training';
import type { WorkoutRecord } from '../../data/types';

const HEAD = '"title","start_time","end_time","description","exercise_title","superset_id","exercise_notes","set_index","set_type","weight_kg","reps","distance_km","duration_seconds","rpe"';
const row = (title: string, start: string, ex: string, i: number, type: string, kg: string, reps: number) =>
  `"${title}","${start}","${start}","","${ex}",,"",${i},"${type}",${kg},${reps},,,`;

describe('Hevy-Export einlesen', () => {
  it('Datum in Deutsch, Englisch und ISO', () => {
    expect(parseHevyDate('9 Dez. 2026, 19:21')).toBe('2026-12-09T19:21');
    expect(parseHevyDate('10 Juli 2025, 16:35')).toBe('2025-07-10T16:35');
    expect(parseHevyDate('3 März 2026, 7:05')).toBe('2026-03-03T07:05');
    expect(parseHevyDate('9 Dec 2026, 19:21')).toBe('2026-12-09T19:21');
    expect(parseHevyDate('Dec 9, 2026, 7:21 PM')).toBe('2026-12-09T19:21');
    expect(parseHevyDate('Dec 9, 2026, 12:05 AM')).toBe('2026-12-09T00:05');
    expect(parseHevyDate('2026-12-09 19:21:00')).toBe('2026-12-09T19:21');
    expect(parseHevyDate('gestern')).toBeUndefined();
  });

  it('CSV mit Anführungszeichen, Kommas und Zeilenumbrüchen in Feldern', () => {
    expect(parseCsv('a,b\n"x, y","z ""q""\nneu"\n')).toEqual([['a', 'b'], ['x, y', 'z "q"\nneu']]);
  });

  it('Workouts gruppieren, Tage vereinheitlichen, doppelt einlesen gibt gleiche ids', () => {
    const csv = [HEAD,
      row('Push', '7 Dez. 2026, 19:34', 'Bankdrücken', 0, 'warmup', '40', 10),
      row('Push', '7 Dez. 2026, 19:34', 'Bankdrücken', 1, 'normal', '80', 8),
      row('Push', '7 Dez. 2026, 19:34', 'Bankdrücken ', 2, 'normal', '80', 7),
      row('Schultern (copy)', '8 Dez. 2026, 18:00', 'Klimmzug', 0, 'normal', '', 9),
    ].join('\n');
    const a = parseHevyCsv(csv, 'k1'), b = parseHevyCsv(csv, 'k1');
    expect(a.workouts).toHaveLength(2);
    expect(a.workouts.map(w => w.id)).toEqual(b.workouts.map(w => w.id));
    expect(a.workouts[0]).toMatchObject({ day: 'Push', start: '2026-12-07T19:34', source: 'hevy' });
    expect(a.workouts[0].sets.map(s => s.exercise)).toEqual(['Bankdrücken', 'Bankdrücken', 'Bankdrücken']);
    expect(a.workouts[1].day).toBe('Schultern');
    expect(a.workouts[1].sets[0].kg).toBeUndefined();
    expect(normalizeDay('Trizeps (Kopie)')).toBe('Trizeps');
  });

  it('falsche Datei wird erkannt', () => {
    expect(() => parseHevyCsv('Name,Alter\nAnna,30', 'k')).toThrow(/Hevy-Export/);
  });
});

const W = (day: string, start: string, sets: [string, number | undefined, number, string?][]): WorkoutRecord => ({
  id: start, clientId: 'k', key: start, day, start, source: 'hevy', updatedAt: 0,
  sets: sets.map(([exercise, kg, reps, type], i) => ({ exercise, set: i, kg, reps, type: (type ?? 'normal') as never })),
});

describe('Progression', () => {
  it('doppelte Progression je Satz', () => {
    expect(setTarget({ kg: 30, reps: 7 }, [6, 10], [30, 32.5])).toEqual({ kg: 30, reps: 8, up: false });
    expect(setTarget({ kg: 30, reps: 10 }, [6, 10], [30, 32.5])).toEqual({ kg: 32.5, reps: 6, up: true });
    expect(setTarget({ kg: 30, reps: 8 }, [6, 8], [30, 32.5])).toEqual({ kg: 32.5, reps: 6, up: true });
    expect(setTarget({ kg: 30, reps: 3 }, [6, 10], [])).toEqual({ kg: 30, reps: 6, up: false });
    expect(setTarget({ reps: 9 }, [6, 10], [])).toEqual({ reps: 10, up: false });
  });

  it('nächstes Gewicht aus dem eigenen Verlauf, sonst 2,5 kg', () => {
    expect(nextWeight(109, [101, 109, 113])).toBe(113);
    expect(nextWeight(60, [60, 90])).toBe(62.5);
    expect(nextWeight(8, [])).toBe(9);
  });

  it('getrennt nach Trainingstag, Aufwärm- und Dropsätze zählen nicht', () => {
    const ws = [
      W('Push', '2026-12-01T18:00', [['Curl', 20, 10, 'warmup'], ['Curl', 40, 8], ['Curl', 40, 7], ['Curl', 25, 12, 'dropset']]),
      W('Arme', '2026-12-03T18:00', [['Curl', 50, 8], ['Curl', 50, 8]]),
      W('Push', '2026-12-08T18:00', [['Curl', 40, 9], ['Curl', 40, 8]]),
    ];
    const days = trainingOverview(ws);
    const push = days.find(d => d.day === 'Push')!.exercises[0];
    const arme = days.find(d => d.day === 'Arme')!.exercises[0];
    expect(push.last).toEqual([{ kg: 40, reps: 9 }, { kg: 40, reps: 8 }]);
    expect(push.targets).toEqual([{ kg: 40, reps: 10, up: false }, { kg: 40, reps: 9, up: false }]);
    expect(push.status).toBe('steigt');
    expect(arme.last).toEqual([{ kg: 50, reps: 8 }, { kg: 50, reps: 8 }]);
    expect(trainingOverview(ws, { repMin: 6, repMax: 8 }).find(d => d.day === 'Arme')!.exercises[0].targets[0]).toMatchObject({ kg: 52.5, up: true });
    expect(trainingOverview(ws, { exerciseReps: { Curl: [8, 12] } }).find(d => d.day === 'Push')!.exercises[0].range).toEqual([8, 12]);
  });

  it('Stagnation über 3 Einheiten und alte Trainingstage', () => {
    const dates = ['2026-10-01', '2026-10-08', '2026-10-15', '2026-10-22', '2026-10-29', '2026-11-05'];
    const ws = dates.map((d, i) => W('Pull', `${d}T18:00`, [['Rudern', 60, i < 3 ? 6 + i : 8]]));
    ws.push(W('Alt', '2026-06-01T18:00', [['Dips', undefined, 10]]));
    const days = trainingOverview(ws);
    expect(days[0].exercises[0].status).toBe('stagniert');
    expect(days.find(d => d.day === 'Alt')!.active).toBe(false);
  });

  it('Sätze aus Freitext', () => {
    expect(parseSetText('32,5 x 7')).toEqual({ kg: 32.5, reps: 7 });
    expect(parseSetText('32.5×7')).toEqual({ kg: 32.5, reps: 7 });
    expect(parseSetText('60kg 8')).toEqual({ kg: 60, reps: 8 });
    expect(parseSetText('12')).toEqual({ reps: 12 });
    expect(parseSetText('')).toBeUndefined();
  });
});

describe('Übungen bleiben im Plan', () => {
  const wk = (start: string, exs: string[]): WorkoutRecord => ({ id: start, clientId: 'k', key: start, day: 'Push', start, source: 'hevy', updatedAt: 0,
    sets: exs.map(e => ({ exercise: e, set: 0, type: 'normal' as const, kg: 20, reps: 8 })) });
  const names = (ws: WorkoutRecord[]) => trainingOverview(ws)[0].exercises.map(e => e.exercise).sort();
  it('bis 2 Wochen ausgelassen: bleibt; länger: abgesetzt, kommt wieder; Pause ändert nichts', () => {
    const base = [wk('2026-01-01T18:00', ['Bank', 'Fliegende']), wk('2026-01-08T18:00', ['Bank']), wk('2026-01-15T18:00', ['Bank'])];
    expect(names(base)).toEqual(['Bank', 'Fliegende']);
    const dropped = [...base, wk('2026-01-22T18:00', ['Bank'])];
    expect(names(dropped)).toEqual(['Bank']);
    expect(names([...dropped, wk('2026-01-29T18:00', ['Bank', 'Fliegende'])])).toEqual(['Bank', 'Fliegende']);
    // 6 Wochen krank, danach wieder normal: alles noch da
    expect(names([wk('2026-01-01T18:00', ['Bank', 'Fliegende']), wk('2026-02-12T18:00', ['Bank', 'Fliegende'])])).toEqual(['Bank', 'Fliegende']);
  });
});

describe('Hevy im Check-in', () => {
  it('Profil-Einstellung schlägt Erkennung', () => {
    expect(usesHevy({}, [{ source: 'hevy' }])).toBe(true);
    expect(usesHevy({ trainingTracking: 'bogen' }, [{ source: 'hevy' }])).toBe(false);
    expect(usesHevy({ trainingTracking: 'hevy' }, [])).toBe(true);
    expect(usesHevy({}, [])).toBe(true); // Standard: Hevy, außer ausdrücklich ausgeschaltet
  });
  it('Trainings der Woche zählen', () => {
    const w = (start: string) => ({ start });
    expect(sessionsInWeek([w('2026-12-08T18:00'), w('2026-12-10T18:00'), w('2026-12-14T09:00'), w('2026-12-15T07:00'), w('2026-12-16T07:00')], '2026-12-15')).toBe(3);
  });
});
