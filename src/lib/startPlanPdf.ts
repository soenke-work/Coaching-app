/**
 * Start-Fahrplan als PDF (lokal mit pdf-lib). Inhalt aus startPlan.ts.
 */
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { neutralMeta, pdfSafe, wrap } from './pdfForm';
import { C, badge, drawLogo, embedLogo, roundRect, tile, type IconKind } from './pdfKit';
import type { StartPlanContent } from './startPlan';

const A4 = { w: 595.28, h: 841.89 };
const M = 42;
const ROLE = {
  aufbau: rgb(0.2, 0.75, 0.55), mini_cut: rgb(0.96, 0.55, 0.22), cut: rgb(0.93, 0.42, 0.42), rekomp: rgb(0.25, 0.75, 0.7), diet_break: rgb(0.55, 0.61, 0.7),
} as const;
const de = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const WD2 = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const int = (x: number) => Math.round(x).toLocaleString('de-DE');

type Meta = { coachName?: string; today: string; logo?: string };

export async function generateStartPlanPdf(x: StartPlanContent, meta: Meta): Promise<Uint8Array> {
  const normal = await render(x, meta, false);
  // Letzte Seite fast leer: kompakter setzen; nur übernehmen, wenn dadurch eine Seite wegfällt
  if (normal.pages > 2 && normal.lastUsed < 0.3) {
    const compact = await render(x, meta, true);
    if (compact.pages < normal.pages) return compact.pdf.save();
  }
  return normal.pdf.save();
}

