/**
 * Baukasten für ausfüllbare PDFs (Fragebogen, Wochen-Check-in): Abschnitte aus Zeilen mit
 * Textfeldern, Auswahl, Häkchen, Hinweisen und Info-Tabellen. Erzeugt mit pdf-lib im Browser.
 */
import { drawLogo, embedLogo, icon, tile, C, pdfSafe, type IconKind } from './pdfKit';
import { PDFArray, PDFCheckBox, PDFDocument, PDFHexString, PDFName, PDFRadioGroup, PDFString, PDFTextField, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';

export type Opt = { value: string; label: string };
export type Item =
  /** Textfeld; w = Breite in Spalten eines 4er-Rasters */
  | { kind: 'text'; name: string; label: string; w?: number; unit?: string; lines?: number; value?: string }
  | { kind: 'radio'; name: string; label: string; options: Opt[] }
  | { kind: 'checks'; label: string; options: { name: string; label: string }[]; cols?: number }
  /** fette Zwischenzeile */
  | { kind: 'note'; text: string }
  /** normaler Absatz */
  | { kind: 'para'; text: string; /** Text zum Kopieren (im Formular mit Kopier-Knopf, in der PDF hervorgehoben) */ copy?: boolean }
  /** Tabelle mit Bezeichnung → Wert (nur Anzeige) */
  | { kind: 'info'; pairs: [string, string][]; cols?: 1 | 2 }
  /** Kacheln (nur Anzeige), 3 pro Zeile */
  | { kind: 'tiles'; tiles: { icon?: IconKind; label: string; value: string; sub?: string; accent?: 'protein' | 'fat' | 'carbs' }[] }
  /** Tabelle zum Ausfüllen: eine Zeile je Eintrag (z. B. Wochentag); Feldname name_spalte_zeile (ab 0) */
  | { kind: 'table'; name: string; rowLabels: string[]; cols: { key: string; label: string; type: 'text' | 'check'; w?: number }[] }
  /** Trainingsziele: je Übung Ziel + Felder „kg x Wdh.“ je Satz; Feldname name_zeile_satz */
  | { kind: 'workout'; name: string; start: number; rows: { label: string; target: string; sets: number }[] }
  /** Einwilligung: Häkchen, Text, Datum + Name */
  | { kind: 'consent'; name: string; text: string };
export type Row = Item[];
export interface Section { title: string; rows: Row[] }

export const yesNo: Opt[] = [{ value: 'nein', label: 'Nein' }, { value: 'ja', label: 'Ja' }];
export const scale5: Opt[] = ['1', '2', '3', '4', '5'].map(v => ({ value: v, label: v }));

const A4 = { w: 595.28, h: 841.89 };
const M = 42;
const BRAND = rgb(0.06, 0.46, 0.43);
const GREY = rgb(0.4, 0.45, 0.5);
const INK = rgb(0.15, 0.18, 0.22);
const LINE = rgb(0.8, 0.84, 0.88);
const FIELD_BG = rgb(0.96, 0.98, 0.98);
const INFO_BG = rgb(0.93, 0.97, 0.96);

export function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      const t = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = word; } else line = t;
    }
    out.push(line);
  }
  return out;
}

export { pdfSafe } from './pdfKit';

type FormOpts = {
  coachName?: string; title: string; intro?: string; sections: Section[]; keywords: string[]; subject?: string; outro?: string; logo?: string;
  /** Kasten mit Hinweis zum Schreibmodus der iPhone-Vorschau (nur PDFs zum Ausfüllen) */
  modeTip?: boolean;
};

/** Anteil der Seite, ab dem eine letzte Seite als „fast leer“ gilt */
const NEARLY_EMPTY = 0.3;

export async function buildFormPdf(opts: FormOpts): Promise<Uint8Array> {
  const normal = await layoutForm(opts, false);
  // Letzte Seite fast leer: enger setzen; nur übernehmen, wenn dadurch eine Seite wegfällt
  if (normal.pages > 1 && normal.lastUsed < NEARLY_EMPTY) {
    const tight = await layoutForm(opts, true);
    if (tight.pages < normal.pages) return tight.pdf.save();
    // Seite lässt sich nicht einsparen: früher umbrechen (vor einem Abschnitt oder Trainingstag), damit die letzte Seite nicht fast leer ist
    for (let k = normal.breaks - 1; k > 0 && k >= normal.breaks - 8; k--) {
      const r = await layoutForm(opts, false, k);
      if (r.pages === normal.pages && r.lastUsed >= NEARLY_EMPTY) return r.pdf.save();
    }
  }
  return normal.pdf.save();
}

