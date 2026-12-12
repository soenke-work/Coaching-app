/**
 * Krafttraining: Verlauf je Trainingstag + Übung und Ziele für die nächste Woche
 * (doppelte Progression je Satz). Reine Funktionen, keine Datenbank.
 */
import type { TrainingSettings, WorkoutRecord } from '../data/types';

export const DEFAULT_REPS: [number, number] = [6, 10];
/** Trainingstage, deren letztes Training länger als so viele Tage vor dem neuesten Training liegt, gelten als früherer Plan */
export const ACTIVE_DAYS = 35;
/** Übung gilt als abgesetzt, wenn sie an ihrem Trainingstag so lange nicht mehr gemacht wurde (gemessen an der letzten Einheit des Tages) */
export const DROPPED_DAYS = 14;

export interface SetResult { kg?: number; reps?: number }
export interface SetTarget {
  kg?: number;
  reps: number;
  /** Gewicht wird erhöht */
  up: boolean;
}
export type ProgressStatus = 'neu' | 'steigt' | 'gleich' | 'stagniert' | 'faellt';
export interface ExerciseProgress {
  day: string;
  exercise: string;
  range: [number, number];
  /** Übung ohne Gewicht (Klimmzug, Liegestütz): Fortschritt über Wiederholungen */
  bodyweight: boolean;
  sessions: { start: string; sets: SetResult[]; score: number }[];
  last: SetResult[];
  lastStart: string;
  targets: SetTarget[];
  status: ProgressStatus;
}
export interface TrainingDay {
  day: string;
  lastStart: string;
  sessionCount: number;
  active: boolean;
  exercises: ExerciseProgress[];
}

export const repRange = (s: TrainingSettings | undefined, exercise: string): [number, number] =>
  s?.exerciseReps?.[exercise] ?? [s?.repMin ?? DEFAULT_REPS[0], s?.repMax ?? DEFAULT_REPS[1]];

/** Geschätztes 1RM nach Epley; ohne Gewicht zählen die Wiederholungen */
export const setScore = (s: SetResult) => (s.kg != null && s.kg > 0 ? s.kg * (1 + (s.reps ?? 0) / 30) : s.reps ?? 0);

const workingSets = (w: WorkoutRecord, exercise: string): SetResult[] =>
  w.sets.filter(s => s.exercise === exercise && (s.type === 'normal' || s.type === 'failure') && (s.reps ?? 0) > 0)
    .sort((a, b) => a.set - b.set).map(s => ({ kg: s.kg != null && s.kg > 0 ? s.kg : undefined, reps: s.reps }));

/** Nächstes Gewicht: kleinste schon benutzte höhere Stufe dieser Übung (passt zu Maschinen-Stufen), sonst +2,5 kg (unter 10 kg: +1 kg) */
export function nextWeight(kg: number, used: number[]): number {
  const step = kg < 10 ? 1 : 2.5;
  const next = used.filter(x => x > kg + 1e-6).sort((a, b) => a - b)[0];
  if (next != null && next - kg <= Math.max(5, kg * 0.1)) return next;
  return Math.round((kg + step) * 100) / 100;
}

/** Doppelte Progression je Satz: oberes Ende erreicht → nächstes Gewicht ab unterem Ende, sonst gleiches Gewicht und eine Wiederholung mehr */
export function setTarget(s: SetResult, range: [number, number], used: number[]): SetTarget {
  const reps = s.reps ?? 0;
  if (s.kg == null) return { reps: reps + 1, up: false };
  if (reps >= range[1]) return { kg: nextWeight(s.kg, used), reps: range[0], up: true };
  return { kg: s.kg, reps: Math.min(range[1], Math.max(range[0], reps + 1)), up: false };
}

function status(scores: number[]): ProgressStatus {
  const n = scores.length;
  if (n < 2) return 'neu';
  if (n < 4) return scores[n - 1] > scores[0] * 1.005 ? 'steigt' : 'gleich';
  const last = scores.slice(-3), prev = scores.slice(Math.max(0, n - 6), n - 3);
  const bestPrev = Math.max(...prev);
  if (Math.max(...last) > bestPrev * 1.005) return 'steigt';
  if (scores[n - 1] < bestPrev * 0.95) return 'faellt';
  return 'stagniert';
}

