/**
 * Daten für Quartals-, Zwischen- und Abschlussbericht (reine Funktionen).
 * Quartale zählen ab dem ersten Check-in: Quartal n = (Start + 84·(n−1), Start + 84·n].
 */
import type { BfMethod } from './engine';
import type { CheckInRecord, ClientRecord, GoalSettings, PhaseRecord, WorkoutRecord } from '../data/types';
import { normalizeGoal } from '../data/compute';
import { weekWeight } from './engine';
import { fmtSet, setScore, trainingOverview } from './training';
import { phaseAt, type WeekEval } from './weeks';

export const QUARTER_DAYS = 84;
const DAY = 864e5;
const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * DAY).toISOString().slice(0, 10);
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// ---------------------------------------------------------------------------
// Bausteine

export interface MeasureRow {
  label: string;
  unit: string;
  now: number;
  change?: number;
  /** geschätzt (Fett-/Magermasse aus KFA) */
  approx?: boolean;
}
export interface TargetLine { label: string; reached: number; total: number; missing: number; ok: boolean }
export interface PhaseLine { label: string; weeks: number; planned?: number; actual?: number; ok?: boolean }
export interface Series { label: string; unit: string; points: { date: string; v: number }[] }
export interface TrainingPart { sessions: number; stronger: number; compared: number; highlights: { exercise: string; before: string; after: string }[] }

export interface ReportContent {
  kind: 'quartal' | 'zwischen' | 'abschluss';
  /** Motivationsbericht: nur Positives (Werte unverändert, Negatives wird weggelassen) */
  positiveOnly?: boolean;
  /** Beginn (ausschließlich) und Ende */
  from: string;
  to: string;
  quarter?: number;
  goalText?: string;
  achieved: string[];
  highlights: string[];
  rows: MeasureRow[];
  targets: TargetLine[];
  phases: PhaseLine[];
  series: Series[];
  training?: TrainingPart;
}

/** Messpunkt aus Check-in oder Fragebogen (Profil) */
interface Point { date: string; weight?: number; waist?: number; hip?: number; chest?: number; arm?: number; thigh?: number; bf?: number; method?: BfMethod }