async function layoutForm(opts: FormOpts, tight: boolean, breakAt = -1): Promise<{ pdf: PDFDocument; pages: number; lastUsed: number; breaks: number }> {
  /** mögliche Umbruchstellen (Abschnitt, Zwischenzeile); an Stelle breakAt wird eine neue Seite begonnen */
  let breaks = 0;
  const breakPoint = () => { if (breaks++ === breakAt && y < A4.h - M - 1) newPage(); };
  /** Abstände; im engen Satz kleiner (Feldgrößen bleiben gleich, damit sie auf dem Handy treffbar bleiben) */
  const G = tight ? { sec: 3, secHead: 23, para: 2, block: 5, radio: 38, textGap: 2, workRow: 24, tableRow: 24 } : { sec: 10, secHead: 26, para: 4, block: 10, radio: 42, textGap: 6, workRow: 26, tableRow: 26 };
  const pdf = await PDFDocument.create();
  neutralMeta(pdf);
  pdf.setTitle(opts.title);
  if (opts.subject) pdf.setSubject(opts.subject);
  pdf.setKeywords(opts.keywords);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form = pdf.getForm();
  const logo = await embedLogo(pdf, opts.logo);
  const contentW = A4.w - 2 * M;

  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const newPage = () => { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; };
  const need = (h: number) => { if (y - h < M + 20) newPage(); };
  const text = (s: string, x: number, yy: number, size = 9, f = font, color = GREY) => page.drawText(pdfSafe(s), { x, y: yy, size, font: f, color });
  const textField = (name: string, x: number, yy: number, w: number, h: number, multiline = false, value?: string) => {
    const tf = form.createTextField(name);
    if (multiline) tf.enableMultiline();
    if (value) tf.setText(value);
    tf.addToPage(page, { x, y: yy, width: w, height: h, font, borderColor: LINE, borderWidth: 0.8, backgroundColor: FIELD_BG });
    tf.setFontSize(multiline ? 9 : 10);
  };
  /** Zeilen eines Textfelds; mehrzeilige im engen Satz eine Zeile weniger */
  const lines = (it: { lines?: number }) => { const n = it.lines ?? 1; return tight && n > 2 ? n - 1 : n; };
  /** Kästchen und Auswahlpunkte: 16 pt, damit sie auch auf dem Handy mit dem Finger zu treffen sind */
  const BOX = 16;

  // Kopf
  drawLogo(page, logo, A4.w - M, y + 4);
  text(opts.coachName?.trim() || 'Coaching', M, y - 12, 10, bold, BRAND);
  text(opts.title, M, y - 38, 20, bold, rgb(0.07, 0.09, 0.13));
  y -= 60;
  if (opts.intro) { for (const l of wrap(pdfSafe(opts.intro), font, 9, contentW)) { text(l, M, y, 9); y -= 12; } y -= 6; }
  if (opts.modeTip) {
    y -= 6;
    const dark = rgb(0.07, 0.09, 0.13);
    page.drawRectangle({ x: M, y: y - 22, width: contentW, height: 30, color: INFO_BG });
    const q = 'Kästchen gehen am iPhone nicht?', a = 'Unten auf', b = 'tippen, dann kannst du ankreuzen.';
    let x = M + 10;
    text(q, x, y - 10, 9.5, bold, dark); x += bold.widthOfTextAtSize(q, 9.5) + 5;
    text(a, x, y - 10, 9.5, font, dark); x += font.widthOfTextAtSize(a, 9.5) + 4;
    page.drawRectangle({ x, y: y - 17, width: 26, height: 20, color: rgb(1, 1, 1), borderColor: BRAND, borderWidth: 0.8 });
    icon(page, 'schreibmodus', x + 5, y + 3, 16, BRAND); x += 30;
    text(b, x, y - 10, 9.5, font, dark);
    y -= 36;
  }

  for (const sec of opts.sections) {
    breakPoint();
    // Überschrift nie allein unten auf der Seite: mit der ersten Zeile zusammenhalten
    // kleine Abschnitte ganz zusammenhalten, sonst wenigstens Überschrift + erste Zeile
    const whole = sec.rows.reduce((a, r) => a + estimate(r), 0);
    need(G.sec + G.secHead + (whole <= 170 ? whole : Math.min(estimate(sec.rows[0]), 274)));
    y -= G.sec;
    page.drawRectangle({ x: M, y: y - 14, width: 3.5, height: 15, color: BRAND });
    text(sec.title, M + 9, y - 12, 12, bold, BRAND);
    page.drawLine({ start: { x: M, y: y - 17 }, end: { x: A4.w - M, y: y - 17 }, thickness: 0.6, color: LINE });
    y -= G.secHead;
    for (const [ri, row] of sec.rows.entries()) {
      const it0 = row[0];
      if (it0.kind === 'note') { breakPoint(); need(16 + Math.min(estimate(sec.rows[ri + 1]), 274)); text(it0.text, M, y - 10, 9, bold); y -= 16; continue; }
      if (it0.kind === 'para') {
        const pad = it0.copy ? 8 : 0;
        const ls = wrap(pdfSafe(it0.copy ? `„${it0.text}“` : it0.text), font, 9, contentW - 2 * pad);
        need(ls.length * 12 + 4 + 2 * pad);
        if (it0.copy) page.drawRectangle({ x: M, y: y - ls.length * 12 - 2 * pad + 2, width: contentW, height: ls.length * 12 + 2 * pad, color: INFO_BG });
        y -= pad;
        for (const l of ls) { text(l, M + pad, y - 9, 9, font, INK); y -= 12; }
        y -= pad + G.para;
        continue;
      }
      if (it0.kind === 'tiles') {
        const n = 3, gap = 8, tw = (contentW - gap * (n - 1)) / n, th = it0.tiles.some(t => t.sub) ? 58 : 50;
        const rowsT = Math.ceil(it0.tiles.length / n);
        need(rowsT * (th + gap));
        it0.tiles.forEach((t, i) => {
          const accent = t.accent ? C[t.accent] : undefined;
          tile(page, { font, bold }, { x: M + (i % n) * (tw + gap), y: y - Math.floor(i / n) * (th + gap), w: tw, h: th, icon: t.icon, label: t.label, value: t.value, sub: t.sub, accent, valueSize: 13 });
        });
        y -= rowsT * (th + gap) + 4;
        continue;
      }
      if (it0.kind === 'info') {
        const cols = it0.cols ?? 2;
        const colW = contentW / cols;
        const rows = Math.ceil(it0.pairs.length / cols);
        need(rows * 18 + 8);
        page.drawRectangle({ x: M, y: y - rows * 18 - 6, width: contentW, height: rows * 18 + 6, color: INFO_BG });
        it0.pairs.forEach(([k, v], i) => {
          const cx = M + (i % cols) * colW + 8, cy = y - 15 - Math.floor(i / cols) * 18;
          text(k, cx, cy, 8.5);
          const vw = bold.widthOfTextAtSize(pdfSafe(v), 10);
          text(v, Math.max(cx + 4 + font.widthOfTextAtSize(pdfSafe(k), 8.5) + 6, cx + colW - 16 - vw), cy, 10, bold, INK);
        });
        y -= rows * 18 + 14;
        continue;
      }
      if (it0.kind === 'table') {
        const labelW = 62;
        const tw = it0.cols.reduce((a, c) => a + (c.w ?? 1), 0);
        const unit = (contentW - labelW) / tw;
        const heads = it0.cols.map(c => wrap(pdfSafe(c.label), font, 8, (c.w ?? 1) * unit - 4));
        const headH = Math.max(...heads.map(h => h.length)) * 10 + 4;
        const rowH = G.tableRow;
        need(headH + it0.rowLabels.length * rowH + 8);
        let x = M + labelW;
        it0.cols.forEach((c, i) => {
          const cw = (c.w ?? 1) * unit;
          heads[i].forEach((l, j) => {
            const lw = font.widthOfTextAtSize(l, 8);
            page.drawText(l, { x: x + (cw - lw) / 2, y: y - 8 - j * 10, size: 8, font, color: GREY });
          });
          x += cw;
        });
        y -= headH;
        it0.rowLabels.forEach((rl, r) => {
          if (r % 2 === 0) page.drawRectangle({ x: M, y: y - rowH, width: contentW, height: rowH, color: rgb(0.975, 0.98, 0.985) });
          text(rl, M + 4, y - rowH / 2 - 3, 9, bold, INK);
          let cx = M + labelW;
          for (const c of it0.cols) {
            const cw = (c.w ?? 1) * unit;
            const fname = `${it0.name}_${c.key}_${r}`;
            if (c.type === 'check') form.createCheckBox(fname).addToPage(page, { x: cx + cw / 2 - BOX / 2, y: y - rowH / 2 - BOX / 2, width: BOX, height: BOX, borderColor: GREY, borderWidth: 0.8, backgroundColor: FIELD_BG });
            else textField(fname, cx + 3, y - rowH + 4, cw - 6, rowH - 8);
            cx += cw;
          }
          y -= rowH;
        });
        y -= G.block;
        continue;
      }
      if (it0.kind === 'workout') {
        const maxSets = Math.max(...it0.rows.map(r => r.sets), 0);
        const setW = 62, setsW = maxSets * setW;
        const nameW = (contentW - setsW) * (maxSets ? 0.52 : 0.45), targetW = contentW - setsW - nameW;
        const rowLines = it0.rows.map(r => ({ name: wrap(pdfSafe(r.label), font, 9, nameW - 6), target: wrap(pdfSafe(r.target), font, 8.5, targetW - 6) }));
        const head = () => {
          need(16);
          text('Übung', M + 4, y - 9, 8);
          text('Ziel (kg x Wdh.)', M + nameW, y - 9, 8);
          for (let k = 0; k < maxSets; k++) text(`Satz ${k + 1}`, M + nameW + targetW + k * setW + 4, y - 9, 8);
          y -= 14;
        };
        const heights = rowLines.map(l => Math.max(G.workRow, Math.max(l.name.length, l.target.length) * 11 + 8));
        const total = heights.reduce((a, b) => a + b, 0);
        // einen Trainingstag möglichst nicht auf zwei Seiten verteilen
        if (total <= 260) need(14 + total);
        head();
        it0.rows.forEach((r, i) => {
          const h = heights[i];
          if (y - h < M + 20) { newPage(); head(); }
          if (i % 2 === 0) page.drawRectangle({ x: M, y: y - h, width: contentW, height: h, color: rgb(0.975, 0.98, 0.985) });
          rowLines[i].name.forEach((l, j) => text(l, M + 4, y - 13 - j * 11, 9, bold, INK));
          rowLines[i].target.forEach((l, j) => text(l, M + nameW, y - 13 - j * 11, 8.5, font, INK));
          for (let k = 0; k < r.sets; k++) textField(`${it0.name}_${it0.start + i}_${k}`, M + nameW + targetW + k * setW + 2, y - (Math.min(h, 26) + 18) / 2, setW - 6, 18);
          y -= h;
        });
        y -= G.block;
        continue;
      }
      if (it0.kind === 'consent') {
        const ct = wrap(pdfSafe(it0.text), font, 9, contentW - 20);
        need(ct.length * 12 + 60);
        const cb = form.createCheckBox(it0.name);
        cb.addToPage(page, { x: M, y: y - 12, width: BOX, height: BOX, borderColor: GREY, borderWidth: 0.8, backgroundColor: FIELD_BG });
        for (const l of ct) { text(l, M + 24, y - 7, 9, font, INK); y -= 12; }
        y -= 4;
        y -= 8;
        text('Datum (TT.MM.JJJJ)', M, y - 9, 8.5);
        text('Name (gilt als Unterschrift)', M + 170, y - 9, 8.5);
        textField(`${it0.name}_datum`, M, y - 32, 150, 18);
        textField(`${it0.name}_name`, M + 170, y - 32, contentW - 170, 18);
        y -= 46;
        continue;
      }
      if (it0.kind === 'checks') {
        const cols = it0.cols ?? 3;
        need(32 + Math.ceil(it0.options.length / cols) * 22);
        text(it0.label, M, y - 9, 8.5);
        let cx = M, cy = y - 26;
        const colW = contentW / cols;
        it0.options.forEach((o, i) => {
          if (i > 0 && i % cols === 0) { cx = M; cy -= 22; }
          form.createCheckBox(o.name).addToPage(page, { x: cx, y: cy - 4, width: BOX, height: BOX, borderColor: GREY, borderWidth: 0.8, backgroundColor: FIELD_BG });
          text(o.label, cx + BOX + 6, cy + 1, 9, font, INK);
          cx += colW;
        });
        y = cy - 20;
        continue;
      }
      if (it0.kind === 'radio') {
        need(G.radio);
        text(it0.label, M, y - 9, 8.5);
        // Einzelauswahl als einzelne Kästchen (Name__Wert): Auswahlkreise lassen sich in manchen Android-Ansichten nicht antippen
        let cx = M;
        for (const o of it0.options) {
          const lw = font.widthOfTextAtSize(pdfSafe(o.label), 9);
          if (cx + BOX + 6 + lw > A4.w - M) break;
          form.createCheckBox(`${it0.name}${CHOICE_SEP}${o.value}`).addToPage(page, { x: cx, y: y - G.radio + 10, width: BOX, height: BOX, borderColor: GREY, borderWidth: 0.8, backgroundColor: FIELD_BG });
          text(o.label, cx + BOX + 6, y - G.radio + 15, 9, font, INK);
          cx += BOX + 6 + lw + 16;
        }
        y -= G.radio;
        continue;
      }
      // Textfelder nebeneinander (Raster aus 4 Spalten)
      const items = row as Extract<Item, { kind: 'text' }>[];
      const rowH = Math.max(...items.map(it => 32 + (lines(it) - 1) * 12));
      need(rowH + G.textGap);
      const gap = 10;
      const colW = (contentW - 3 * gap) / 4;
      let x = M;
      for (const it of items) {
        const span = Math.min(4, it.w ?? 1);
        const fieldW = span * colW + (span - 1) * gap;
        text(it.label, x, y - 9, 8.5);
        const h = 18 + (lines(it) - 1) * 12;
        const unitW = it.unit ? font.widthOfTextAtSize(it.unit, 9) + 6 : 0;
        textField(it.name, x, y - 14 - h, fieldW - unitW, h, lines(it) > 1, it.value);
        if (it.unit) text(it.unit, x + fieldW - unitW + 4, y - 14 - h + 5, 9);
        x += fieldW + gap;
      }
      y -= rowH + G.textGap;
    }
  }
  if (opts.outro) { need(20); text(opts.outro, M, y - 8, 9, bold, BRAND); y -= 14; }

  const pages = pdf.getPages();
  pages.forEach((pg, i) => pg.drawText(`Seite ${i + 1} von ${pages.length}`, { x: A4.w - M - 60, y: 22, size: 8, font, color: GREY }));
  for (const pg of pdf.getPages()) pg.drawRectangle({ x: 0, y: A4.h - 8, width: A4.w, height: 8, color: BRAND });
  await completeFormResources(pdf, font);
  return { pdf, pages: pages.length, lastUsed: (A4.h - M - y) / (A4.h - 2 * M), breaks };

  /** ungefähre Höhe einer Zeile (für das Zusammenhalten von Überschrift und Inhalt) */
  function estimate(row?: Row): number {
    const it = row?.[0];
    if (!it) return 0;
    switch (it.kind) {
      case 'note': return 16;
      case 'para': return wrap(pdfSafe(it.copy ? `„${it.text}“` : it.text), font, 9, contentW - (it.copy ? 16 : 0)).length * 12 + Math.max(G.para, 4) + (it.copy ? 16 : 0);
      case 'tiles': return Math.ceil(it.tiles.length / 3) * 66;
      case 'info': return Math.ceil(it.pairs.length / (it.cols ?? 2)) * 18 + 14;
      case 'table': return 40 + it.rowLabels.length * G.tableRow;
      case 'workout': return 14 + it.rows.length * G.workRow;
      case 'consent': return 120;
      case 'checks': return 32 + Math.ceil(it.options.length / (it.cols ?? 3)) * 22;
      case 'radio': return G.radio;
      default: return Math.max(...(row as Extract<Item, { kind: 'text' }>[]).map(t => 32 + (lines(t) - 1) * 12)) + G.textGap;
    }
  }
}

