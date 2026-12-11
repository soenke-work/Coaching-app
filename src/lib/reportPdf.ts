/**
 * Berichte als PDF für den Klienten (Quartals-, Zwischen-, Abschlussbericht).
 * Nur Anzeige, erzeugt lokal mit pdf-lib. Inhalte kommen aus reports.ts.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { pdfSafe, wrap } from './pdfForm';
import type { ReportContent } from './reports';

export interface ReportMeta { coachName?: string; clientName: string; note?: string }

const A4 = { w: 595.28, h: 841.89 };
const M = 42;
const BRAND = rgb(0.06, 0.46, 0.43);
const BRAND_SOFT = rgb(0.9, 0.96, 0.95);
const GREY = rgb(0.4, 0.45, 0.5);
const INK = rgb(0.12, 0.15, 0.2);
const LINE = rgb(0.85, 0.88, 0.9);
const de = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const nextDay = (iso: string) => new Date(Date.parse(iso) + 864e5).toISOString().slice(0, 10);
const num1 = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const signed = (v: number) => `${v >= 0.05 ? '+' : v <= -0.05 ? '-' : '±'}${num1(Math.abs(v))}`;

export const REPORT_TITLE: Record<ReportContent['kind'], string> = { quartal: 'Quartalsbericht', zwischen: 'Zwischenbericht', abschluss: 'Abschlussbericht' };

export async function generateReportPdf(x: ReportContent, meta: ReportMeta): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const title = REPORT_TITLE[x.kind];
  pdf.setTitle(`${title} ${meta.clientName}`);
  pdf.setKeywords(['coaching-bericht-v2']);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = A4.w - 2 * M;
  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const text = (s: string, xx: number, yy: number, size = 9, f: PDFFont = font, color = GREY) => page.drawText(pdfSafe(s), { x: xx, y: yy, size, font: f, color });
  const right = (s: string, xr: number, yy: number, size = 9, f: PDFFont = font, color = INK) => text(s, xr - f.widthOfTextAtSize(pdfSafe(s), size), yy, size, f, color);
  const need = (h: number) => { if (y - h < M + 20) { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; } };
  const heading = (s: string, keep = 60) => {
    need(keep); y -= 8;
    text(s, M, y - 12, 12, bold, BRAND);
    page.drawLine({ start: { x: M, y: y - 17 }, end: { x: A4.w - M, y: y - 17 }, thickness: 0.6, color: LINE });
    y -= 28;
  };
  const para = (s: string, size = 9.5, color = INK, indent = 0) => {
    for (const l of wrap(pdfSafe(s), font, size, W - indent)) { need(size + 5); text(l, M + indent, y - size, size, font, color); y -= size + 4; }
  };
  /** Häkchen als Linien (WinAnsi kennt kein ✓) */
  const check = (cx: number, cy: number, s = 7) => {
    page.drawLine({ start: { x: cx, y: cy + s * 0.45 }, end: { x: cx + s * 0.38, y: cy }, thickness: 1.6, color: BRAND });
    page.drawLine({ start: { x: cx + s * 0.38, y: cy }, end: { x: cx + s, y: cy + s }, thickness: 1.6, color: BRAND });
  };
  const bullet = (s: string) => {
    const lines = wrap(pdfSafe(s), font, 10.5, W - 18);
    need(lines.length * 15 + 2);
    page.drawCircle({ x: M + 5, y: y - 6.5, size: 2, color: BRAND });
    lines.forEach((l, i) => text(l, M + 16, y - 10 - i * 15, 10.5, font, INK));
    y -= lines.length * 15 + 3;
  };

  // Kopf
  const quarter = x.kind === 'quartal' && x.quarter ? ` ${x.quarter}` : '';
  text(meta.coachName?.trim() || 'Coaching', M, y - 12, 10, bold, BRAND);
  text(`Dein ${title}${quarter}, ${meta.clientName.trim()}`, M, y - 38, 20, bold, INK);
  text(`${de(x.kind === 'quartal' ? x.from : nextDay(x.from))} bis ${de(x.to)}`, M, y - 54, 10);
  y -= 70;
  if (x.goalText) { text(`Dein Ziel zum Start: ${x.goalText}`, M, y - 4, 10, bold, INK); y -= 18; }

  // Ziel erreicht (nur bei 100 % oder mehr)
  if (x.achieved.length) {
    const h = 26 + x.achieved.length * 16;
    need(h + 10);
    page.drawRectangle({ x: M, y: y - h, width: W, height: h, color: BRAND_SOFT, borderColor: BRAND, borderWidth: 0.8 });
    check(M + 10, y - 19, 9);
    text('Ziel erreicht', M + 26, y - 18, 12, bold, BRAND);
    x.achieved.forEach((a, i) => text(a, M + 26, y - 36 - i * 16, 10.5, font, INK));
    y -= h + 12;
  }

  // Das hast du erreicht
  if (x.highlights.length) {
    heading('Das hast du erreicht');
    const intro = x.highlights[0].endsWith(':') ? x.highlights[0] : '';
    if (intro) { para(intro, 10.5); y -= 3; }
    for (const h of intro ? x.highlights.slice(1) : x.highlights) bullet(h);
    y -= 4;
  }

  // Körper
  if (x.rows.length) {
    heading('Dein Körper');
    const c1 = M + W * 0.62, c2 = M + W - 6;
    right('Jetzt', c1, y - 9, 8.5, font, GREY);
    right(x.kind === 'quartal' ? 'In diesem Quartal' : 'Seit Start', c2, y - 9, 8.5, font, GREY);
    y -= 16;
    x.rows.forEach((r, i) => {
      need(24);
      if (i % 2 === 0) page.drawRectangle({ x: M, y: y - 22, width: W, height: 22, color: rgb(0.965, 0.98, 0.98) });
      text(r.label, M + 6, y - 15, 10.5, bold, INK);
      const ca = r.approx ? 'ca. ' : '';
      right(`${ca}${num1(r.now)} ${r.unit}`, c1, y - 15, 10.5, font, INK);
      right(r.change != null ? `${ca}${signed(r.change)} ${r.unit}` : '–', c2, y - 15, 10.5, bold, r.change != null ? BRAND : GREY);
      y -= 22;
    });
    y -= 6;
    para('Gewicht als Wochenschnitt. Umfänge schwanken um etwa 0,5 bis 1 cm je Messung, entscheidend ist der Trend.', 8, GREY);
    if (x.rows.some(r => r.approx)) para('Fett- und Magermasse sind aus Gewicht und Körperfett geschätzt, jeweils mit derselben Messmethode am Anfang und Ende. Die Körperfettmessung kann um 3 bis 5 Prozentpunkte danebenliegen, deshalb "ca.".', 8, GREY);
    y -= 6;
  }

  // Wochenziele
  if (x.targets.length) {
    heading('Deine Wochenziele', 80 + x.targets.length * 20);
    para(x.positiveOnly ? 'Diese Wochenziele hast du in mindestens 80 % der Wochen geschafft:' : 'In wie vielen Wochen du das jeweilige Ziel geschafft hast. Ab 80 % der Wochen gibt es einen Haken. Nicht eingetragene Wochen zählen als nicht geschafft.', 8.5, GREY);
    y -= 4;
    for (const t of x.targets) {
      need(20);
      if (t.ok) check(M + 2, y - 12);
      text(t.label, M + 18, y - 11, 10.5, bold, INK);
      const miss = t.missing ? `  (${t.missing} nicht eingetragen)` : '';
      text(`${t.reached} von ${t.total} Wochen${miss}`, M + W * 0.42, y - 11, 10.5, font, INK);
      page.drawLine({ start: { x: M, y: y - 16 }, end: { x: A4.w - M, y: y - 16 }, thickness: 0.4, color: LINE });
      y -= 20;
    }
    y -= 4;
  }

  // Phasen
  if (x.phases.length) {
    heading(x.kind === 'quartal' ? 'Deine Phasen in diesem Quartal' : 'Dein Weg');
    for (const p of x.phases) {
      const plan = p.planned != null && p.actual != null ? `: geplant ${signed(p.planned)} kg, erreicht ${signed(p.actual)} kg` : '';
      bullet(`${p.label} (${p.weeks} ${p.weeks === 1 ? 'Woche' : 'Wochen'})${plan}`);
    }
    y -= 4;
  }

  // Kurven
  for (const s of x.series.filter(s => s.points.length >= 2)) {
    const pts = s.points;
    heading(`${s.label} (${s.unit})`, 170);
    const ch = 120, cx0 = M + 34, cw = W - 40;
    const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date);
    let lo = Math.min(...pts.map(p => p.v)), hi = Math.max(...pts.map(p => p.v));
    const pad = Math.max(0.5, (hi - lo) * 0.15); lo -= pad; hi += pad;
    const px = (d: string) => cx0 + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * cw;
    const py = (v: number) => y - ch + ((v - lo) / (hi - lo)) * ch;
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

  // Training
  if (x.training && x.training.compared > 0) {
    heading('Dein Training', 70 + x.training.highlights.length * 19);
    para(x.positiveOnly
      ? `${x.training.sessions} Trainingseinheiten. Bei ${x.training.stronger} ${x.training.stronger === 1 ? 'Übung' : 'Übungen'} bist du stärker geworden.`
      : `${x.training.sessions} Trainingseinheiten. Stärker geworden bei ${x.training.stronger} von ${x.training.compared} Übungen.`, 10.5);
    if (x.training.highlights.length) {
      y -= 2;
      para('Dein stärkster Satz (kg x Wiederholungen), vorher und jetzt:', 8.5, GREY);
      y -= 2;
      for (const h of x.training.highlights) {
        need(19);
        text(h.exercise, M + 4, y - 9, 10, bold, INK);
        right(`${h.before}  ->  ${h.after}`, A4.w - M, y - 9, 10, font, INK);
        page.drawLine({ start: { x: M, y: y - 14 }, end: { x: A4.w - M, y: y - 14 }, thickness: 0.4, color: LINE });
        y -= 19;
      }
    }
    y -= 4;
  }

  // Kommentar des Coaches (unten)
  if (meta.note?.trim()) {
    heading('Von mir für dich');
    for (const block of meta.note.trim().split(/\n+/)) { para(block, 10.5); y -= 4; }
    if (meta.coachName?.trim()) { need(16); text(meta.coachName.trim(), M, y - 10, 10.5, bold, BRAND); y -= 16; }
  }

  const pages = pdf.getPages();
  pages.forEach((pg, i) => pg.drawText(`Seite ${i + 1} von ${pages.length}`, { x: A4.w - M - 60, y: 22, size: 8, font, color: GREY }));
  return pdf.save();
}
