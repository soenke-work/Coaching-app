/**
 * Monatsbericht als PDF für den Klienten: Kennzahlen, Gewichtsverlauf, Trainingsfortschritt, Kommentar.
 * Nur Anzeige (keine Formularfelder), erzeugt lokal mit pdf-lib.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { pdfSafe, wrap } from './pdfForm';
import type { CheckInRecord, TrainingSettings, WorkoutRecord } from '../data/types';
import { weekWeight } from './engine';
import { fmtSet, setScore, trainingOverview } from './training';

export interface ReportInput {
  coachName?: string;
  clientName: string;
  from: string;
  to: string;
  /** 7-Tage-Schnitte für die Kurve (gesamter Verlauf) */
  weights: { date: string; kg: number }[];
  tiles: { label: string; value: string; sub?: string }[];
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

export async function generateReportPdf(x: ReportInput): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Monatsbericht ${x.clientName}`);
  pdf.setKeywords(['coaching-bericht-v1']);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = A4.w - 2 * M;
  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const text = (s: string, xx: number, yy: number, size = 9, f: PDFFont = font, color = GREY) => page.drawText(pdfSafe(s), { x: xx, y: yy, size, font: f, color });
  const need = (h: number) => { if (y - h < M + 20) { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; } };
  const heading = (s: string) => {
    need(40); y -= 8;
    text(s, M, y - 12, 12, bold, BRAND);
    page.drawLine({ start: { x: M, y: y - 17 }, end: { x: A4.w - M, y: y - 17 }, thickness: 0.6, color: LINE });
    y -= 28;
  };

  text(x.coachName?.trim() || 'Coaching', M, y - 12, 10, bold, BRAND);
  text(`Dein Monatsbericht, ${x.clientName.trim()}`, M, y - 38, 20, bold, INK);
  text(`${de(new Date(Date.parse(x.from) + 864e5).toISOString().slice(0, 10))} bis ${de(x.to)}${x.phaseLabel ? ` · Phase: ${x.phaseLabel}` : ''}`, M, y - 54, 10);
  y -= 74;

  // Kennzahlen
  if (x.tiles.length) {
    const n = Math.min(4, x.tiles.length), gap = 8, tw = (W - (n - 1) * gap) / n;
    for (let row = 0; row < Math.ceil(x.tiles.length / n); row++) {
      need(64);
      x.tiles.slice(row * n, row * n + n).forEach((t, i) => {
        const tx = M + i * (tw + gap);
        page.drawRectangle({ x: tx, y: y - 56, width: tw, height: 56, color: BRAND_SOFT });
        text(t.label, tx + 8, y - 14, 8.5);
        text(t.value, tx + 8, y - 34, 15, bold, INK);
        if (t.sub) text(t.sub, tx + 8, y - 48, 8);
      });
      y -= 66;
    }
  }

  // Gewichtsverlauf
  const pts = x.weights.filter(p => p.kg > 0);
  if (pts.length >= 2) {
    heading('Gewicht (Wochenschnitt)');
    need(170);
    const ch = 140, cx0 = M + 34, cw = W - 40;
    const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date) || t0 + 1;
    let lo = Math.min(...pts.map(p => p.kg)), hi = Math.max(...pts.map(p => p.kg));
    const pad = Math.max(0.5, (hi - lo) * 0.15); lo -= pad; hi += pad;
    const px = (d: string) => cx0 + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * cw;
    const py = (kg: number) => y - ch + ((kg - lo) / (hi - lo)) * ch;
    // Zeitraum des Berichts hervorheben
    const fx = Math.max(cx0, px(x.from)), txx = Math.min(cx0 + cw, px(x.to));
    if (txx > fx) page.drawRectangle({ x: fx, y: y - ch, width: txx - fx, height: ch, color: BRAND_SOFT });
    for (let i = 0; i <= 4; i++) {
      const v = lo + ((hi - lo) * i) / 4, yy = py(v);
      page.drawLine({ start: { x: cx0, y: yy }, end: { x: cx0 + cw, y: yy }, thickness: 0.4, color: LINE });
      text(v.toLocaleString('de-DE', { maximumFractionDigits: 1 }), M, yy - 3, 7.5);
    }
    for (let i = 1; i < pts.length; i++) page.drawLine({ start: { x: px(pts[i - 1].date), y: py(pts[i - 1].kg) }, end: { x: px(pts[i].date), y: py(pts[i].kg) }, thickness: 1.8, color: BRAND });
    for (const p of pts) page.drawCircle({ x: px(p.date), y: py(p.kg), size: 1.8, color: BRAND });
    text(de(pts[0].date), cx0, y - ch - 12, 7.5);
    const lastLabel = de(pts[pts.length - 1].date);
    text(lastLabel, cx0 + cw - font.widthOfTextAtSize(lastLabel, 7.5), y - ch - 12, 7.5);
    y -= ch + 24;
    text('Hell hinterlegt: dieser Bericht. Tageswerte schwanken, entscheidend ist der Trend.', M, y, 8);
    y -= 14;
  }

  // Training
  if (x.training && (x.training.sessions || x.training.highlights.length)) {
    heading('Training');
    need(20);
    text(`${x.training.sessions} Trainingseinheiten in diesem Zeitraum.`, M, y - 9, 9.5, font, INK);
    y -= 20;
    if (x.training.highlights.length) {
      text('Deine stärksten Fortschritte (bester Satz, kg x Wiederholungen):', M, y - 9, 9);
      y -= 18;
      for (const h of x.training.highlights) {
        need(18);
        text(h.exercise, M + 4, y - 9, 9.5, bold, INK);
        text(h.day, M + 4 + bold.widthOfTextAtSize(pdfSafe(h.exercise), 9.5) + 6, y - 9, 8);
        const s = `${h.before}  ->  ${h.after}`;
        text(s, A4.w - M - font.widthOfTextAtSize(pdfSafe(s), 9.5), y - 9, 9.5, font, INK);
        page.drawLine({ start: { x: M, y: y - 14 }, end: { x: A4.w - M, y: y - 14 }, thickness: 0.4, color: LINE });
        y -= 18;
      }
    }
  }

  if (x.note?.trim()) {
    heading('Von mir für dich');
    for (const l of wrap(pdfSafe(x.note.trim()), font, 10, W)) { need(14); text(l, M, y - 10, 10, font, INK); y -= 14; }
  }

  const pages = pdf.getPages();
  pages.forEach((pg, i) => pg.drawText(`Seite ${i + 1} von ${pages.length}`, { x: A4.w - M - 60, y: 22, size: 8, font, color: GREY }));
  return pdf.save();
}

// ---------------------------------------------------------------------------
// Daten für den Bericht zusammenstellen


const num1 = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v: number, unit: string) => `${v > 0 ? '+' : v < 0 ? '-' : '±'}${num1(Math.abs(v))} ${unit}`;
const short = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;

export function reportData(o: {
  checkIns: CheckInRecord[]; workouts: WorkoutRecord[]; training?: TrainingSettings; from: string; to: string; weekTargets?: { met: number; total: number };
}): Pick<ReportInput, 'weights' | 'tiles' | 'training' | 'from' | 'to'> {
  const cis = [...o.checkIns].filter(c => c.date <= o.to).sort((a, b) => a.date.localeCompare(b.date));
  const inPeriod = (d: string) => d > o.from && d <= o.to;
  const weights = cis.map(c => ({ date: c.date, kg: weekWeight(c) ?? 0 })).filter(p => p.kg > 0);
  const tiles: ReportInput['tiles'] = [];
  // Vergleich: letzter Wert bis Beginn, sonst erster Wert im Zeitraum
  const pair = (get: (c: CheckInRecord) => number | undefined) => {
    const withV = cis.filter(c => get(c) != null);
    const end = [...withV].reverse().find(c => inPeriod(c.date));
    const start = [...withV].reverse().find(c => c.date <= o.from) ?? withV.find(c => inPeriod(c.date));
    return end && start && start.date < end.date ? { a: get(start)!, b: get(end)!, from: start.date } : end ? { b: get(end)! } : undefined;
  };
  const w = pair(weekWeight);
  if (w) tiles.push({ label: 'Gewicht (Wochenschnitt)', value: `${num1(w.b)} kg`, sub: w.a != null ? `${signed(w.b - w.a, 'kg')} seit ${short(w.from!)}` : undefined });
  const waist = pair(c => c.waistCm);
  if (waist?.a != null) tiles.push({ label: 'Taille', value: `${num1(waist.b)} cm`, sub: `${signed(waist.b - waist.a, 'cm')} seit ${short(waist.from!)}` });
  const bf = pair(c => c.bodyFatPct);
  if (bf?.a != null) tiles.push({ label: 'Körperfett', value: `${num1(bf.b)} %`, sub: `${signed(bf.b - bf.a, '%-Punkte')}` });
  if (o.weekTargets && o.weekTargets.total > 0) tiles.push({ label: 'Wochenziele erreicht', value: `${Math.round((o.weekTargets.met / o.weekTargets.total) * 100)} %`, sub: `${o.weekTargets.met} von ${o.weekTargets.total}` });

  // Training
  const ws = o.workouts.filter(x => x.start.slice(0, 10) <= o.to);
  const sessions = ws.filter(x => inPeriod(x.start.slice(0, 10))).length;
  const highlights: { exercise: string; day: string; before: string; after: string; pct: number }[] = [];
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
      const best = (s: typeof after) => s.sets.reduce((a, b) => (setScore(b) > setScore(a) ? b : a));
      highlights.push({ exercise: e.exercise, day: d.day, before: fmtSet(best(before)), after: fmtSet(best(after)), pct });
    }
  }
  highlights.sort((a, b) => b.pct - a.pct);
  return { from: o.from, to: o.to, weights, tiles, training: ws.length ? { sessions, highlights: highlights.slice(0, 8) } : undefined };
}
