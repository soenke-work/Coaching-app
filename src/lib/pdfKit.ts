/**
 * Gemeinsamer Baukasten für alle PDFs: Farben, einfache Symbole (selbst gezeichnet), Kacheln, Balken, Logo.
 */
import { LineCapStyle, PDFDocument, rgb, type PDFFont, type PDFImage, type PDFPage, type RGB } from 'pdf-lib';

/** Zeichen, die die Standardschrift (WinAnsi) nicht kann, ersetzen */
export const pdfSafe = (s: string) => s
  .replace(/[→⇒]/g, '->').replace(/[≈]/g, 'ca.').replace(/[≥]/g, '>=').replace(/[≤]/g, '<=').replace(/[−]/g, '-')
  .replace(/[✓✔]/g, 'ok').replace(/[✗✘]/g, 'x').replace(/[^\u0000-ÿ€„“”‚‘’–—…•™]/g, '');

export const C = {
  brand: rgb(0.06, 0.46, 0.43),
  brandSoft: rgb(0.9, 0.96, 0.95),
  brandMid: rgb(0.6, 0.85, 0.8),
  ink: rgb(0.12, 0.15, 0.2),
  grey: rgb(0.4, 0.45, 0.5),
  line: rgb(0.85, 0.88, 0.9),
  white: rgb(1, 1, 1),
  tile: rgb(0.965, 0.98, 0.98),
  protein: rgb(0.15, 0.5, 0.78),
  fat: rgb(0.93, 0.62, 0.17),
  carbs: rgb(0.55, 0.4, 0.8),
  good: rgb(0.06, 0.55, 0.35),
};

export type IconKind = 'waage' | 'kalender' | 'teller' | 'hantel' | 'massband' | 'anpassen' | 'schritte' | 'flamme' | 'tropfen' | 'mond' | 'blatt' | 'stern' | 'ziel' | 'haken' | 'trend' | 'herz' | 'pokal' | 'schreibmodus';

/** Symbole im 24er-Raster (SVG-Pfade, y nach unten). s = Strich, f = Fläche */
export const ICONS: Record<IconKind, { s?: string[]; f?: string[] }> = {
  schreibmodus: { s: ['M13 7H5a3 3 0 0 0-3 3v6a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-2', 'M14.5 12.5l.8-2.8 6-6a1.4 1.4 0 0 1 2 2l-6 6z'], f: ['M4.8 14a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0', 'M8.3 14a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0', 'M11.8 14a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0'] },
  waage: { s: ['M5 4h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z', 'M8 11a4 4 0 0 1 8 0', 'M12 11l2-3'] },
  kalender: { s: ['M4 6h16v14H4z', 'M4 10h16', 'M8 3v5', 'M16 3v5'], f: ['M15 14h3v3h-3z'] },
  teller: { s: ['M6 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0', 'M9.5 12a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0', 'M2 4v16', 'M22 4v16'] },
  hantel: { s: ['M7 7v10', 'M17 7v10', 'M4 9.5v5', 'M20 9.5v5', 'M7 12h10'] },
  massband: { s: ['M3 11a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0', 'M8.5 16.5h12.5v-4h-7', 'M13 16.5v-2', 'M16.5 16.5v-2', 'M20 16.5v-2'], f: ['M7.5 11a1 1 0 1 0 2 0a1 1 0 1 0 -2 0'] },
  anpassen: { s: ['M20 12a8 8 0 0 1-14 5.3', 'M4 12a8 8 0 0 1 14-5.3', 'M18.5 3v4h-4', 'M5.5 21v-4h4'] },
  schritte: { f: ['M8 3c2 0 3 2.2 3 5.5S10 14 8 14s-3-2.2-3-5.5S6 3 8 3z', 'M6.5 15.5h3v2.5a1.5 1.5 0 0 1-3 0z', 'M16 7c2 0 3 2.2 3 5.5S18 18 16 18s-3-2.2-3-5.5S14 7 16 7z', 'M14.5 19.5h3V21a1.5 1.5 0 0 1-3 0z'] },
  flamme: { f: ['M12 2.5c1.2 4 6.5 6 6.5 11.5a6.5 6.5 0 0 1-13 0c0-3 2-4.5 2.2-7 2 1.2 3 3.5 3 3.5 1.2-3 1.6-5 1.3-8z'] },
  tropfen: { f: ['M12 3c3.2 5 6.5 8 6.5 12a6.5 6.5 0 0 1-13 0c0-4 3.3-7 6.5-12z'] },
  mond: { f: ['M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z'] },
  blatt: { s: ['M5 19C5 10 11 5 20 4c0 9-5 15-14 15', 'M5 19l8-8'] },
  stern: { f: ['M12 2.5l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 16.8 6.2 20l1.4-6.4-4.9-4.4 6.5-.7z'] },
  ziel: { s: ['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M7 12a5 5 0 1 0 10 0a5 5 0 1 0 -10 0'], f: ['M10.5 12a1.5 1.5 0 1 0 3 0a1.5 1.5 0 1 0 -3 0'] },
  haken: { s: ['M5 12.5l4.5 4.5L19 7'] },
  trend: { s: ['M3 17l6-6 4 4 8-8', 'M15 7h6v6'] },
  herz: { f: ['M12 20s-8-4.6-8-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.8C20 15.4 12 20 12 20z'] },
  pokal: { s: ['M7 4h10v5a5 5 0 0 1-10 0z', 'M7 6H4a3 3 0 0 0 3 4', 'M17 6h3a3 3 0 0 1-3 4', 'M12 14v4', 'M8 20h8'] },
};

