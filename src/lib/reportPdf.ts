/**
 * Quartalsbericht als PDF für den Klienten: Kommentar, Körper (Gewicht, Umfänge, KFA) für den Zeitraum
 * und seit Start, Kurven, optional Kraftzuwachs. Nur Anzeige, erzeugt lokal mit pdf-lib.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { pdfSafe, wrap } from './pdfForm';
import type { CheckInRecord, TrainingSettings, WorkoutRecord } from '../data/types';
import { weekWeight } from './engine';
import { fmtSet, setScore, trainingOverview } from './training';

/** Abstand zwischen Quartalsberichten */
export const REPORT_WEEKS = 12;

export interface MeasureRow {
  label: string;
  unit: string;
  now: number;
  /** Änderung im Zeitraum (fehlt, wenn kein Vergleichswert) */
  period?: number;
  /** Änderung seit dem ersten Wert */
  start?: number;
}
export interface Series { label: string; unit: string; points: { date: string; v: number }[] }

export interface ReportInput {
  coachName?: string;
  clientName: string;
  /** Beginn (ausschließlich) und Ende des Zeitraums */
  from: string;
  to: string;
  /** erster Check-in (Start des Coachings) */
  startDate?: string;
  rows: MeasureRow[];
  series: Series[];
  phaseLabel?: string;
  training?: { sessions: number; highlights: { exercise: string; day: string; before: string; after: string }[] };
  note?: string;
}

const A4 = { w: 595.28, h: 841.89 };
const M = 42;
const BRAND = rgb(0.06, 0.46, 0.43);
const BRAND_SOFT = rgb(0.86, 0.94, 0.93);
const GREY = rgb(0.4, 0.45, 0.5);
const INK = rgb(0.12, 0.15, 0.2);
const LINE = rgb(0.85, 0.88, 0.9);
const de = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const nextDay = (iso: string) => new Date(Date.parse(iso) + 864e5).toISOString().slice(0, 10);
const num1 = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v: number) => `${v > 0.05 ? '+' : v < -0.05 ? '-' : '±'}${num1(Math.abs(v))}`;