/**
 * Formular-Ressourcen nach PDF-Standard ergänzen: Schriften im Formular-Verzeichnis (/DR) und
 * Häkchen-Schrift für Kästchen. pdf-lib lässt beides weg; Chrome und Firefox stört das nicht,
 * strengere Anzeigen (Apple, manche Handy-Apps) lassen Felder sonst teils nicht bearbeiten.
 */
async function completeFormResources(pdf: PDFDocument, font: PDFFont) {
  const form = pdf.getForm();
  const zadb = await pdf.embedFont(StandardFonts.ZapfDingbats);
  form.acroForm.dict.set(PDFName.of('DR'), pdf.context.obj({ Font: { Helv: font.ref, Helvetica: font.ref, ZaDb: zadb.ref } }));
  form.acroForm.dict.set(PDFName.of('DA'), PDFString.of('/Helv 0 Tf 0 g'));
  const btnDa = PDFString.of('/ZaDb 0 Tf 0 g');
  for (const f of form.getFields()) {
    if (!(f instanceof PDFCheckBox || f instanceof PDFRadioGroup)) continue;
    f.acroField.dict.set(PDFName.of('DA'), btnDa);
    for (const w of f.acroField.getWidgets()) w.dict.set(PDFName.of('DA'), btnDa);
  }
}

