/**
 * Eingaben aus ausgefüllten PDFs lesen, so wie Menschen sie üblicherweise schreiben:
 * „1,77 m“, „1m77“, „7k“, „1,5 h“, „90 min“, „7:30“, „4-5“, „2 Monate“, „seit 2020“, „keine“, „Mo-Fr“ …
 * Jede Umrechnung liefert einen Hinweis, damit der Coach sie prüfen kann.
 */
import { num } from './pdfForm';

export type NumberKind =
  | 'zahl'      // einfache Zahl (kg, cm, %)
  | 'anzahl'    // Anzahl; „keine“/„nie“ = 0
  | 'groesse'   // cm; „1,77“, „1,77 m“, „1m77“ → 177
  | 'schritte'  // „7k“, „7 Tsd.“, „7“ → 7000
  | 'kcal'      // „2k“, „2,2 Tsd.“ → 2000/2200
  | 'minuten'   // „1,5 h“, „1h30“, „1:30“, „90 min“ → Minuten
  | 'stunden'   // „7:30“, „7h30“, „450 min“ → Stunden
  | 'wochen'    // „2 Monate“, „1 Jahr“, „keine“ → Wochen
  | 'jahre'     // „6 Monate“, „seit 2020“, „keine“ → Jahre
  | 'monate';   // „1 Jahr“, „8 Wochen“ → Monate

export interface ReadNumber { value?: number; note?: string; unreadable?: boolean }

const UNKNOWN = /^(\?+|weiß nicht|weiss nicht|keine ahnung|k\.?\s?a\.?|unbekannt|-|–|—|\/)$/;
const ZERO = /^(keine?n?|nie|nichts|nein|null|noch nie|gar nicht?)$/;
const FILLER = /\b(ca|circa|zirka|etwa|ungefähr|ungefaehr|rund|so|ungef)\b\.?|~|≈|±/g;
const NUM = String.raw`(\d+(?:[.,]\d+)?)`;
const RANGE = new RegExp(`${NUM}\\s*(?:-|–|—|bis|/|zu)\\s*${NUM}`);
const de = (x: number) => x.toLocaleString('de-DE', { maximumFractionDigits: 1 });