export function trainingOverview(workouts: WorkoutRecord[], settings?: TrainingSettings): TrainingDay[] {
  const ws = [...workouts].sort((a, b) => a.start.localeCompare(b.start));
  if (!ws.length) return [];
  const newest = Date.parse(ws[ws.length - 1].start.slice(0, 10));
  // benutzte Gewichte je Übung (alle Tage)
  const used = new Map<string, number[]>();
  for (const w of ws) for (const s of w.sets) if (s.kg != null && s.kg > 0 && s.type !== 'warmup') {
    const a = used.get(s.exercise) ?? []; if (!a.includes(s.kg)) a.push(s.kg); used.set(s.exercise, a);
  }
  const byDay = new Map<string, WorkoutRecord[]>();
  for (const w of ws) byDay.set(w.day, [...(byDay.get(w.day) ?? []), w]);
  const days: TrainingDay[] = [];
  for (const [day, list] of byDay) {
    const lastW = list[list.length - 1];
    // Übungen der letzten Einheit, dazu alle, die an diesem Tag in den 2 Wochen davor gemacht wurden
    // (ausgelassen, z. B. wegen Schmerzen, ist nicht abgesetzt; eine Pause des ganzen Tages ändert nichts)
    const names: string[] = [];
    const lastT = Date.parse(lastW.start.slice(0, 10));
    for (const w of [...list].reverse()) {
      if (lastT - Date.parse(w.start.slice(0, 10)) > DROPPED_DAYS * 864e5) break;
      for (const s of w.sets) if (!names.includes(s.exercise) && workingSets(w, s.exercise).length) names.push(s.exercise);
    }
    const exercises = names.map((exercise): ExerciseProgress => {
      const sessions = list.map(w => ({ start: w.start, sets: workingSets(w, exercise) })).filter(x => x.sets.length)
        .map(x => ({ ...x, score: Math.max(...x.sets.map(setScore)) }));
      const lastS = sessions[sessions.length - 1];
      const range = repRange(settings, exercise);
      const bodyweight = lastS.sets.every(s => s.kg == null);
      return {
        day, exercise, range, bodyweight, sessions, last: lastS.sets, lastStart: lastS.start,
        targets: lastS.sets.map(s => setTarget(s, range, used.get(exercise) ?? [])),
        status: status(sessions.map(x => x.score)),
      };
    });
    days.push({
      day, lastStart: lastW.start, sessionCount: list.length, exercises,
      active: newest - Date.parse(lastW.start.slice(0, 10)) <= ACTIVE_DAYS * 864e5,
    });
  }
  return days.sort((a, b) => (a.active === b.active ? b.lastStart.localeCompare(a.lastStart) : a.active ? -1 : 1));
}

const de = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: 2 });
export const fmtSet = (s: SetResult) => (s.kg != null ? `${de(s.kg)} × ${s.reps ?? '–'}` : `${s.reps ?? '–'} Wdh.`);
export const fmtTarget = (t: SetTarget) => (t.kg != null ? `${de(t.kg)} × ${t.reps}` : `${t.reps} Wdh.`);
/** Satz aus Freitext: „32,5 x 7“, „32.5×7“, „32,5 kg 7“, „7“ (ohne Gewicht) */
export function parseSetText(s: string): SetResult | undefined {
  const t = s.trim().toLowerCase().replace(/kg/g, ' ').replace(/wdh\.?|reps?/g, ' ');
  if (!t) return undefined;
  const nums = t.match(/\d+(?:[.,]\d+)?/g)?.map(x => Number(x.replace(',', '.')));
  if (!nums?.length) return undefined;
  if (nums.length === 1) return { reps: Math.round(nums[0]) };
  return { kg: nums[0], reps: Math.round(nums[1]) };
}

/** Trackt der Klient sein Training mit Hevy? Profil-Einstellung, sonst an den letzten eingelesenen Trainings erkannt */
/** Standard: alle tracken mit Hevy; nur wenn beim Klienten ausdrücklich ausgeschaltet, Sätze im Wochen-Bogen */
export function usesHevy(profile: { trainingTracking?: 'hevy' | 'bogen' }, _workouts?: { source: string }[]): boolean {
  return profile.trainingTracking !== 'bogen';
}

/** Krafttrainings in der Woche bis zum Check-in (7 Tage, Check-in-Tag eingeschlossen) */
export function sessionsInWeek(workouts: { start: string; deletedAt?: number }[], checkInDate: string): number {
  const from = new Date(Date.parse(checkInDate) - 7 * 864e5).toISOString().slice(0, 10);
  const days = new Set(workouts.filter(w => !w.deletedAt && w.start.slice(0, 10) > from && w.start.slice(0, 10) <= checkInDate).map(w => w.start));
  return days.size;
}
