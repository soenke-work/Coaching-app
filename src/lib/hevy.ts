/**
 * Hevy-Export (CSV, eine Zeile pro Satz) einlesen. Läuft lokal im Browser.
 * Spalten: title, start_time, end_time, description, exercise_title, superset_id, exercise_notes,
 * set_index, set_type, weight_kg (oder weight_lbs), reps, distance_km, duration_seconds, rpe.
 */
import type { SetType, WorkoutRecord, WorkoutSet } from '../data/types';

/** CSV nach RFC 4180 (Anführungszeichen, Kommas und Zeilenumbrüche in Feldern) */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], field = '', q = false;
  const t = text.replace(/^\uFEFF/, '');
  const first = t.split(/\r?\n/, 1)[0];
  const delim = (first.match(/;/g)?.length ?? 0) > (first.match(/,/g)?.length ?? 0) ? ';' : ',';
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) {
      if (c === '"') { if (t[i + 1] === '"') { field += '"'; i++; } else q = false; }
      else field += c;
    } else if (c === '"') q = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some(x => x !== '')) rows.push(row);
      row = [];
    } else field += c;
  }
  row.push(field);
  if (row.some(x => x !== '')) rows.push(row);
  return rows;
}

const MONTHS: Record<string, number> = {
  jan: 1, januar: 1, january: 1, jän: 1, feb: 2, februar: 2, february: 2, mär: 3, märz: 3, mrz: 3, mar: 3, march: 3, apr: 4, april: 4,
  mai: 5, may: 5, jun: 6, juni: 6, june: 6, jul: 7, juli: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9,
  okt: 10, oktober: 10, oct: 10, october: 10, nov: 11, november: 11, dez: 12, dezember: 12, dec: 12, december: 12,
};
const pad = (v: number) => String(v).padStart(2, '0');

/** Hevy-Datum je nach Handy-Sprache: „9 Dez. 2026, 19:21“, „9 Dec 2026, 19:21“, „Dec 9, 2026, 7:21 PM“, ISO → JJJJ-MM-TTTHH:MM */
export function parseHevyDate(s: string): string | undefined {
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}T${pad(+m[4])}:${m[5]}`;
  const time = (hh: string, mm: string, ampm?: string) => {
    let h = Number(hh);
    if (ampm) { const pm = /p/i.test(ampm); if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12; }
    return `${pad(h)}:${mm}`;
  };
  const mon = (w: string) => MONTHS[w.toLowerCase().replace(/\.$/, '')];
  // 9 Dez. 2026, 19:21
  m = t.match(/^(\d{1,2})\.?\s+([A-Za-zÄÖÜäöü]+\.?)\s+(\d{4}),?\s+(\d{1,2}):(\d{2})\s*([AaPp]\.?[Mm]\.?)?/);
  if (m && mon(m[2])) return `${m[3]}-${pad(mon(m[2]))}-${pad(+m[1])}T${time(m[4], m[5], m[6])}`;
  // Dec 9, 2026, 7:21 PM
  m = t.match(/^([A-Za-zÄÖÜäöü]+\.?)\s+(\d{1,2}),?\s+(\d{4}),?\s+(\d{1,2}):(\d{2})\s*([AaPp]\.?[Mm]\.?)?/);
  if (m && mon(m[1])) return `${m[3]}-${pad(mon(m[1]))}-${pad(+m[2])}T${time(m[4], m[5], m[6])}`;
  // 09.12.2026, 19:21
  m = t.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4}),?\s+(\d{1,2}):(\d{2})/);
  if (m) return `${m[3]}-${pad(+m[2])}-${pad(+m[1])}T${pad(+m[4])}:${m[5]}`;
  return undefined;
}

/** Name des Trainingstags vereinheitlichen: „Schultern (copy)“ → „Schultern“ */
export const normalizeDay = (title: string) => title.replace(/\s*\((copy|kopie)\)\s*$/i, '').trim() || 'Training';
export const normalizeExercise = (name: string) => name.replace(/\s+/g, ' ').trim();

const SET_TYPES: Record<string, SetType> = { normal: 'normal', warmup: 'warmup', dropset: 'dropset', failure: 'failure' };
const numOf = (s?: string) => {
  if (s == null || s.trim() === '') return undefined;
  const v = Number(s.replace(',', '.'));
  return Number.isFinite(v) ? v : undefined;
};

export interface HevyImport {
  workouts: Omit<WorkoutRecord, 'updatedAt'>[];
  warnings: string[];
  sets: number;
}

export function parseHevyCsv(text: string, clientId: string): HevyImport {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('Die Datei ist leer.');
  const head = rows[0].map(h => h.trim().toLowerCase());
  const col = (n: string) => head.indexOf(n);
  const need = ['title', 'start_time', 'exercise_title', 'set_index', 'reps'];
  const missing = need.filter(n => col(n) < 0);
  if (missing.length) throw new Error(`Das sieht nicht nach einem Hevy-Export aus (Spalten fehlen: ${missing.join(', ')}).`);
  const warnings: string[] = [];
  const kgCol = col('weight_kg'), lbsCol = col('weight_lbs');
  if (kgCol < 0 && lbsCol >= 0) warnings.push('Gewichte waren in lbs und wurden in kg umgerechnet.');
  const byKey = new Map<string, Omit<WorkoutRecord, 'updatedAt'>>();
  let badDates = 0, sets = 0;
  for (const r of rows.slice(1)) {
    const g = (i: number) => (i >= 0 ? r[i] ?? '' : '');
    const title = g(col('title')).trim();
    const rawStart = g(col('start_time'));
    const start = parseHevyDate(rawStart);
    if (!start) { badDates++; continue; }
    const key = `hevy|${start}|${title}`;
    let w = byKey.get(key);
    if (!w) { w = { id: `${clientId}:${key}`, clientId, key, day: normalizeDay(title), start, source: 'hevy', sets: [] }; byKey.set(key, w); }
    let kg = kgCol >= 0 ? numOf(g(kgCol)) : undefined;
    if (kgCol < 0 && lbsCol >= 0) { const lb = numOf(g(lbsCol)); kg = lb != null ? Math.round(lb * 0.45359237 * 100) / 100 : undefined; }
    const set: WorkoutSet = {
      exercise: normalizeExercise(g(col('exercise_title'))),
      set: numOf(g(col('set_index'))) ?? 0,
      type: SET_TYPES[g(col('set_type')).trim().toLowerCase()] ?? 'normal',
      kg, reps: numOf(g(col('reps'))),
    };
    if (!set.exercise) continue;
    w.sets.push(set);
    sets++;
  }
  if (badDates) warnings.push(`${badDates} Zeilen mit unlesbarem Datum übersprungen.`);
  const workouts = [...byKey.values()].filter(w => w.sets.length).sort((a, b) => a.start.localeCompare(b.start));
  return { workouts, warnings, sets };
}