/** Symbol zeichnen; (x, y) = linke obere Ecke, size = Kantenlänge in pt */
export function icon(page: PDFPage, kind: IconKind, x: number, y: number, size: number, color: RGB = C.brand) {
  const scale = size / 24;
  const ic = ICONS[kind];
  for (const p of ic.f ?? []) page.drawSvgPath(p, { x, y, scale, color });
  for (const p of ic.s ?? []) page.drawSvgPath(p, { x, y, scale, borderColor: color, borderWidth: 1.9, borderLineCap: LineCapStyle.Round });
}

/** Rundes Symbol-Abzeichen; (cx, cy) = Mittelpunkt */
export function badge(page: PDFPage, kind: IconKind, cx: number, cy: number, r = 11, bg: RGB = C.brandSoft, fg: RGB = C.brand) {
  page.drawCircle({ x: cx, y: cy, size: r, color: bg });
  const s = r * 1.15;
  icon(page, kind, cx - s / 2, cy + s / 2, s, fg);
}

/** Abgerundetes Rechteck; (x, y) = linke untere Ecke */
export function roundRect(page: PDFPage, x: number, y: number, w: number, h: number, r: number, opts: { color?: RGB; borderColor?: RGB; borderWidth?: number }) {
  r = Math.min(r, w / 2, h / 2);
  const p = `M${r} 0H${w - r}A${r} ${r} 0 0 1 ${w} ${r}V${h - r}A${r} ${r} 0 0 1 ${w - r} ${h}H${r}A${r} ${r} 0 0 1 0 ${h - r}V${r}A${r} ${r} 0 0 1 ${r} 0Z`;
  page.drawSvgPath(p, { x, y: y + h, ...opts });
}

/** Kachel mit Symbol, kleiner Überschrift, großem Wert und Zusatz; (x, y) = linke obere Ecke */
export function tile(page: PDFPage, f: { font: PDFFont; bold: PDFFont }, o: {
  x: number; y: number; w: number; h: number; icon?: IconKind; label: string; value: string; sub?: string; accent?: RGB; valueSize?: number;
}) {
  const accent = o.accent ?? C.brand;
  roundRect(page, o.x, o.y - o.h, o.w, o.h, 8, { color: C.tile, borderColor: C.line, borderWidth: 0.6 });
  page.drawRectangle({ x: o.x, y: o.y - o.h + 8, width: 3, height: o.h - 16, color: accent });
  let tx = o.x + 12;
  if (o.icon) { badge(page, o.icon, o.x + 24, o.y - 22, 11, C.white, accent); tx = o.x + 42; }
  page.drawText(pdfSafe(o.label), { x: tx, y: o.y - 18, size: 8.5, font: f.font, color: C.grey });
  const vs = o.valueSize ?? 15;
  let v = pdfSafe(o.value), size = vs;
  while (f.bold.widthOfTextAtSize(v, size) > o.w - (tx - o.x) - 8 && size > 9) size -= 0.5;
  page.drawText(v, { x: tx, y: o.y - 20 - size - 2, size, font: f.bold, color: C.ink });
  if (o.sub) {
    let s = pdfSafe(o.sub);
    while (f.font.widthOfTextAtSize(s, 8) > o.w - (tx - o.x) - 6 && s.length > 4) s = s.slice(0, -2) + '…';
    page.drawText(s, { x: tx, y: o.y - o.h + 9, size: 8, font: f.font, color: C.grey });
  }
}

/** Fortschrittsbalken; (x, y) = linke untere Ecke */
export function progress(page: PDFPage, x: number, y: number, w: number, h: number, share: number, color: RGB = C.brand) {
  roundRect(page, x, y, w, h, h / 2, { color: C.line });
  const fw = Math.max(0, Math.min(1, share)) * w;
  if (fw > 0.5) roundRect(page, x, y, Math.max(fw, h), h, h / 2, { color });
}

/** Logo aus den Einstellungen (Data-URL, PNG oder JPG) */
export async function embedLogo(pdf: PDFDocument, dataUrl?: string): Promise<PDFImage | undefined> {
  if (!dataUrl?.startsWith('data:image/')) return undefined;
  try {
    const b64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
    const bin = Uint8Array.from(atob(b64), ch => ch.charCodeAt(0));
    return dataUrl.startsWith('data:image/png') ? await pdf.embedPng(bin) : await pdf.embedJpg(bin);
  } catch { return undefined; }
}

/** Logo oben rechts, höchstens maxW × maxH; (right, top) */
export function drawLogo(page: PDFPage, img: PDFImage | undefined, right: number, top: number, maxW = 110, maxH = 42) {
  if (!img) return;
  const s = Math.min(maxW / img.width, maxH / img.height, 1);
  page.drawImage(img, { x: right - img.width * s, y: top - img.height * s, width: img.width * s, height: img.height * s });
}
