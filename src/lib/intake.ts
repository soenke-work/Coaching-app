/**
 * Fragebogen-PDF: ausfüllbares Formular für neue Klienten (erzeugen) und Einlesen der
 * ausgefüllten PDF in ein vorausgefülltes Klienten-Formular. Läuft komplett im Browser (pdf-lib),
 * es verlassen keine Daten das Gerät.
 */
import { PDFCheckBox, PDFDocument, PDFRadioGroup, PDFTextField, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { WISHES, type BfMethod, type CardioEntry, type CardioType } from './engine';
import type { ClientProfile, GoalDirection, GoalSettings } from '../data/types';

// ---------------------------------------------------------------------------
// Aufbau des Formulars (eine Quelle für Erzeugen und Einlesen)

type Opt = { value: string; label: string };
type Item =
  | { kind: 'text'; name: string; label: string; w?: number; unit?: string; lines?: number; hint?: string }
  | { kind: 'radio'; name: string; label: string; options: Opt[] }
  | { kind: 'checks'; label: string; options: { name: string; label: string }[] }
  | { kind: 'note'; text: string };
type Row = Item[];
interface Section { title: string; rows: Row[] }

const yesNo: Opt[] = [{ value: 'nein', label: 'Nein' }, { value: 'ja', label: 'Ja' }];

export const INTAKE_VERSION = 1;

function sections(): Section[] {
  return [
    {
      title: '1. Über dich',
      rows: [
        [{ kind: 'text', name: 'name', label: 'Vor- und Nachname', w: 2 }, { kind: 'text', name: 'geburtsdatum', label: 'Geburtsdatum (TT.MM.JJJJ)' }],
        [{ kind: 'radio', name: 'geschlecht', label: 'Geschlecht', options: [{ value: 'm', label: 'Männlich' }, { value: 'f', label: 'Weiblich' }] }],
        [{ kind: 'text', name: 'groesse', label: 'Größe', unit: 'cm' }, { kind: 'text', name: 'gewicht', label: 'Gewicht (morgens, nüchtern)', unit: 'kg', w: 2 }],
      ],
    },
    {
      title: '2. Körpermaße (optional)',
      rows: [
        [{ kind: 'text', name: 'kfa', label: 'Körperfett, falls bekannt', unit: '%', w: 2 }],
        [{ kind: 'radio', name: 'kfa_methode', label: 'Gemessen mit', options: [
          { value: 'dexa', label: 'DEXA' }, { value: 'caliper', label: 'Caliper' }, { value: 'bia', label: 'Waage (BIA)' }, { value: 'visual', label: 'Geschätzt' },
        ] }],
        [{ kind: 'text', name: 'hals', label: 'Hals', unit: 'cm' }, { kind: 'text', name: 'taille', label: 'Taille (Bauchnabel)', unit: 'cm' }, { kind: 'text', name: 'huefte', label: 'Hüfte', unit: 'cm' }],
      ],
    },
    {
      title: '3. Alltag & Bewegung',
      rows: [
        [{ kind: 'text', name: 'schritte', label: 'Schritte pro Tag (Ø, laut Handy)', w: 2 }],
        [{ kind: 'text', name: 'kraft_einheiten', label: 'Krafttraining pro Woche', unit: 'x', w: 2 }, { kind: 'text', name: 'kraft_minuten', label: 'Dauer pro Einheit', unit: 'min', w: 2 }],
        [{ kind: 'radio', name: 'kraft_intensitaet', label: 'Wie hart trainierst du?', options: [{ value: 'leicht', label: 'Locker' }, { value: 'mittel', label: 'Mittel' }, { value: 'hart', label: 'Sehr hart' }] }],
        [{ kind: 'note', text: 'Ausdauer / Cardio (z. B. Laufen, Rad, Crosstrainer, Schwimmen):' }],
        [{ kind: 'text', name: 'cardio1_art', label: 'Art', w: 2 }, { kind: 'text', name: 'cardio1_minuten', label: 'Minuten', unit: 'min' }, { kind: 'text', name: 'cardio1_proWoche', label: 'pro Woche', unit: 'x' }],
        [{ kind: 'text', name: 'cardio2_art', label: 'Art', w: 2 }, { kind: 'text', name: 'cardio2_minuten', label: 'Minuten', unit: 'min' }, { kind: 'text', name: 'cardio2_proWoche', label: 'pro Woche', unit: 'x' }],
      ],
    },
    {
      title: '4. Training',
      rows: [
        [{ kind: 'text', name: 'trainingsjahre', label: 'Jahre regelmäßiges Krafttraining', unit: 'Jahre', w: 2 }, { kind: 'text', name: 'trainingstage', label: 'Mögliche Trainingstage pro Woche', w: 2 }],
        [{ kind: 'text', name: 'einheit_minuten', label: 'Zeit pro Einheit möglich', unit: 'min', w: 2 }, { kind: 'text', name: 'trainingszeit', label: 'Tageszeit (z. B. abends)', w: 2 }],
        [{ kind: 'radio', name: 'equipment', label: 'Wo trainierst du?', options: [{ value: 'studio', label: 'Studio' }, { value: 'home', label: 'Zuhause' }, { value: 'beides', label: 'Beides' }] }],
        [{ kind: 'text', name: 'schwachstellen', label: 'Was möchtest du besonders verbessern?', w: 4 }],
        [{ kind: 'text', name: 'verletzungen', label: 'Verletzungen / Beschwerden', w: 4 }],
      ],
    },
    {
      title: '5. Ernährung',
      rows: [
        [{ kind: 'text', name: 'mahlzeiten', label: 'Mahlzeiten pro Tag' }, { kind: 'text', name: 'kcal_aktuell', label: 'Aktuell gegessen pro Tag, falls bekannt', unit: 'kcal', w: 2 }],
        [{ kind: 'radio', name: 'gewicht_stabil', label: 'Ist dein Gewicht damit gerade stabil?', options: yesNo }],
        [{ kind: 'radio', name: 'tracking', label: 'Trackst du dein Essen?', options: [{ value: 'genau', label: 'Ja, genau' }, { value: 'geschaetzt', label: 'Grob' }, { value: 'nicht', label: 'Nein' }] }],
        [{ kind: 'radio', name: 'ernaehrungsform', label: 'Ernährungsform', options: [{ value: 'omnivor', label: 'Alles' }, { value: 'vegetarisch', label: 'Vegetarisch' }, { value: 'vegan', label: 'Vegan' }] }],
        [{ kind: 'text', name: 'unvertraeglichkeiten', label: 'Allergien / Unverträglichkeiten', w: 4 }],
        [{ kind: 'text', name: 'abneigungen', label: 'Was isst du gar nicht gern?', w: 4 }],
        [{ kind: 'text', name: 'alkohol', label: 'Alkohol (wie oft, wie viel)', w: 4 }],
        [{ kind: 'text', name: 'diaet_wochen', label: 'Wochen schon in einer Diät (0 = keine)', unit: 'Wochen', w: 2 }],
      ],
    },
    {
      title: '6. Erholung (optional)',
      rows: [
        [{ kind: 'text', name: 'schlaf', label: 'Schlaf pro Nacht (Ø)', unit: 'Std.', w: 2 }],
        [{ kind: 'radio', name: 'stress', label: 'Stress im Alltag (1 = kaum, 5 = sehr hoch)', options: ['1', '2', '3', '4', '5'].map(v => ({ value: v, label: v })) }],
      ],
    },
    {
      title: '7. Gesundheit',
      rows: [
        [{ kind: 'text', name: 'vorerkrankungen', label: 'Vorerkrankungen (z. B. Diabetes, Schilddrüse, Herz)', w: 4, lines: 2 }],
        [{ kind: 'text', name: 'medikamente', label: 'Medikamente, die das Gewicht beeinflussen können', w: 4 }],
        [{ kind: 'radio', name: 'essstoerung', label: 'Hattest du schon einmal eine Essstörung?', options: yesNo }],
        [{ kind: 'radio', name: 'schwanger', label: 'Nur Frauen: Bist du schwanger oder stillst du?', options: yesNo }],
        [{ kind: 'text', name: 'hormone', label: 'Nur Frauen: Verhütung / Wechseljahre / Zyklus', w: 4 }],
      ],
    },
    {
      title: '8. Deine Ziele',
      rows: [
        [{ kind: 'checks', label: 'Was willst du erreichen? (mehrere möglich)', options: [
          { name: 'ziel_muskel', label: 'Muskeln aufbauen' }, { name: 'ziel_abnehmen', label: 'Abnehmen' }, { name: 'ziel_zunehmen', label: 'Zunehmen' },
        ] }],
        [{ kind: 'note', text: 'Wie viel? Leer lassen = so viel wie sinnvoll.' }],
        [{ kind: 'text', name: 'muskel_kg', label: 'Muskeln', unit: 'kg' }, { kind: 'text', name: 'abnehmen_kg', label: 'Abnehmen', unit: 'kg' }, { kind: 'text', name: 'ziel_kfa', label: 'oder bis Körperfett', unit: '%' }, { kind: 'text', name: 'zunehmen_kg', label: 'Zunehmen', unit: 'kg' }],
        [{ kind: 'radio', name: 'zeit', label: 'Bis wann?', options: [{ value: 'asap', label: 'So schnell wie sinnvoll' }, { value: 'monate', label: 'In ... Monaten' }, { value: 'datum', label: 'Bis Datum' }] }],
        [{ kind: 'text', name: 'monate', label: 'Monate' }, { kind: 'text', name: 'datum', label: 'Datum (TT.MM.JJJJ)' }, { kind: 'text', name: 'anlass', label: 'Anlass (z. B. Urlaub)', w: 2 }],
        [{ kind: 'checks', label: 'Was ist dir wichtig? (optional)', options: WISHES.map(w => ({ name: `wunsch_${w.id}`, label: w.label })) }],
        [{ kind: 'text', name: 'ende_kfa', label: 'Beim Aufbau: am Ende bei Körperfett', unit: '%', w: 2 }, { kind: 'text', name: 'ende_kg', label: 'oder am Ende bei Gewicht', unit: 'kg', w: 2 }],
        [{ kind: 'text', name: 'sonstiges', label: 'Sonst noch etwas, das ich wissen sollte?', w: 4, lines: 3 }],
      ],
    },
  ];
}

// ---------------------------------------------------------------------------
// Erzeugen

const A4 = { w: 595.28, h: 841.89 };
const M = 42; // Seitenrand
const BRAND = rgb(0.06, 0.46, 0.43);
const GREY = rgb(0.4, 0.45, 0.5);
const LINE = rgb(0.8, 0.84, 0.88);
const FIELD_BG = rgb(0.96, 0.98, 0.98);

export function consentText(coachName?: string) {
  const who = coachName?.trim() || 'mein Coach';
  return `Ich willige ausdrücklich ein, dass ${who} die in diesem Fragebogen angegebenen Daten, einschließlich Gesundheitsdaten (z. B. Körpermaße, Erkrankungen, Medikamente), zum Zweck meiner Ernährungs- und Trainingsbetreuung verarbeitet und speichert (Art. 9 Abs. 2 lit. a DSGVO). Die Daten werden nicht an Dritte weitergegeben. Die Einwilligung ist freiwillig und kann jederzeit mit Wirkung für die Zukunft widerrufen werden; meine Daten werden dann gelöscht.`;
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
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

export async function generateIntakePdf(opts: { coachName?: string } = {}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Fragebogen');
  pdf.setSubject(`Coaching-Fragebogen v${INTAKE_VERSION}`);
  pdf.setKeywords([`coaching-fragebogen-v${INTAKE_VERSION}`]);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const form = pdf.getForm();
  const contentW = A4.w - 2 * M;

  let page: PDFPage = pdf.addPage([A4.w, A4.h]);
  let y = A4.h - M;
  const newPage = () => { page = pdf.addPage([A4.w, A4.h]); y = A4.h - M; };
  const need = (h: number) => { if (y - h < M + 20) newPage(); };
  const text = (s: string, x: number, yy: number, size = 9, f = font, color = GREY) => page.drawText(s, { x, y: yy, size, font: f, color });

  // Kopf
  text(opts.coachName?.trim() || 'Coaching', M, y - 12, 10, bold, BRAND);
  text('Fragebogen für dein Coaching', M, y - 38, 20, bold, rgb(0.07, 0.09, 0.13));
  y -= 60;
  for (const l of wrap('Bitte direkt in der PDF ausfüllen (iPhone: Datei in „Dateien“ öffnen; Mac: Vorschau; PC: Adobe Reader), speichern und an mich zurückschicken. Felder, die du nicht weißt, einfach leer lassen. Kommazahlen gehen mit Komma oder Punkt.', font, 9, contentW)) { text(l, M, y, 9); y -= 12; }
  y -= 6;

  const textField = (name: string, x: number, yy: number, w: number, h: number, multiline = false) => {
    const tf = form.createTextField(name);
    if (multiline) tf.enableMultiline();
    tf.addToPage(page, { x, y: yy, width: w, height: h, font, borderColor: LINE, borderWidth: 0.8, backgroundColor: FIELD_BG });
    tf.setFontSize(multiline ? 9 : 10);
  };

  for (const sec of sections()) {
    need(60);
    y -= 10;
    text(sec.title, M, y - 12, 12, bold, BRAND);
    page.drawLine({ start: { x: M, y: y - 17 }, end: { x: A4.w - M, y: y - 17 }, thickness: 0.6, color: LINE });
    y -= 26;
    for (const row of sec.rows) {
      // Höhe der Zeile
      const rowH = Math.max(...row.map(it => it.kind === 'text' ? 30 + ((it.lines ?? 1) - 1) * 12 : it.kind === 'note' ? 14 : 30));
      const checksRows = row[0].kind === 'checks' ? Math.ceil(row[0].options.length / 3) : 0;
      need(rowH + checksRows * 16);
      if (row[0].kind === 'note') { text(row[0].text, M, y - 10, 9, bold); y -= 16; continue; }
      if (row[0].kind === 'checks') {
        const it = row[0];
        text(it.label, M, y - 9, 8.5);
        let cx = M, cy = y - 26;
        const colW = contentW / 3;
        it.options.forEach((o, i) => {
          if (i > 0 && i % 3 === 0) { cx = M; cy -= 16; }
          const cb = form.createCheckBox(o.name);
          cb.addToPage(page, { x: cx, y: cy - 1, width: 11, height: 11, borderColor: GREY, borderWidth: 0.8, backgroundColor: FIELD_BG });
          text(o.label, cx + 16, cy + 1, 9, font, rgb(0.15, 0.18, 0.22));
          cx += colW;
        });
        y = cy - 18;
        continue;
      }
      if (row[0].kind === 'radio') {
        const it = row[0];
        text(it.label, M, y - 9, 8.5);
        const rg = form.createRadioGroup(it.name);
        let cx = M;
        for (const o of it.options) {
          const lw = font.widthOfTextAtSize(o.label, 9);
          if (cx + 16 + lw > A4.w - M) break;
          rg.addOptionToPage(o.value, page, { x: cx, y: y - 27, width: 11, height: 11, borderColor: GREY, borderWidth: 0.8, backgroundColor: FIELD_BG });
          text(o.label, cx + 16, y - 25, 9, font, rgb(0.15, 0.18, 0.22));
          cx += 16 + lw + 18;
        }
        y -= 36;
        continue;
      }
      // Textfelder nebeneinander (Raster aus 4 Spalten, w = Anzahl Spalten)
      const items = row as Extract<Item, { kind: 'text' }>[];
      const gap = 10;
      const colW = (contentW - 3 * gap) / 4;
      let x = M;
      for (const it of items) {
        const span = Math.min(4, it.w ?? 1);
        const fieldW = span * colW + (span - 1) * gap;
        text(it.label, x, y - 9, 8.5);
        const h = 16 + ((it.lines ?? 1) - 1) * 12;
        const unitW = it.unit ? font.widthOfTextAtSize(it.unit, 9) + 6 : 0;
        textField(it.name, x, y - 14 - h, fieldW - unitW, h, (it.lines ?? 1) > 1);
        if (it.unit) text(it.unit, x + fieldW - unitW + 4, y - 14 - h + 4, 9);
        x += fieldW + gap;
      }
      y -= rowH + 6;
    }
  }

  // Einwilligung
  const ct = wrap(consentText(opts.coachName), font, 9, contentW - 20);
  need(ct.length * 12 + 90);
  y -= 10;
  text('9. Einwilligung', M, y - 12, 12, bold, BRAND);
  page.drawLine({ start: { x: M, y: y - 17 }, end: { x: A4.w - M, y: y - 17 }, thickness: 0.6, color: LINE });
  y -= 30;
  const cb = form.createCheckBox('einwilligung');
  cb.addToPage(page, { x: M, y: y - 9, width: 12, height: 12, borderColor: GREY, borderWidth: 0.8, backgroundColor: FIELD_BG });
  for (const l of ct) { text(l, M + 20, y - 7, 9, font, rgb(0.15, 0.18, 0.22)); y -= 12; }
  y -= 8;
  text('Datum (TT.MM.JJJJ)', M, y - 9, 8.5);
  text('Name (gilt als Unterschrift)', M + 170, y - 9, 8.5);
  textField('einwilligung_datum', M, y - 30, 150, 16);
  textField('einwilligung_name', M + 170, y - 30, contentW - 170, 16);
  y -= 44;
  text('Danke! Bitte die ausgefüllte PDF speichern und zurückschicken.', M, y - 8, 9, bold, BRAND);

  // Seitenzahlen
  const pages = pdf.getPages();
  pages.forEach((pg, i) => pg.drawText(`Seite ${i + 1} von ${pages.length}`, { x: A4.w - M - 60, y: 22, size: 8, font, color: GREY }));
  return pdf.save();
}

// ---------------------------------------------------------------------------
// Einlesen

export interface IntakeResult {
  name: string;
  consentDate?: string;
  profile: Partial<ClientProfile>;
  goal?: GoalSettings;
  /** Freitext für die Notizen des Klienten */
  notes?: string;
  /** Hinweise zum Import (nicht lesbare Werte usw.) */
  warnings: string[];
  /** Anzahl ausgefüllter Felder */
  filled: number;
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
/** TT.MM.JJJJ, T.M.JJ oder JJJJ-MM-TT → JJJJ-MM-TT */
export function parseDate(s?: string): string | undefined {
  if (!s) return undefined;
  const t = s.trim();
  let m = t.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = t.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})$/);
  if (!m) return undefined;
  let y = Number(m[3]);
  if (y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000;
  const d = Number(m[1]), mo = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return undefined;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}
function cardioType(s: string): CardioType {
  const t = s.toLowerCase();
  if (/lauf|jogg|run/.test(t)) return 'laufen';
  if (/rad|bike|ergo|spinning|cycl/.test(t)) return 'radfahren';
  if (/geh|walk|spazier|steig|wander/.test(t)) return 'gehen_steigung';
  if (/cross|ellip/.test(t)) return 'crosstrainer';
  if (/schwimm|swim/.test(t)) return 'schwimmen';
  if (/hiit|intervall|tabata/.test(t)) return 'hiit';
  if (/ruder|row/.test(t)) return 'rudern';
  return 'sonstiges';
}

/** Felder einer PDF auslesen (Name → Text bzw. gewählte Option bzw. 'ja' bei Häkchen) */
export async function readPdfFields(bytes: ArrayBuffer | Uint8Array): Promise<Record<string, string>> {
  const pdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
  const out: Record<string, string> = {};
  for (const f of pdf.getForm().getFields()) {
    const n = f.getName();
    if (f instanceof PDFTextField) { const v = f.getText()?.trim(); if (v) out[n] = v; }
    else if (f instanceof PDFCheckBox) { if (f.isChecked()) out[n] = 'ja'; }
    else if (f instanceof PDFRadioGroup) { const v = f.getSelected(); if (v) out[n] = v; }
  }
  return out;
}

export function intakeFromFields(v: Record<string, string>): IntakeResult {
  const warnings: string[] = [];
  const p: Partial<ClientProfile> = { activityMode: 'detailliert', cardio: [] };
  const n = (k: string, label: string, min: number, max: number) => {
    const x = num(v[k]);
    if (v[k] && x == null) warnings.push(`${label}: „${v[k]}“ nicht lesbar.`);
    else if (x != null && (x < min || x > max)) { warnings.push(`${label}: ${v[k]} wirkt unplausibel, bitte prüfen.`); return undefined; }
    return x;
  };
  if (v.geschlecht === 'm' || v.geschlecht === 'f') p.sex = v.geschlecht;
  const bd = parseDate(v.geburtsdatum);
  if (v.geburtsdatum && !bd) warnings.push(`Geburtsdatum „${v.geburtsdatum}“ nicht lesbar.`);
  if (bd) p.birthDate = bd;
  p.heightCm = n('groesse', 'Größe', 120, 230);
  p.weightKg = n('gewicht', 'Gewicht', 30, 300);
  p.bodyFatPct = n('kfa', 'Körperfett', 3, 60);
  if (p.bodyFatPct != null && v.kfa_methode) p.bodyFatMethod = v.kfa_methode as BfMethod;
  if (p.bodyFatPct != null && !p.bodyFatMethod) { p.bodyFatMethod = 'visual'; warnings.push('Körperfett ohne Messmethode: als „geschätzt“ übernommen.'); }
  p.neckCm = n('hals', 'Hals', 20, 70);
  p.waistCm = n('taille', 'Taille', 40, 200);
  p.hipCm = n('huefte', 'Hüfte', 50, 200);
  const steps = n('schritte', 'Schritte', 0, 60000);
  if (steps != null) p.stepsPerDay = Math.round(steps);
  const ke = n('kraft_einheiten', 'Krafttraining pro Woche', 0, 14);
  if (ke != null) p.strengthSessionsPerWeek = ke;
  const km = n('kraft_minuten', 'Dauer Krafttraining', 0, 240);
  if (km != null) p.strengthMinutes = km;
  if (v.kraft_intensitaet) p.strengthIntensity = v.kraft_intensitaet as ClientProfile['strengthIntensity'];
  const cardio: CardioEntry[] = [];
  for (const i of [1, 2]) {
    const art = v[`cardio${i}_art`];
    const min = num(v[`cardio${i}_minuten`]), wk = num(v[`cardio${i}_proWoche`]);
    if (art && min && wk) cardio.push({ type: cardioType(art), minutesPerSession: min, sessionsPerWeek: wk });
    else if (art || min || wk) warnings.push(`Cardio ${i} unvollständig (Art, Minuten und pro Woche nötig).`);
  }
  p.cardio = cardio;
  p.trainingYears = n('trainingsjahre', 'Trainingsjahre', 0, 60);
  p.trainingDaysPossible = n('trainingstage', 'Mögliche Trainingstage', 0, 7);
  p.minutesPerSession = n('einheit_minuten', 'Zeit pro Einheit', 0, 300);
  if (v.equipment) p.equipment = v.equipment as ClientProfile['equipment'];
  p.trainingTimeOfDay = v.trainingszeit;
  p.weakPoints = v.schwachstellen;
  p.injuries = v.verletzungen;
  p.mealsPerDay = n('mahlzeiten', 'Mahlzeiten', 1, 10);
  p.currentIntakeKcal = n('kcal_aktuell', 'Aktuelle Kalorien', 800, 8000);
  if (v.gewicht_stabil) p.weightStable = v.gewicht_stabil === 'ja';
  if (v.tracking) p.tracking = v.tracking as ClientProfile['tracking'];
  if (v.ernaehrungsform) p.dietForm = v.ernaehrungsform as ClientProfile['dietForm'];
  p.allergies = v.unvertraeglichkeiten;
  p.dislikes = v.abneigungen;
  p.alcohol = v.alkohol;
  p.weeksInDeficit = n('diaet_wochen', 'Wochen in Diät', 0, 520);
  p.sleepHours = n('schlaf', 'Schlaf', 2, 14);
  const st = num(v.stress);
  if (st != null) p.stress = st;
  p.medicalConditions = v.vorerkrankungen;
  p.weightAffectingMeds = v.medikamente;
  if (v.essstoerung) p.eatingDisorderHistory = v.essstoerung === 'ja';
  if (v.schwanger) p.pregnantOrBreastfeeding = v.schwanger === 'ja';
  if (p.sex === 'm') p.pregnantOrBreastfeeding = undefined;
  p.hormonalStatus = v.hormone;
  // leere Werte entfernen
  for (const k of Object.keys(p) as (keyof ClientProfile)[]) if (p[k] === undefined || p[k] === '') delete p[k];

  // Ziel
  const dirs: GoalDirection[] = [];
  if (v.ziel_muskel) dirs.push('muskel');
  if (v.ziel_abnehmen) dirs.push('abnehmen');
  if (v.ziel_zunehmen) {
    if (dirs.includes('abnehmen')) warnings.push('Abnehmen und Zunehmen gleichzeitig angekreuzt: Zunehmen weggelassen.');
    else dirs.push('zunehmen');
  }
  let goal: GoalSettings | undefined;
  if (dirs.length) {
    goal = { directions: dirs, mode: 'asap' };
    const mk = num(v.muskel_kg); if (dirs.includes('muskel') && mk) { goal.muscleMode = 'kg'; goal.muscleKg = mk; }
    const ak = num(v.abnehmen_kg), zk = num(v.ziel_kfa);
    if (dirs.includes('abnehmen')) {
      if (ak) { goal.lossMode = 'kg'; goal.lossKg = ak; } else if (zk) { goal.lossMode = 'kfa'; goal.targetBfPct = zk; }
    }
    const gk = num(v.zunehmen_kg); if (dirs.includes('zunehmen') && gk) { goal.gainMode = 'kg'; goal.gainKg = gk; }
    if (v.zeit === 'monate' && num(v.monate)) { goal.mode = 'monate'; goal.months = num(v.monate); }
    else if (v.zeit === 'datum' || (!v.zeit && v.datum)) {
      const d = parseDate(v.datum);
      if (d) { goal.mode = 'datum'; goal.eventDate = d; goal.eventName = v.anlass; } else if (v.datum) warnings.push(`Zieldatum „${v.datum}“ nicht lesbar.`);
    } else if (!v.zeit && num(v.monate)) { goal.mode = 'monate'; goal.months = num(v.monate); }
    const allowed = WISHES.filter(w => (w.for === 'aufbau' && (dirs.includes('muskel') || dirs.includes('zunehmen'))) || (w.for === 'abnehmen' && dirs.includes('abnehmen')));
    const wishes = allowed.filter(w => v[`wunsch_${w.id}`]).map(w => w.id);
    // sich ausschließende Wünsche: den zuerst genannten behalten
    const kept: typeof wishes = [];
    for (const w of wishes) {
      const def = WISHES.find(x => x.id === w)!;
      if (kept.some(k => def.excludes?.includes(k) || WISHES.find(x => x.id === k)?.excludes?.includes(w))) warnings.push(`Wunsch „${def.label}“ passt nicht zu einem anderen gewählten Wunsch: weggelassen.`);
      else kept.push(w);
    }
    if (kept.length) goal.wishes = kept;
    if (dirs.includes('muskel') || dirs.includes('zunehmen')) {
      const ek = num(v.ende_kfa), eg = num(v.ende_kg);
      if (ek) { goal.endMode = 'kfa'; goal.endBfPct = ek; } else if (eg) { goal.endMode = 'kg'; goal.endWeightKg = eg; }
    }
  }

  // Einwilligung
  let consentDate: string | undefined;
  if (v.einwilligung) {
    consentDate = parseDate(v.einwilligung_datum);
    if (!consentDate) warnings.push('Einwilligung angekreuzt, aber ohne lesbares Datum: bitte Datum eintragen.');
  } else warnings.push('Einwilligung (Art. 9 DSGVO) im Fragebogen nicht angekreuzt: vor dem Speichern einholen.');

  const notes = v.sonstiges ? `Aus dem Fragebogen: ${v.sonstiges}` : undefined;
  const filled = Object.keys(v).length;
  return { name: v.name ?? '', consentDate, profile: p, goal, notes, warnings, filled };
}

export async function parseIntakePdf(bytes: ArrayBuffer | Uint8Array): Promise<IntakeResult> {
  return intakeFromFields(await readPdfFields(bytes));
}