async function render(x: StartPlanContent, meta: Meta, compact: boolean): Promise<{ pdf: PDFDocument; pages: number; lastUsed: number }> {
  const pdf = await PDFDocument.create();
  neutralMeta(pdf);
  pdf.setTitle(`Start-Fahrplan ${x.clientName}`);
  pdf.setKeywords(['coaching-fahrplan-v1']);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const logo = await embedLogo(pdf, meta.logo);
  const W = A4.w - 2 * M;
  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const text = (s: string, xx: number, yy: number, size = 9, f: PDFFont = font, color = C.grey) => page.drawText(pdfSafe(s), { x: xx, y: yy, size, font: f, color });
  const center = (s: string, cx: number, yy: number, size: number, f: PDFFont, color = C.ink) => text(s, cx - f.widthOfTextAtSize(pdfSafe(s), size) / 2, yy, size, f, color);
  const need = (h: number) => { if (y - h < M + 24) { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; } };
  const lines = (s: string, size: number, width: number, f: PDFFont = font) => wrap(pdfSafe(s), f, size, width);
  const heading = (n: string, s: string, keep = 80) => {
    need(keep); y -= 12;
    page.drawCircle({ x: M + 10, y: y - 9, size: 10, color: C.brand });
    center(n, M + 10, y - 13, 11, bold, C.white);
    text(s, M + 28, y - 14, 14, bold, C.brand);
    y -= 32;
  };
  const sub = (s: string, keep = 40) => { need(keep); text(s, M, y - 11, 11.5, bold, C.ink); y -= 20; };

  // Kopf
  drawLogo(page, logo, A4.w - M, y + 4);
  text(meta.coachName?.trim() || 'Coaching', M, y - 12, 10, bold, C.brand);
  text(`Dein Start-Fahrplan, ${x.clientName.trim()}`, M, y - 40, 22, bold, C.ink);
  text(`Stand ${de(meta.today)}`, M, y - 56, 10);
  y -= 74;

  // Ziel
  if (x.goalText) {
    const subT = x.totalWeeks && x.endDate ? `Geplant: ${x.totalWeeks} Wochen, bis ca. ${de(x.endDate)}` : '';
    const h = subT ? 52 : 36;
    roundRect(page, M, y - h, W, h, 10, { color: C.brandSoft, borderColor: C.brand, borderWidth: 0.8 });
    badge(page, 'ziel', M + 24, y - h / 2, 14, C.white);
    text('Dein Ziel', M + 46, y - 17, 9, font, C.grey);
    text(x.goalText, M + 46, y - 33, 13, bold, C.ink);
    if (subT) { const sw = font.widthOfTextAtSize(pdfSafe(subT), 9.5); text(subT, A4.w - M - 12 - sw, y - 17, 9.5, font, C.grey); }
    y -= h + 8;
  }

  // Teil 1
  heading('1', 'So läuft dein Coaching ab', 200);
  if (x.phases.length) {
    sub('Dein Weg', 110);
    const total = x.phases.reduce((s, p) => s + p.weeks, 0) || 1;
    const bh = 26;
    let bx = M;
    x.phases.forEach((p, i) => {
      const w = (p.weeks / total) * W;
      const col = ROLE[p.role] ?? C.grey;
      if (i === 0 || i === x.phases.length - 1) roundRect(page, bx, y - bh, Math.max(2, w - 2), bh, 6, { color: col });
      else page.drawRectangle({ x: bx, y: y - bh, width: Math.max(1, w - 2), height: bh, color: col });
      if (i === 0 && x.phases.length > 1) page.drawRectangle({ x: bx + Math.max(2, w - 2) - 6, y: y - bh, width: 6, height: bh, color: col });
      if (i === x.phases.length - 1 && x.phases.length > 1) page.drawRectangle({ x: bx, y: y - bh, width: Math.min(6, w - 2), height: bh, color: col });
      const label = font.widthOfTextAtSize(pdfSafe(p.name), 8.5) + 8 < w ? p.name : `${p.weeks} W`;
      if (bold.widthOfTextAtSize(pdfSafe(label), 8.5) + 6 < w) center(label, bx + w / 2, y - bh / 2 - 3, 8.5, bold, C.white);
      bx += w;
    });
    y -= bh + 4;
    text('heute', M, y - 9, 8);
    const end = de(x.phases[x.phases.length - 1].to);
    text(end, A4.w - M - font.widthOfTextAtSize(end, 8), y - 9, 8);
    y -= 20;
    const explained = new Set<string>();
    for (const p of x.phases) {
      // Erklärung nur beim ersten Auftreten einer Phase, damit Seite 1 auch bei vielen Phasen reicht
      const body = compact || explained.has(p.name) ? [] : lines(p.text, 9, W - 18);
      explained.add(p.name);
      need(16 + body.length * 12.5);
      page.drawCircle({ x: M + 5, y: y - 6.5, size: 4.5, color: ROLE[p.role] ?? C.grey });
      text(`${p.name}${p.now ? '  (jetzt)' : ''}`, M + 16, y - 10, 10.5, bold, C.ink);
      const when = `${de(p.from)} bis ${de(p.to)} · ${p.weeks} Wochen`;
      text(when, A4.w - M - font.widthOfTextAtSize(pdfSafe(when), 8.5), y - 10, 8.5);
      y -= 15;
      body.forEach(l => { text(l, M + 16, y - 9, 9); y -= 12.5; });
      y -= 5;
    }
    text('Der Plan passt sich anhand deiner Check-ins an. Dauer und Reihenfolge können sich deshalb noch ändern.', M, y - 9, 8.5, font, C.grey);
    y -= 22;
  }

  // Deine Woche
  sub('Deine Woche', 90);
  const ciDay = new Date(x.firstCheckIn + 'T00:00:00Z').getUTCDay();
  const order = [1, 2, 3, 4, 5, 6, 0];
  const gap = 6, dw = (W - gap * 6) / 7, dh = 46;
  order.forEach((d, i) => {
    const bx = M + i * (dw + gap);
    const isCi = d === ciDay;
    roundRect(page, bx, y - dh, dw, dh, 7, isCi ? { color: C.brand } : { color: C.tile, borderColor: C.line, borderWidth: 0.6 });
    center(WD2[d], bx + dw / 2, y - 16, 11, bold, isCi ? C.white : C.ink);
    center(isCi ? 'Check-in' : 'wiegen +', bx + dw / 2, y - 29, 7.5, isCi ? bold : font, isCi ? C.white : C.grey);
    center(isCi ? 'Bogen senden' : 'eintragen', bx + dw / 2, y - 38, 7.5, font, isCi ? C.white : C.grey);
  });
  y -= dh + 18;

  // Ablauf, zweispaltig
  const colW = (W - 16) / 2;
  for (let i = 0; i < x.howTo.length; i += 2) {
    const pair = x.howTo.slice(i, i + 2).map(h => ({ ...h, body: lines(h.text, 8.8, colW - 34) }));
    const h = Math.max(...pair.map(p => 18 + p.body.length * 11.8)) + 8;
    need(h);
    pair.forEach((p, j) => {
      const bx = M + j * (colW + 16);
      badge(page, p.icon as IconKind, bx + 12, y - 12, 12);
      text(p.title, bx + 32, y - 10, 10.5, bold, C.ink);
      p.body.forEach((l, k) => text(l, bx + 32, y - 24 - k * 11.8, 8.8, font, C.ink));
    });
    y -= h;
  }

  // Teil 2
  const day = WD[ciDay];
  // Teil 2 auf eine neue Seite; ist Teil 1 schon auf Seite 2 übergelaufen, dort weiter (keine fast leere Seite)
  if (pdf.getPageCount() === 1) { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; }
  heading('2', `Deine Ziele bis zum ersten Check-in`, 300);
  text(`Erster Check-in: ${day}, ${de(x.firstCheckIn)} · Phase: ${x.phaseName}`, M + 28, y + 2, 10, font, C.grey);
  y -= 18;
  const byLabel = Object.fromEntries(x.targets.map(t => [t.label, t]));
  const tiles: { icon: IconKind; label: string }[] = [
    { icon: 'flamme', label: 'Kalorien' }, { icon: 'schritte', label: 'Schritte' },
    { icon: 'hantel', label: 'Krafttraining' }, { icon: 'trend', label: 'Gewicht' },
  ];
  const shown = tiles.filter(t => byLabel[t.label]);
  const tw = (W - 12) / 2, th = compact ? 58 : 66;
  shown.forEach((t, i) => {
    const r = byLabel[t.label];
    const tx = M + (i % 2) * (tw + 12), ty = y - Math.floor(i / 2) * (th + 10);
    tile(page, { font, bold }, { x: tx, y: ty, w: tw, h: th, icon: t.icon, label: r.label, value: r.value, sub: r.sub, valueSize: 16 });
  });
  y -= Math.ceil(shown.length / 2) * (th + 10) + 8;

  // Makros
  sub('So setzt sich dein Essen zusammen', 90);
  const mk = x.macros;
  const parts = [
    { label: 'Protein', g: mk.proteinG, k: mk.proteinG * 4, c: C.protein },
    { label: 'Fett', g: mk.fatG, k: mk.fatG * 9, c: C.fat },
    { label: 'Kohlenhydrate', g: mk.carbsG, k: mk.carbsG * 4, c: C.carbs },
  ];
  const sum = parts.reduce((s, p) => s + p.k, 0) || 1;
  const barH = 22;
  let mx = M;
  parts.forEach((p, i) => {
    const w = (p.k / sum) * W;
    if (i === 0) roundRect(page, mx, y - barH, w + 8, barH, 7, { color: p.c });
    else if (i === parts.length - 1) roundRect(page, mx - 8, y - barH, w + 8, barH, 7, { color: p.c });
    else page.drawRectangle({ x: mx, y: y - barH, width: w, height: barH, color: p.c });
    const lab = `${int(p.g)} g`;
    if (bold.widthOfTextAtSize(lab, 9.5) + 8 < w) center(lab, mx + w / 2, y - barH / 2 - 3.5, 9.5, bold, C.white);
    mx += w;
  });
  y -= barH + 14;
  let lx = M;
  for (const p of parts) {
    page.drawCircle({ x: lx + 4, y: y - 4, size: 4, color: p.c });
    const s = `${p.label} ${int(p.g)} g (${Math.round((p.k / sum) * 100)} %)`;
    text(s, lx + 12, y - 7, 9, font, C.ink);
    lx += font.widthOfTextAtSize(pdfSafe(s), 9) + 28;
  }
  y -= 16;
  if (mk.meals) { text(`Tipp: Protein auf ${mk.meals} Mahlzeiten verteilen, je ca. ${int(mk.proteinG / mk.meals)} g.`, M, y - 9, 9); y -= 16; }
  y -= 8;

  // Schritte Woche für Woche
  if (x.stepRamp) {
    sub('Deine Schritte Woche für Woche', 130);
    const ch = compact ? 46 : 70, n = x.stepRamp.length, max = Math.max(...x.stepRamp);
    const gapB = 8, bw = Math.min(46, (W - gapB * (n - 1)) / n);
    x.stepRamp.forEach((v, i) => {
      const h = (v / max) * ch, bx = M + i * (bw + gapB);
      roundRect(page, bx, y - ch - 4, bw, h, 4, { color: i === 0 ? C.brand : C.brandMid });
      center(int(v), bx + bw / 2, y - ch - 4 + h + 4, 8.5, bold, C.ink);
      center(`Woche ${i + 1}`, bx + bw / 2, y - ch - 16, 7.5, font, C.grey);
    });
    y -= ch + 32;
  }

  // Gut zu wissen
  if (x.basics.length) {
    sub('Gut zu wissen', 60);
    for (const b of x.basics) {
      const body = lines(b.text, 9.5, W - 32);
      need(body.length * 13 + 12);
      badge(page, b.icon, M + 10, y - 7, 10);
      body.forEach((l, i) => text(l, M + 28, y - 10 - i * 13, 9.5, font, C.ink));
      y -= Math.max(24, body.length * 13 + 10);
    }
  }

  // Kommentar
  if (x.note) {
    const body = x.note.split(/\n+/).flatMap(b => lines(b, 10.5, W - 28));
    const h = 38 + body.length * 14.5 + (meta.coachName?.trim() ? 16 : 0);
    need(h + 10); y -= 8;
    roundRect(page, M, y - h, W, h, 10, { color: C.brandSoft });
    text('Von mir für dich', M + 14, y - 20, 12, bold, C.brand);
    body.forEach((l, i) => text(l, M + 14, y - 38 - i * 14.5, 10.5, font, C.ink));
    if (meta.coachName?.trim()) text(meta.coachName.trim(), M + 14, y - 40 - body.length * 14.5 - 6, 10.5, bold, C.brand);
    y -= h;
  }

  // Teil 3: Anleitung Tracking (eigene Seite zum Nachschlagen)
  page = pdf.addPage([A4.w, A4.h]); y = A4.h - M;
  heading('3', 'So trackst du', 120);
  const box = (title: string, icon: IconKind, steps: string[], prompt?: string, bullets = false) => {
    const st = steps.map(t => lines(t, 9.5, W - 40));
    const pr = prompt ? lines(`„${prompt}“`, 9.5, W - 28) : [];
    const h = 34 + st.reduce((a, l) => a + l.length * 12.5 + 4, 0) + (pr.length ? 12 + pr.length * 12.5 + 16 : 4);
    need(h + 10);
    roundRect(page, M, y - h, W, h, 10, { color: C.tile, borderColor: C.line, borderWidth: 0.6 });
    badge(page, icon, M + 20, y - 19, 12);
    text(title, M + 40, y - 23, 12, bold, C.ink);
    let yy = y - 44;
    st.forEach((l, i) => {
      text(bullets ? '•' : `${i + 1}.`, M + 14, yy, 9.5, bold, C.brand);
      l.forEach((ln, k) => text(ln, M + 30, yy - k * 12.5, 9.5, font, C.ink));
      yy -= l.length * 12.5 + 4;
    });
    if (pr.length) {
      yy -= 4;
      roundRect(page, M + 10, yy - pr.length * 12.5 - 6, W - 20, pr.length * 12.5 + 16, 7, { color: C.brandSoft });
      pr.forEach((ln, k) => text(ln, M + 16, yy - 4 - k * 12.5, 9.5, font, C.ink));
    }
    y -= h + 14;
  };
  box('Das brauchst du', 'haken', x.needs, undefined, true);
  box('Essen: dein Tracking-Chat (einmal einrichten)', 'teller', x.trackChat.steps, x.trackChat.prompt);
  box(x.trackTraining.title, 'hantel', x.trackTraining.steps);

  // Fußzeile auf jeder Seite
  const pages = pdf.getPages();
  pages.forEach((pg, i) => {
    pg.drawRectangle({ x: 0, y: A4.h - 8, width: A4.w, height: 8, color: C.brand });
    const s = pdfSafe(`Richtwerte zum Start, sie werden anhand deiner Check-ins angepasst.${pages.length > 1 ? `   Seite ${i + 1} von ${pages.length}` : ''}`);
    pg.drawText(s, { x: M, y: M - 14, size: 8, font, color: C.grey });
  });
  return { pdf, pages: pages.length, lastUsed: (A4.h - M - y) / (A4.h - 2 * M) };
}

export const startPlanFileName = (name: string) => `Start-Fahrplan ${name.trim().replace(/[\\/:*?"<>|]/g, '')}.pdf`;