function points(client: ClientRecord, checkIns: CheckInRecord[]): Point[] {
  const p = client.profile;
  const out: Point[] = [];
  const created = new Date(client.createdAt || Date.now()).toISOString().slice(0, 10);
  if (p && (p.weightKg || p.waistCm || p.bodyFatPct)) {
    out.push({ date: created, weight: p.weightKg, waist: p.waistCm, hip: p.hipCm, chest: p.chestCm, bf: p.bodyFatPct, method: p.bodyFatMethod });
  }
  for (const c of [...checkIns].sort((a, b) => a.date.localeCompare(b.date))) {
    out.push({ date: c.date, weight: weekWeight(c), waist: c.waistCm, hip: c.hipCm, chest: c.chestCm, arm: c.armCm, thigh: c.thighCm, bf: c.bodyFatPct, method: c.bodyFatMethod });
  }
  // Profil nach dem ersten Check-in-Datum? dann gilt der Check-in
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

const MEASURES: { key: keyof Point; label: string; unit: string }[] = [
  { key: 'weight', label: 'Gewicht', unit: 'kg' },
  { key: 'waist', label: 'Taille', unit: 'cm' },
  { key: 'hip', label: 'Hüfte', unit: 'cm' },
  { key: 'chest', label: 'Brust', unit: 'cm' },
  { key: 'arm', label: 'Arm', unit: 'cm' },
  { key: 'thigh', label: 'Oberschenkel', unit: 'cm' },
  { key: 'bf', label: 'Körperfett', unit: '%' },
];

/** Werte am Ende (letzter Wert bis `to`) und Veränderung gegenüber dem letzten Wert bis `from` (sonst erstem danach) */
function measureRows(pts: Point[], from: string, to: string): Map<string, MeasureRow> {
  const out = new Map<string, MeasureRow>();
  for (const m of MEASURES) {
    const withV = pts.filter(p => p[m.key] != null && p.date <= to);
    const end = [...withV].reverse().find(p => p.date > from);
    if (!end) continue;
    const start = [...withV].reverse().find(p => p.date <= from) ?? withV.find(p => p.date > from);
    const now = end[m.key] as number;
    out.set(m.label, { label: m.label, unit: m.unit, now, change: start && start.date < end.date ? now - (start[m.key] as number) : undefined });
  }
  // Fett- und Magermasse nur bei gleicher Messmethode am Anfang und Ende
  const bfPts = pts.filter(p => p.bf != null && p.weight != null && p.date <= to);
  const end = [...bfPts].reverse().find(p => p.date > from);
  const start = end && ([...bfPts].reverse().find(p => p.date <= from && p.method === end.method) ?? bfPts.find(p => p.date > from && p.method === end.method));
  if (end && start && start.date < end.date && end.method) {
    const fat = (p: Point) => p.weight! * p.bf! / 100;
    out.set('Fettmasse', { label: 'Fettmasse', unit: 'kg', now: fat(end), change: fat(end) - fat(start), approx: true });
    out.set('Magermasse', { label: 'Magermasse', unit: 'kg', now: end.weight! - fat(end), change: end.weight! - fat(end) - (start.weight! - fat(start)), approx: true });
  }
  return out;
}

const TARGET_LABEL: Record<string, string> = { gewicht: 'Gewicht (Tempo)', kcal: 'Kalorien', protein: 'Protein', schritte: 'Schritte', training: 'Krafttraining' };

/**
 * Wochenziele je Woche des Zeitraums: Woche k gehört zum Termin from + 7·(k+1) (±3 Tage, wie im Rhythmus).
 * Nicht eingetragen zählt als nicht erreicht und wird mitgezählt.
 */
export function targetLines(o: {
  weeks: WeekEval[]; phases: PhaseRecord[]; from: string; to: string; hasSteps: (p: PhaseRecord) => boolean; sessions?: number;
  /** heute: Wochen, deren Check-in-Fenster noch offen ist, zählen nur, wenn schon ein Check-in da ist */
  today?: string;
}): TargetLine[] {
  const n = Math.max(1, Math.round(days(o.from, o.to) / 7));
  const acc = new Map<string, { reached: number; total: number; missing: number }>();
  for (let k = 0; k < n; k++) {
    const due = addDays(o.from, 7 * (k + 1));
    const lo = addDays(due, -4), hi = addDays(due, 3);
    const ev = [...o.weeks].reverse().find(w => w.c.date > lo && w.c.date <= hi);
    if (!ev && o.today && hi > o.today) continue;
    const phase = ev?.phase ?? phaseAt(o.phases, due);
    if (!phase) continue;
    const keys = ['gewicht', 'kcal', 'protein', ...(o.hasSteps(phase) ? ['schritte'] : []), ...(o.sessions ? ['training'] : [])];
    for (const key of keys) {
      const a = acc.get(key) ?? { reached: 0, total: 0, missing: 0 };
      const t = ev?.targets.find(x => x.key === key);
      if (t) { a.total++; if (t.status === 'ok') a.reached++; }
      else if (key === 'gewicht' && ev && weekWeight(ev.c) != null) { /* kein Vergleich möglich (erste Woche der Phase) */ }
      else { a.total++; a.missing++; }
      acc.set(key, a);
    }
  }
  return [...acc.entries()].filter(([, a]) => a.total > 0).map(([key, a]) => ({ label: TARGET_LABEL[key], ...a, ok: a.reached / a.total >= 0.8 }));
}

function phaseLines(pts: Point[], phases: PhaseRecord[], from: string, to: string, label: (p: PhaseRecord) => string): PhaseLine[] {
  const out: PhaseLine[] = [];
  const weightAt = (d: string, after = false) => {
    const w = pts.filter(p => p.weight != null);
    return (after ? w.find(p => p.date >= d) : [...w].reverse().find(p => p.date <= d))?.weight;
  };
  for (const p of [...phases].sort((a, b) => a.startDate.localeCompare(b.startDate))) {
    const s = p.startDate > from ? p.startDate : from;
    const e = p.endDate && p.endDate < to ? p.endDate : to;
    const wk = days(s, e) / 7;
    if (wk < 1) continue;
    const w0 = weightAt(s) ?? weightAt(s, true), w1 = weightAt(e);
    const planned = w0 != null ? w0 * ((1 + p.targetRatePct / 100) ** wk - 1) : undefined;
    const actual = w0 != null && w1 != null ? w1 - w0 : undefined;
    const ok = planned != null && actual != null ? Math.abs(actual - planned) <= Math.max(0.5, Math.abs(planned) * 0.25) : undefined;
    out.push({ label: label(p), weeks: Math.round(wk), planned, actual, ok });
  }
  return out;
}

function trainingPart(workouts: WorkoutRecord[], client: ClientRecord, from: string, to: string): TrainingPart | undefined {
  const ws = workouts.filter(w => w.start.slice(0, 10) <= to);
  if (!ws.length) return undefined;
  const inP = (d: string) => d.slice(0, 10) > from && d.slice(0, 10) <= to;
  const sessions = ws.filter(w => inP(w.start)).length;
  const best = new Map<string, { exercise: string; before: string; after: string; pct: number }>();
  let compared = 0, stronger = 0;
  for (const d of trainingOverview(ws, client.training)) {
    if (!d.active) continue;
    for (const e of d.exercises) {
      // abgesetzte Übungen (über 2 Wochen nicht mehr an diesem Tag) sind in trainingOverview schon nicht mehr enthalten
      const within = e.sessions.filter(s => inP(s.start));
      if (!within.length) continue;
      // vorher: letzte Einheit bis zum Beginn; neu dazugekommene Übungen ab ihrer ersten Einheit
      const before = [...e.sessions].reverse().find(s => !inP(s.start) && s.start.slice(0, 10) <= from) ?? (within.length >= 2 ? within[0] : undefined);
      const after = within[within.length - 1];
      if (!before || before === after || before.score <= 0) continue;
      compared++;
      const pct = after.score / before.score - 1;
      if (pct <= 0.005) continue;
      stronger++;
      const top = (s: typeof after) => s.sets.reduce((a, b) => (setScore(b) > setScore(a) ? b : a));
      const prev = best.get(e.exercise);
      if (!prev || pct > prev.pct) best.set(e.exercise, { exercise: e.exercise, before: fmtSet(top(before)), after: fmtSet(top(after)), pct });
    }
  }
  return { sessions, stronger, compared, highlights: [...best.values()].sort((a, b) => b.pct - a.pct).slice(0, 6) };
}

function seriesFor(pts: Point[], from: string, to: string): Series[] {
  const inR = (p: Point) => p.date >= from && p.date <= to;
  // Startpunkt des Zeitraums: letzter Wert bis zum Beginn
  const withStart = (key: 'weight' | 'waist') => {
    const before = [...pts].reverse().find(p => p[key] != null && p.date <= from);
    return [...(before && !inR(before) ? [before] : []), ...pts.filter(p => inR(p) && p[key] != null)].map(p => ({ date: p.date, v: p[key]! }));
  };
  return [
    { label: 'Gewicht (Wochenschnitt)', unit: 'kg', points: withStart('weight') },
    { label: 'Taille', unit: 'cm', points: withStart('waist') },
  ];
}

// ---------------------------------------------------------------------------
// Quartale

export function quarters(firstCheckIn: string | undefined, today: string): { n: number; from: string; to: string; complete: boolean }[] {
  if (!firstCheckIn) return [];
  const out = [];
  for (let n = 1; ; n++) {
    const from = addDays(firstCheckIn, QUARTER_DAYS * (n - 1)), to = addDays(firstCheckIn, QUARTER_DAYS * n);
    if (from >= today) break;
    out.push({ n, from, to, complete: to <= today });
  }
  return out;
}

/** Ende des letzten abgeschlossenen Quartals, für das noch kein Bericht gesendet wurde */
export function quarterDue(firstCheckIn: string | undefined, sentFor: string | undefined, today: string): string | undefined {
  const done = quarters(firstCheckIn, today).filter(q => q.complete);
  const last = done[done.length - 1];
  return last && (!sentFor || sentFor < last.to) ? last.to : undefined;
}

export interface ReportCtx {
  client: ClientRecord;
  checkIns: CheckInRecord[];
  phases: PhaseRecord[];
  workouts: WorkoutRecord[];
  weeks: WeekEval[];
  hasSteps: (p: PhaseRecord) => boolean;
  phaseLabel: (p: PhaseRecord) => string;
}

export function quarterReport(ctx: ReportCtx, q: { n: number; from: string; to: string }, withTraining: boolean, today = new Date().toISOString().slice(0, 10)): ReportContent {
  const pts = points(ctx.client, ctx.checkIns);
  // Daten bis zum letzten Check-in des Quartals (bei laufendem Quartal bis heute)
  const to = ctx.checkIns.map(c => c.date).filter(d => d > q.from && d <= q.to).sort().pop() ?? q.to;
  const rows = measureRows(pts, q.from, to);
  return {
    kind: 'quartal', quarter: q.n, from: q.from, to, achieved: [], highlights: [],
    rows: ORDER[goalType(ctx.client.goal)].map(l => rows.get(l)).filter((r): r is MeasureRow => !!r),
    targets: targetLines({ weeks: ctx.weeks, phases: ctx.phases, from: q.from, to: q.to, hasSteps: ctx.hasSteps, sessions: ctx.client.profile.strengthSessionsPerWeek, today }),
    phases: phaseLines(pts, ctx.phases, q.from, to, ctx.phaseLabel),
    series: seriesFor(pts, q.from, to),
    training: withTraining ? trainingPart(ctx.workouts, ctx.client, q.from, to) : undefined,
  };
}

// ---------------------------------------------------------------------------
// Zwischen- und Abschlussbericht (immer ab Start, nach Ziel gewichtet)

const ORDER: Record<string, string[]> = {
  abnehmen: ['Gewicht', 'Taille', 'Fettmasse', 'Körperfett', 'Hüfte', 'Magermasse', 'Brust', 'Arm', 'Oberschenkel'],
  muskel: ['Magermasse', 'Arm', 'Brust', 'Oberschenkel', 'Gewicht', 'Taille', 'Körperfett', 'Fettmasse', 'Hüfte'],
  rekomp: ['Fettmasse', 'Magermasse', 'Taille', 'Arm', 'Körperfett', 'Brust', 'Oberschenkel', 'Hüfte', 'Gewicht'],
  zunehmen: ['Gewicht', 'Magermasse', 'Arm', 'Brust', 'Oberschenkel', 'Taille', 'Körperfett', 'Fettmasse', 'Hüfte'],
  allgemein: ['Gewicht', 'Taille', 'Körperfett', 'Fettmasse', 'Magermasse', 'Hüfte', 'Brust', 'Arm', 'Oberschenkel'],
};

/** Gewichtung der Messwerte nach Hauptziel */
export function goalType(goal?: GoalSettings): keyof typeof ORDER {
  const main = goal ? normalizeGoal(goal, goal.startWeightKg).main : undefined;
  if (main === 'formen' || main === 'halten' || main === 'aussehen') return 'rekomp';
  if (main === 'abnehmen') return 'abnehmen';
  if (main === 'aufbau') return goal?.muscleKg || !goal?.targetWeightKg ? 'muskel' : 'zunehmen';
  return 'allgemein';
}

const n1 = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function goalText(c: ClientRecord): string | undefined {
  if (!c.goal) return undefined;
  const g = normalizeGoal(c.goal, c.goal.startWeightKg ?? c.profile.weightKg);
  const tw = g.targetWeightKg, bf = g.targetBfPct;
  switch (g.main) {
    case 'abnehmen': return ['Abnehmen', tw ? `auf ${n1(tw)} kg` : '', bf ? `auf ${n1(bf)} % Körperfett` : ''].filter(Boolean).join(' ').replace('kg auf', 'kg und');
    case 'formen': return `Abnehmen und Muskeln aufbauen${bf ? ` (${n1(bf)} % Körperfett)` : ''}`;
    case 'aufbau': return g.muscleKg ? `${n1(g.muscleKg)} kg Muskeln aufbauen` : tw ? `Zunehmen auf ${n1(tw)} kg` : 'Muskeln aufbauen';
    case 'halten': return `Gewicht halten, Körper formen${bf ? ` (${n1(bf)} % Körperfett)` : ''}`;
    case 'aussehen': return 'Besser aussehen';
    default: return undefined;
  }
}

export function progressReport(ctx: ReportCtx, kind: 'zwischen' | 'abschluss', withTraining: boolean): ReportContent {
  const pts = points(ctx.client, ctx.checkIns);
  const first = pts[0]?.date ?? ctx.checkIns[0]?.date ?? new Date().toISOString().slice(0, 10);
  // Beginn ist ausschließlich: Tag vor dem ersten Messpunkt
  const start = addDays(first, -1);
  const to = ctx.checkIns.map(c => c.date).sort().pop() ?? first;
  const rowsMap = measureRows(pts, start, to);
  // nur Werte mit Vergleich
  for (const r of rowsMap.values()) if (r.change == null) rowsMap.delete(r.label);
  const type = goalType(ctx.client.goal);
  const rows = ORDER[type].map(l => rowsMap.get(l)).filter((r): r is MeasureRow => !!r);
  const training = trainingPart(ctx.workouts, ctx.client, start, to);
  const get = (l: string) => rowsMap.get(l);

  // erreicht: nur Ziele, die zu 100 % geschafft sind
  const achieved: string[] = [];
  const g = ctx.client.goal ? normalizeGoal(ctx.client.goal, ctx.client.goal.startWeightKg ?? ctx.client.profile.weightKg) : undefined;
  const w = get('Gewicht'), bf = get('Körperfett'), lean = get('Magermasse');
  const startW = g?.startWeightKg != null && w ? w.now - g.startWeightKg : w?.change;
  const tw = g?.targetWeightKg, tbf = g?.targetBfPct;
  if (g?.main === 'abnehmen' && tw && w && w.now <= tw) achieved.push(`Zielgewicht ${n1(tw)} kg erreicht${startW != null && startW < 0 ? ` (${n1(-startW)} kg abgenommen)` : ''}`);
  if (g?.main !== 'aufbau' && tbf && bf && bf.now <= tbf) achieved.push(`Körperfett ${n1(bf.now)} % (Ziel: ${n1(tbf)} %)`);
  if (g?.main === 'aufbau' && g.muscleKg && lean?.change != null && lean.change >= g.muscleKg) achieved.push(`ca. ${n1(lean.change)} kg Magermasse aufgebaut (Ziel: ${n1(g.muscleKg)} kg)`);
  if (g?.main === 'aufbau' && tw && w && w.now >= tw) achieved.push(`Zielgewicht ${n1(tw)} kg erreicht${startW != null && startW > 0 ? ` (${n1(startW)} kg zugenommen)` : ''}`);

  // Das hast du erreicht: nur Veränderungen in Richtung Ziel
  const hl: string[] = [];
  const down = (l: string, min: number) => { const r = get(l); return r?.change != null && r.change <= -min ? r : undefined; };
  const up = (l: string, min: number) => { const r = get(l); return r?.change != null && r.change >= min ? r : undefined; };
  const wantsLoss = type === 'abnehmen' || type === 'rekomp' || type === 'allgemein';
  const wantsBuild = type === 'muskel' || type === 'rekomp' || type === 'zunehmen';
  if (wantsBuild && w?.change != null && Math.abs(w.change) < 1.5 && (down('Fettmasse', 1) || down('Taille', 2) || up('Magermasse', 1))) {
    hl.push(`Dein Gewicht hat sich kaum verändert (${w.change >= 0 ? '+' : '-'}${n1(Math.abs(w.change))} kg). Das heißt nicht, dass nichts passiert ist:`);
  }
  if (wantsLoss) {
    const x = down('Gewicht', 0.5); if (x && !(wantsBuild && Math.abs(x.change!) < 1.5)) hl.push(`${n1(-x.change!)} kg leichter`);
    const f = down('Fettmasse', 0.5); if (f) hl.push(`ca. ${n1(-f.change!)} kg weniger Fett`);
    const t = down('Taille', 1); if (t) hl.push(`Taille ${n1(-t.change!)} cm schmaler`);
    const h = down('Hüfte', 1); if (h) hl.push(`Hüfte ${n1(-h.change!)} cm schmaler`);
  }
  if (wantsBuild) {
    const l = up('Magermasse', 0.5); if (l) hl.push(`ca. ${n1(l.change!)} kg mehr Magermasse`);
    for (const k of ['Arm', 'Brust', 'Oberschenkel']) { const r = up(k, 0.5); if (r) hl.push(`${k} +${n1(r.change!)} cm`); }
    if (type === 'zunehmen') { const x = up('Gewicht', 0.5); if (x) hl.push(`${n1(x.change!)} kg schwerer`); }
  }
  if (training && training.stronger > 0) hl.push(kind === 'zwischen' ? `bei ${training.stronger} ${training.stronger === 1 ? 'Übung' : 'Übungen'} stärker geworden` : `bei ${training.stronger} von ${training.compared} Übungen stärker geworden`);

  const phasesTimeline: PhaseLine[] = [...ctx.phases].sort((a, b) => a.startDate.localeCompare(b.startDate))
    .map(p => ({ label: ctx.phaseLabel(p), weeks: Math.max(1, Math.round(days(p.startDate, p.endDate ?? to) / 7)) }));

  const content: ReportContent = {
    kind, from: start, to, goalText: goalText(ctx.client), achieved, highlights: hl, rows,
    targets: targetLines({ weeks: ctx.weeks, phases: ctx.phases, from: ctx.checkIns[0]?.date ?? start, to, hasSteps: ctx.hasSteps, sessions: ctx.client.profile.strengthSessionsPerWeek }),
    phases: phasesTimeline, series: seriesFor(pts, start, to),
    training: withTraining ? training : undefined,
  };
  return kind === 'zwischen' ? positiveOnly(content, type) : content;
}

/** Richtung, die fürs Ziel positiv ist: -1 = weniger ist gut, +1 = mehr ist gut, 0 = nicht zeigen */
function goodDirection(label: string, type: keyof typeof ORDER): -1 | 0 | 1 {
  const down = ['Taille', 'Hüfte', 'Körperfett', 'Fettmasse'];
  const up = ['Magermasse', 'Arm', 'Brust'];
  if (down.includes(label)) return -1;
  if (up.includes(label)) return 1;
  if (label === 'Oberschenkel') return type === 'abnehmen' || type === 'allgemein' ? -1 : 1;
  // Rekomposition enthält immer „abnehmen“: weniger Gewicht ist gewollt
  if (label === 'Gewicht') return type === 'muskel' || type === 'zunehmen' ? 1 : -1;
  return 0;
}
/** kleinste Veränderung, die als echter Fortschritt zählt (darunter Messrauschen) */
const MIN_CHANGE: Record<string, number> = { kg: 0.3, cm: 0.5, '%': 0.3 };

/**
 * Zwischenbericht als Motivator: Alles, was nicht in Richtung Ziel geht, wird weggelassen.
 * Gezeigte Zahlen bleiben genau die echten Werte.
 */
export function positiveOnly(c: ReportContent, type: keyof typeof ORDER): ReportContent {
  const good = (label: string, unit: string, change?: number) => {
    const dir = goodDirection(label, type);
    return change != null && dir !== 0 && change * dir >= (MIN_CHANGE[unit] ?? 0.3);
  };
  const seriesKey: Record<string, string> = { 'Gewicht (Wochenschnitt)': 'Gewicht', Taille: 'Taille' };
  const tr = c.training;
  return {
    ...c,
    positiveOnly: true,
    rows: c.rows.filter(r => good(r.label, r.unit, r.change)),
    targets: c.targets.filter(t => t.ok).map(t => ({ ...t, missing: 0 })),
    series: c.series.filter(s => {
      const p = s.points;
      return p.length >= 2 && good(seriesKey[s.label] ?? s.label, s.unit, p[p.length - 1].v - p[0].v);
    }),
    training: tr && tr.stronger > 0 ? tr : undefined,
  };
}

// ---------------------------------------------------------------------------
// Vorschau für die Berichtskarte

export interface ReportPreview { parts: { label: string; value: string }[]; omitted: string[]; thin: boolean }

const SERIES_SHORT: Record<string, string> = { 'Gewicht (Wochenschnitt)': 'Gewicht', Taille: 'Taille' };

/** Was im Bericht steht; beim Zwischenbericht zusätzlich, was weggelassen wird (Vergleich mit dem vollständigen Inhalt) */
export function reportPreview(c: ReportContent, complete?: ReportContent): ReportPreview {
  const parts: ReportPreview['parts'] = [];
  if (c.achieved.length) parts.push({ label: 'Ziel erreicht', value: c.achieved.join(', ') });
  const hl = c.highlights.filter(h => !h.endsWith(':'));
  if (hl.length) parts.push({ label: 'Das hast du erreicht', value: `${hl.length} ${hl.length === 1 ? 'Punkt' : 'Punkte'}` });
  if (c.rows.length) parts.push({ label: 'Körper', value: c.rows.map(r => r.label).join(', ') });
  if (c.targets.length) parts.push({ label: 'Wochenziele', value: c.targets.map(t => c.positiveOnly ? t.label : `${t.label} ${t.reached}/${t.total}`).join(', ') });
  if (c.phases.length) parts.push({ label: 'Phasen', value: c.phases.map(p => p.label).join(', ') });
  const series = c.series.filter(s => s.points.length >= 2);
  if (series.length) parts.push({ label: 'Kurven', value: series.map(s => SERIES_SHORT[s.label] ?? s.label).join(', ') });
  if (c.training && c.training.compared > 0) parts.push({ label: 'Training', value: c.positiveOnly ? `${c.training.stronger} Übungen stärker` : `stärker bei ${c.training.stronger} von ${c.training.compared} Übungen` });

  const omitted: string[] = [];
  if (complete) {
    const has = (xs: { label: string }[], l: string) => xs.some(x => x.label === l);
    for (const r of complete.rows) if (!has(c.rows, r.label)) omitted.push(r.label);
    for (const t of complete.targets) if (!has(c.targets, t.label)) omitted.push(`Wochenziel ${t.label}`);
    for (const s of complete.series.filter(x => x.points.length >= 2)) if (!has(c.series, s.label)) omitted.push(`Kurve ${SERIES_SHORT[s.label] ?? s.label}`);
    if (complete.training && complete.training.compared > 0 && !c.training) omitted.push('Training');
  }
  const thin = c.achieved.length + hl.length + c.rows.length + c.targets.length < 3;
  return { parts, omitted, thin };
}