export async function generateReportPdf(x: ReportInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Quartalsbericht ${x.clientName}`);
  pdf.setKeywords(['coaching-bericht-v1']);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = A4.w - 2 * M;
  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const text = (s: string, xx: number, yy: number, size = 9, f: PDFFont = font, color = GREY) => page.drawText(pdfSafe(s), { x: xx, y: yy, size, font: f, color });
  const right = (s: string, xr: number, yy: number, size = 9, f: PDFFont = font, color = INK) => text(s, xr - f.widthOfTextAtSize(pdfSafe(s), size), yy, size, f, color);
  const need = (h: number) => { if (y - h < M + 20) { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; } };
  const heading = (s: string) => {
    need(40); y -= 8;
    text(s, M, y - 12, 12, bold, BRAND);
    page.drawLine({ start: { x: M, y: y - 17 }, end: { x: A4.w - M, y: y - 17 }, thickness: 0.6, color: LINE });
    y -= 28;
  };

  text(x.coachName?.trim() || 'Coaching', M, y - 12, 10, bold, BRAND);
  text(`Dein Quartalsbericht, ${x.clientName.trim()}`, M, y - 38, 20, bold, INK);
  text(`${de(nextDay(x.from))} bis ${de(x.to)}${x.phaseLabel ? ` · Phase: ${x.phaseLabel}` : ''}`, M, y - 54, 10);
  y -= 70;

  if (x.note?.trim()) {
    heading('Von mir für dich');
    for (const l of wrap(pdfSafe(x.note.trim()), font, 10.5, W)) { need(15); text(l, M, y - 10, 10.5, font, INK); y -= 15; }
    y -= 4;
  }

  // Körper: Tabelle Jetzt / dieses Quartal / seit Start
  if (x.rows.length) {
    heading('Dein Körper');
    const c1 = M + W * 0.5, c2 = M + W * 0.75, c3 = M + W;
    right('Jetzt', c1, y - 9, 8.5, font, GREY);
    right('In diesem Zeitraum', c2, y - 9, 8.5, font, GREY);
    right(x.startDate ? `Seit Start (${de(x.startDate).slice(0, 6)})` : 'Seit Start', c3, y - 9, 8.5, font, GREY);
    y -= 16;
    x.rows.forEach((r, i) => {
      need(24);
      if (i % 2 === 0) page.drawRectangle({ x: M, y: y - 22, width: W, height: 22, color: rgb(0.965, 0.98, 0.98) });
      text(r.label, M + 6, y - 15, 10.5, bold, INK);
      right(`${num1(r.now)} ${r.unit}`, c1, y - 15, 10.5, font, INK);
      right(r.period != null ? `${signed(r.period)} ${r.unit}` : '–', c2, y - 15, 10.5, bold, r.period != null ? BRAND : GREY);
      right(r.start != null ? `${signed(r.start)} ${r.unit}` : '–', c3, y - 15, 10.5, bold, r.start != null ? BRAND : GREY);
      y -= 22;
    });
    y -= 6;
    text('Gewicht als Wochenschnitt. Umfänge schwanken um etwa 0,5 bis 1 cm je Messung, entscheidend ist der Trend.', M, y - 8, 8);
    y -= 18;
  }

  // Kurven
  const shown = x.series.filter(s => s.points.length >= 2);
  for (const s of shown) {
    const pts = s.points;
    heading(`${s.label} (${s.unit})`);
    need(150);
    const ch = 120, cx0 = M + 34, cw = W - 40;
    const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date);
    let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
    const pad = Math.max(0.5, (hi - lo) * 0.15); lo -= pad; hi += pad;
    const px = (d: string) => cx0 + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * cw;
    const py = (v: number) => y - ch + ((v - lo) / (hi - lo)) * ch;
    const fx = Math.max(cx0, px(x.from)), tx = Math.min(cx0 + cw, px(x.to));
    if (tx > fx) page.drawRectangle({ x: fx, y: y - ch, width: tx - fx, height: ch, color: BRAND_SOFT });
    for (let i = 0; i <= 4; i++) {
      const v = lo + ((hi - lo) * i) / 4, yy = py(v);
      page.drawLine({ start: { x: cx0, y: yy }, end: { x: cx0 + cw, y: yy }, thickness: 0.4, color: LINE });
      text(v.toLocaleString('de-DE', { maximumFractionDigits: 1 }), M, yy - 3, 7.5);
    }
    for (let i = 1; i < pts.length; i++) page.drawLine({ start: { x: px(pts[i - 1].date), y: py(pts[i - 1].v) }, end: { x: px(pts[i].date), y: py(pts[i].v) }, thickness: 1.8, color: BRAND });
    for (const p of pts) page.drawCircle({ x: px(p.date), y: py(p.v), size: 2, color: BRAND });
    text(de(pts[0].date), cx0, y - ch - 12, 7.5);
    right(de(pts[pts.length - 1].date), cx0 + cw, y - ch - 12, 7.5, font, GREY);
    y -= ch + 22;
  }
  if (shown.length) { need(14); text('Hell hinterlegt: dieser Zeitraum.', M, y, 8); y -= 10; }

  // Training (kurz)
  if (x.training && x.training.highlights.length) {
    heading('Stärker geworden');
    need(18);
    text(`${x.training.sessions} Trainingseinheiten in diesem Zeitraum. Dein stärkster Satz (kg x Wiederholungen), vorher und jetzt:`, M, y - 9, 9);
    y -= 20;
    for (const h of x.training.highlights) {
      need(19);
      text(h.exercise, M + 4, y - 9, 10, bold, INK);
      right(`${h.before}  ->  ${h.after}`, A4.w - M, y - 9, 10, font, INK);
      page.drawLine({ start: { x: M, y: y - 14 }, end: { x: A4.w - M, y: y - 14 }, thickness: 0.4, color: LINE });
      y -= 19;
    }
  }

  const pages = pdf.getPages();
  pages.forEach((pg, i) => pg.drawText(`Seite ${i + 1} von ${pages.length}`, { x: A4.w - M - 60, y: 22, size: 8, font, color: GREY }));
  return pdf.save();
}

// ---------------------------------------------------------------------------
// Daten für den Bericht zusammenstellen

const MEASURES: { label: string; unit: string; get: (c: CheckInRecord) => number | undefined }[] = [
  { label: 'Gewicht', unit: 'kg', get: weekWeight },
  { label: 'Taille', unit: 'cm', get: c => c.waistCm },
  { label: 'Hüfte', unit: 'cm', get: c => c.hipCm },
  { label: 'Brust', unit: 'cm', get: c => c.chestCm },
  { label: 'Arm', unit: 'cm', get: c => c.armCm },
  { label: 'Oberschenkel', unit: 'cm', get: c => c.thighCm },
  { label: 'Körperfett', unit: '%', get: c => c.bodyFatPct },
];

export function reportData(o: {
  checkIns: CheckInRecord[]; workouts: WorkoutRecord[]; training?: TrainingSettings; from: string; to: string; withTraining?: boolean;
}): Pick<ReportInput, 'rows' | 'series' | 'training' | 'from' | 'to' | 'startDate'> {
  const cis = [...o.checkIns].filter(c => c.date <= o.to).sort((a, b) => a.date.localeCompare(b.date));
  const inPeriod = (d: string) => d > o.from && d <= o.to;
  const rows: MeasureRow[] = [];
  for (const m of MEASURES) {
    const withV = cis.filter(c => m.get(c) != null);
    const end = [...withV].reverse().find(c => inPeriod(c.date));
    if (!end) continue;
    const now = m.get(end)!;
    // Vergleich im Zeitraum: letzter Wert bis zum Beginn, sonst erster Wert im Zeitraum
    const pStart = [...withV].reverse().find(c => c.date <= o.from) ?? withV.find(c => inPeriod(c.date));
    const first = withV[0];
    rows.push({
      label: m.label, unit: m.unit, now,
      period: pStart && pStart.date < end.date ? now - m.get(pStart)! : undefined,
      start: first.date < end.date ? now - m.get(first)! : undefined,
    });
  }
  const series: Series[] = [
    { label: 'Gewicht (Wochenschnitt)', unit: 'kg', points: cis.map(c => ({ date: c.date, v: weekWeight(c) ?? 0 })).filter(p => p.v > 0) },
    { label: 'Taille', unit: 'cm', points: cis.filter(c => c.waistCm != null).map(c => ({ date: c.date, v: c.waistCm! })) },
  ];

  let training: ReportInput['training'];
  if (o.withTraining) {
    const ws = o.workouts.filter(x => x.start.slice(0, 10) <= o.to);
    const sessions = ws.filter(x => inPeriod(x.start.slice(0, 10))).length;
    const best = new Map<string, { exercise: string; day: string; before: string; after: string; pct: number }>();
    for (const d of trainingOverview(ws, o.training)) {
      if (!d.active) continue;
      for (const e of d.exercises) {
        const inP = e.sessions.filter(s => inPeriod(s.start.slice(0, 10)));
        if (!inP.length) continue;
        const before = [...e.sessions].reverse().find(s => s.start.slice(0, 10) <= o.from) ?? (inP.length >= 2 ? inP[0] : undefined);
        const after = inP[inP.length - 1];
        if (!before || before === after || before.score <= 0) continue;
        const pct = after.score / before.score - 1;
        if (pct <= 0.005) continue;
        const top = (s: typeof after) => s.sets.reduce((a, b) => (setScore(b) > setScore(a) ? b : a));
        // gleiche Übung an mehreren Tagen: nur der größte Fortschritt
        const prev = best.get(e.exercise);
        if (!prev || pct > prev.pct) best.set(e.exercise, { exercise: e.exercise, day: d.day, before: fmtSet(top(before)), after: fmtSet(top(after)), pct });
      }
    }
    training = { sessions, highlights: [...best.values()].sort((a, b) => b.pct - a.pct).slice(0, 6) };
  }
  return { from: o.from, to: o.to, startDate: cis[0]?.date, rows, series, training };
}