/** Neutrale Datei-Eigenschaften: keine Hersteller-Angabe mit Web-Adresse (pdf-lib trägt sonst seinen GitHub-Link ein) */
export function neutralMeta(pdf: PDFDocument) {
  pdf.setProducer('Coaching');
  pdf.setCreator('Coaching');
}

/** Trenner im Feldnamen bei Einzelauswahl als Kästchen */
export const CHOICE_SEP = '__';

/** Felder einer PDF auslesen (Name → Text bzw. gewählte Option bzw. 'ja' bei Häkchen) und die Stichwörter */
export async function readPdf(bytes: ArrayBuffer | Uint8Array): Promise<{ fields: Record<string, string>; keywords: string }> {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const fields: Record<string, string> = {};
  for (const f of pdf.getForm().getFields()) {
    const n = f.getName();
    if (f instanceof PDFTextField) { const v = f.getText()?.trim(); if (v) fields[n] = v; }
    else if (f instanceof PDFCheckBox) {
      if (!buttonValue(f)) continue;
      const i = n.indexOf(CHOICE_SEP);
      // Einzelauswahl aus Kästchen: erstes angekreuztes zählt
      if (i > 0) { const base = n.slice(0, i); if (!fields[base]) fields[base] = n.slice(i + CHOICE_SEP.length); }
      else fields[n] = 'ja';
    }
    else if (f instanceof PDFRadioGroup) { const v = buttonValue(f); if (v) fields[n] = v; }
  }
  return { fields, keywords: pdf.getKeywords() ?? '' };
}