/** Zahl in Freitext lesen und je nach Art umrechnen */
export function readNumber(raw: string | undefined, kind: NumberKind = 'zahl'): ReadNumber {
  if (!raw?.trim()) return {};
  const t = raw.trim().toLowerCase().replace(FILLER, ' ').replace(/\s+/g, ' ').trim();
  if (UNKNOWN.test(t)) return {};
  if (ZERO.test(t) && (kind === 'anzahl' || kind === 'wochen' || kind === 'jahre')) return { value: 0 };
  const notes: string[] = [];
  const thisYear = new Date().getFullYear();

  // Zeitangaben mit Stunden und Minuten: „1h30“, „1 Std. 30 Min.“, „1:30“
  const hm = t.match(/^(\d{1,2})\s*(?::|h|std\.?|stunden?)\s*(\d{1,2})\s*(?:min\.?|minuten)?$/);
  if (hm && (kind === 'minuten' || kind === 'stunden')) {
    const mins = Number(hm[1]) * 60 + Number(hm[2]);
    const value = kind === 'minuten' ? mins : Math.round((mins / 60) * 100) / 100;
    return { value, note: `als ${de(value)} ${kind === 'minuten' ? 'min' : 'Std.'} übernommen` };
  }
  // „1m77“
  const mcm = t.match(/^(\d)\s*m\s*(\d{1,2})$/);
  if (mcm && kind === 'groesse') {
    const value = Number(mcm[1]) * 100 + Number(mcm[2].padEnd(2, '0'));
    return { value, note: `als ${value} cm übernommen` };
  }
  // Jahre: „seit 2020“ oder nur eine Jahreszahl
  const since = t.match(/(?:seit|ab)?\s*((?:19|20)\d{2})\b/);
  if (kind === 'jahre' && since && Number(since[1]) <= thisYear && !/jahr(e|en)?\b/.test(t.replace(since[1], ''))) {
    const value = thisYear - Number(since[1]);
    return { value, note: `als ${de(value)} Jahre übernommen (seit ${since[1]})` };
  }

  // Grundzahl: Bereich als Mitte, sonst erste Zahl
  let x: number | undefined;
  const range = t.match(RANGE);
  if (range) {
    const a = num(range[1]), b = num(range[2]);
    if (a != null && b != null && b >= a) { x = (a + b) / 2; notes.push('Mitte'); }
  }
  if (x == null) x = num(t);
  if (x == null) return { unreadable: true };
  let value = x;

  const has = (re: RegExp) => re.test(t);
  switch (kind) {
    case 'groesse':
      if (value >= 1.2 && value <= 2.3) value = Math.round(value * 100);
      break;
    case 'schritte':
      if (has(/\d\s*(k|tsd\.?|tausend)\b/) || (value > 0 && value < 100)) value = Math.round(value * 1000);
      break;
    case 'kcal':
      if (has(/\d\s*(k|tsd\.?|tausend)\b/) || (value > 0 && value < 10)) value = Math.round(value * 1000);
      break;
    case 'minuten':
      if (has(/\d\s*(h|std\.?|stunden?)\b/) && !has(/min/)) value = Math.round(value * 60);
      break;
    case 'stunden':
      if (has(/\d\s*(min\.?|minuten)\b/) && !has(/\d\s*(h|std)/)) value = Math.round((value / 60) * 10) / 10;
      break;
    case 'wochen':
      if (has(/monat/)) value = Math.round(value * 4.35);
      else if (has(/jahr/)) value = Math.round(value * 52);
      break;
    case 'jahre':
      if (has(/monat/)) value = Math.round((value / 12) * 10) / 10;
      else if (has(/woche/)) value = Math.round((value / 52) * 10) / 10;
      break;
    case 'monate':
      if (has(/jahr/)) value = value * 12;
      else if (has(/woche/)) value = Math.round((value / 4.35) * 10) / 10;
      break;
  }
  const plain = num(raw);
  // eindeutige Schreibweisen („8k“, „90 min“, „1,77 m“) ohne Hinweis; geschätzte Umrechnungen und Bereiche mit Hinweis
  const explicit = (kind === 'schritte' || kind === 'kcal') ? has(/\d\s*(k|tsd\.?|tausend)\b/) : kind === 'groesse' ? has(/\d\s*m\b/) : false;
  const changed = (value !== plain && !explicit) || notes.length > 0;
  return { value, note: changed ? `als ${de(value)} übernommen${notes.length ? ` (${notes.join(', ')})` : ''}` : undefined };
}

const DAYS = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'];
const DAY_WORD = String.raw`\b(mo|di|mi|do|fr|sa|so)(?:ntag|nstag|ttwoch|nnerstag|eitag|mstag|nnabend|nntag)?\b\.?`;

/** Anzahl Wochentage aus „Di, Mi, Do“, „Mo-Fr“, „Mo bis Mi und Sa“, „täglich“, „Wochenende“; undefined, wenn keine Tage genannt */
export function countWeekdays(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const t = raw.toLowerCase();
  if (/\b(täglich|taeglich|jeden tag|jeden? tag|alle tage|7 tage die woche)\b/.test(t)) return 7;
  const set = new Set<string>();
  let rest = t;
  // Bereiche „Mo-Fr“, „Mo bis Fr“
  const rangeRe = new RegExp(`${DAY_WORD}\\s*(?:-|–|—|bis)\\s*${DAY_WORD}`, 'g');
  for (const m of t.matchAll(rangeRe)) {
    let i = DAYS.indexOf(m[1]);
    const j = DAYS.indexOf(m[2]);
    for (let k = 0; k < 7; k++) { set.add(DAYS[i]); if (i === j) break; i = (i + 1) % 7; }
    rest = rest.replace(m[0], ' ');
  }
  if (/wochenende/.test(rest)) { set.add('sa'); set.add('so'); }
  const singles = [...rest.matchAll(new RegExp(DAY_WORD, 'g'))].map(m => m[1]);
  // ein einzelnes „so“ oder „do“ in einem Satz ist kein Wochentag: nur bei mehreren Tagen oder kurzer Angabe
  if (set.size === 0 && singles.length === 1 && t.trim().length > 10) return undefined;
  singles.forEach(d => set.add(d));
  return set.size || undefined;
}
