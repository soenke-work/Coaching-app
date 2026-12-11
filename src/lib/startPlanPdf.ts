/**
 * Start-Fahrplan als PDF (lokal mit pdf-lib). Inhalt aus startPlan.ts.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { pdfSafe, wrap } from './pdfForm';
import type { StartPlanContent } from './startPlan';

const A4 = { w: 595.28, h: 841.89 };
const M = 42;
const BRAND = rgb(0.06, 0.46, 0.43);
const BRAND_SOFT = rgb(0.9, 0.96, 0.95);
const GREY = rgb(0.4, 0.45, 0.5);
const INK = rgb(0.12, 0.15, 0.2);
const LINE = rgb(0.85, 0.88, 0.9);
const ROLE = {
  aufbau: rgb(0.2, 0.83, 0.6), mini_cut: rgb(0.98, 0.57, 0.24), cut: rgb(0.97, 0.44, 0.44), rekomp: rgb(0.37, 0.92, 0.83), diet_break: rgb(0.58, 0.64, 0.72),
} as const;
const de = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];

export async function generateStartPlanPdf(x: StartPlanContent, meta: { coachName?: string; today: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Start-Fahrplan ${x.clientName}`);
  pdf.setKeywords(['coaching-fahrplan-v1']);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = A4.w - 2 * M;
  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const text = (s: string, xx: number, yy: number, size = 9, f: PDFFont = font, color = GREY) => page.drawText(pdfSafe(s), { x: xx, y: yy, size, font: f, color });
  const need = (h: number) => { if (y - h < M + 24) { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; } };
  const lines = (s: string, size: number, width: number, f: PDFFont = font) => wrap(pdfSafe(s), f, size, width);
  const heading = (s: string, keep = 80) => {
    need(keep); y -= 10;
    text(s, M, y - 13, 13, bold, BRAND);
    page.drawLine({ start: { x: M, y: y - 19 }, end: { x: A4.w - M, y: y - 19 }, thickness: 0.6, color: LINE });
    y -= 32;
  };
  const para = (s: string, size = 10, color = INK, indent = 0, f: PDFFont = font) => {
    for (const l of lines(s, size, W - indent, f)) { need(size + 5); text(l, M + indent, y - size, size, f, color); y -= size + 4.5; }
  };

  // Kopf
  text(meta.coachName?.trim() || 'Coaching', M, y - 12, 10, bold, BRAND);
  text(`Dein Start-Fahrplan, ${x.clientName.trim()}`, M, y - 38, 20, bold, INK);
  text(`Stand ${de(meta.today)}`, M, y - 54, 10);
  y -= 72;

  // Ziel-Kasten
  if (x.goalText) {
    const sub = x.totalWeeks && x.endDate ? `Geplant: ${x.totalWeeks} Wochen, bis ca. ${de(x.endDate)}` : '';
    const h = sub ? 46 : 30;
    page.drawRectangle({ x: M, y: y - h, width: W, height: h, color: BRAND_SOFT, borderColor: BRAND, borderWidth: 0.8 });
    text(`Dein Ziel: ${x.goalText}`, M + 12, y - 19, 12, bold, INK);
    if (sub) text(sub, M + 12, y - 36, 10, font, GREY);
    y -= h + 6;
  }

  // Teil 1
  heading('1. So läuft dein Coaching ab');
  if (x.phases.length) {
    text('Dein Weg', M, y - 10, 11, bold, INK); y -= 18;
    // Balken
    const total = x.phases.reduce((s, p) => s + p.weeks, 0) || 1;
    let bx = M;
    for (const p of x.phases) {
      const w = (p.weeks / total) * W;
      page.drawRectangle({ x: bx, y: y - 14, width: Math.max(1, w - 1.5), height: 14, color: ROLE[p.role] ?? GREY });
      bx += w;
    }
    y -= 20;
    text('heute', M, y - 8, 8); const end = x.phases[x.phases.length - 1].to;
    text(de(end), A4.w - M - font.widthOfTextAtSize(de(end), 8), y - 8, 8);
    y -= 18;
    for (const p of x.phases) {
      const body = lines(p.text, 9.5, W - 18);
      need(18 + body.length * 13);
      page.drawCircle({ x: M + 5, y: y - 6, size: 4, color: ROLE[p.role] ?? GREY });
      text(`${p.name}${p.now ? ' (jetzt)' : ''}`, M + 16, y - 10, 10.5, bold, INK);
      const when = `${de(p.from)} bis ${de(p.to)} · ${p.weeks} Wochen`;
      text(when, A4.w - M - font.widthOfTextAtSize(pdfSafe(when), 9), y - 10, 9, font, GREY);
      y -= 15;
      body.forEach(l => { text(l, M + 16, y - 9.5, 9.5, font, GREY); y -= 13; });
      y -= 5;
    }
    para('Der Plan passt sich anhand deiner Check-ins an. Dauer und Reihenfolge können sich deshalb noch ändern.', 9, GREY);
    y -= 8;
  }
  for (const h of x.howTo) {
    const body = lines(h.text, 9.5, W - 16);
    need(18 + body.length * 13.5);
    page.drawCircle({ x: M + 4, y: y - 6, size: 2.2, color: BRAND });
    text(h.title, M + 14, y - 10, 10.5, bold, INK); y -= 15;
    body.forEach(l => { text(l, M + 14, y - 9.5, 9.5, font, INK); y -= 13.5; });
    y -= 6;
  }

  // Teil 2
  const day = WD[new Date(x.firstCheckIn + 'T00:00:00Z').getUTCDay()];
  heading(`2. Deine Ziele bis zum ersten Check-in (${day}, ${de(x.firstCheckIn)})`, 60 + x.targets.length * 24);
  text(`Phase: ${x.phaseName}`, M, y - 10, 10.5, bold, INK); y -= 20;
  const col = M + 130;
  for (const r of x.targets) {
    const h = r.sub ? 30 : 20;
    need(h);
    text(r.label, M, y - 12, 10.5, font, GREY);
    text(r.value, col, y - 12, 11.5, bold, INK);
    if (r.sub) text(r.sub, col, y - 25, 9, font, GREY);
    page.drawLine({ start: { x: M, y: y - h - 2 }, end: { x: A4.w - M, y: y - h - 2 }, thickness: 0.4, color: LINE });
    y -= h + 6;
  }
  if (x.basics.length) {
    y -= 6;
    need(40);
    text('Gut zu wissen', M, y - 10, 11, bold, INK); y -= 18;
    for (const b of x.basics) {
      const body = lines(b, 9.5, W - 16);
      need(body.length * 13.5 + 3);
      page.drawCircle({ x: M + 4, y: y - 6, size: 2, color: BRAND });
      body.forEach((l, i) => text(l, M + 14, y - 9.5 - i * 13.5, 9.5, font, INK));
      y -= body.length * 13.5 + 4;
    }
  }

  // Kommentar
  if (x.note) {
    heading('Von mir für dich', 70);
    para(x.note, 10.5);
    if (meta.coachName?.trim()) { y -= 4; para(meta.coachName.trim(), 10.5, BRAND, 0, bold); }
  }

  // Fußzeile auf jeder Seite
  const pages = pdf.getPages();
  pages.forEach((pg, i) => {
    const s = pdfSafe(`Richtwerte zum Start, sie werden anhand deiner Check-ins angepasst.${pages.length > 1 ? `   Seite ${i + 1} von ${pages.length}` : ''}`);
    pg.drawText(s, { x: M, y: M - 14, size: 8, font, color: GREY });
  });
  return pdf.save();
}

export const startPlanFileName = (name: string) => `Start-Fahrplan ${name.trim().replace(/[\\/:*?"<>|]/g, '')}.pdf`;