/**
 * Felder einer erzeugten PDF füllen (Gegenstück zu readPdf): Text → Textfeld, 'ja' → Häkchen,
 * Einzelauswahl über Kästchen name__wert. Für das Browser-Formular, damit der Import unverändert bleibt.
 */
export async function fillPdf(bytes: Uint8Array, values: Record<string, string>): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(bytes);
  const form = pdf.getForm();
  for (const f of form.getFields()) {
    const n = f.getName();
    if (f instanceof PDFTextField) {
      const v = values[n]?.trim();
      if (v) f.setText(pdfSafe(v));
    } else if (f instanceof PDFCheckBox) {
      const i = n.indexOf(CHOICE_SEP);
      const on = i > 0 ? values[n.slice(0, i)] === n.slice(i + CHOICE_SEP.length) : values[n] === 'ja';
      if (on) f.check();
    }
  }
  neutralMeta(pdf);
  return pdf.save();
}

/** Text eines PDF-Objekts (Name, String oder Hex-String) ohne führenden Schrägstrich */
function pdfText(o: unknown): string | undefined {
  if (o instanceof PDFName) return o.decodeText().replace(/^\//, '');
  if (o instanceof PDFString || o instanceof PDFHexString) return o.decodeText();
  return undefined;
}

/**
 * Gewählter Wert eines Kästchens oder Auswahlkreises, egal mit welchem Programm ausgefüllt.
 * Chrome/Adobe speichern den Wert als Namen (/0, /Yes), Apple (iPhone, Mac-Vorschau) teils als Text („0“, „Yes“)
 * und manche Apps nur den Zustand des angeklickten Kreises. Bei Auswahlkreisen steht die Nummer der Option
 * (die Zustände heißen 0, 1, 2 …); sie wird über die Optionsliste (/Opt) in den eigentlichen Wert übersetzt.
 */
export function buttonValue(f: PDFCheckBox | PDFRadioGroup): string | undefined {
  const dict = f.acroField.dict;
  let v = pdfText(dict.lookup(PDFName.of('V')));
  if (!v || v === 'Off') {
    // nur der Zustand des Widgets gesetzt
    v = f.acroField.getWidgets().map(w => pdfText(w.dict.lookup(PDFName.of('AS')))).find(x => x && x !== 'Off');
  }
  if (!v || v === 'Off') return undefined;
  if (f instanceof PDFCheckBox) return v;
  const optArr = dict.lookup(PDFName.of('Opt'));
  const opts = optArr instanceof PDFArray ? optArr.asArray().map(o => pdfText(dict.context.lookup(o)) ?? '') : [];
  // Zustände der Kreise heißen 0, 1, 2 … (Nummer der Option); erst danach als Wert selbst lesen
  if (/^\d+$/.test(v) && Number(v) < opts.length) return opts[Number(v)];
  return v;
}

/** Zahl aus Freitext: „68,5“, „68.5“, „7.500“ (Tausenderpunkt), „ca. 2000 kcal“ */
export const num = (s?: string) => {
  if (!s) return undefined;
  let t = s.replace(/\s/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\D*\d{1,3}(\.\d{3})+\D*$/.test(t)) t = t.replace(/\./g, '');
  const m = t.match(/-?\d+(\.\d+)?/);
  return m ? Number(m[0]) : undefined;
};

const MONTHS = ['jan', 'feb', 'mär', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dez'];
const MONTHS_ALT: Record<string, number> = { mar: 3, maer: 3, oct: 10, dec: 12, may: 5 };

/**
 * Datum in üblichen Schreibweisen → JJJJ-MM-TT:
 * 17.12.2004, 17.12.04, 17/12/2004, 17-12-2004, 17 12 2004, 17122004, 2004-12-17, 2004/12/17,
 * „17. Dezember 2004“, „17 Dez. 04“
 */
export function parseDate(s?: string): string | undefined {
  if (!s) return undefined;
  const t = s.trim().toLowerCase().replace(/^(am|geb\.?|geboren( am)?)\s+/, '').replace(/\s+/g, ' ');
  const out = (y: number, mo: number, d: number) => {
    if (y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000;
    if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return undefined;
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCMonth() !== mo - 1) return undefined; // z. B. 31.02.
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (m) return out(Number(m[1]), Number(m[2]), Number(m[3]));
  m = t.match(/^(\d{1,2})\s*[./\- ]\s*(\d{1,2})\s*[./\- ]\s*(\d{2}|\d{4})$/);
  if (m) return out(Number(m[3]), Number(m[2]), Number(m[1]));
  m = t.match(/^(\d{2})(\d{2})(\d{4})$/);
  if (m) return out(Number(m[3]), Number(m[2]), Number(m[1]));
  // Monatsname: „17. Dezember 2004“, „17 dez. 04“
  m = t.match(/^(\d{1,2})\.?\s*([a-zäöü]+)\.?\s*(\d{2}|\d{4})$/);
  if (m) {
    const key = m[2].slice(0, 3);
    let mo = MONTHS.indexOf(key) + 1;
    if (!mo) mo = MONTHS_ALT[key] ?? MONTHS_ALT[m[2].slice(0, 4)] ?? 0;
    if (mo) return out(Number(m[3]), mo, Number(m[1]));
  }
  return undefined;
}
