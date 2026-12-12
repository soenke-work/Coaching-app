/**
 * Wochen-Bogen: oben die Ziele für die kommende Woche, darunter der Check-in zum Ausfüllen
 * (pro Tag Gewicht, Kalorien, Protein, Schritte, Training; dazu Schlaf, Hunger, Energie, Umfänge).
 * Der Klient füllt die PDF über die Woche aus und schickt sie zurück; die App liest sie lokal ein.
 */
import type { CheckInRecord } from '../data/types';
import { buildFormPdf, num, parseDate, readPdf, scale5, type Section } from './pdfForm';
import { readNumber, type NumberKind } from './parseInput';
import { parseSetText, type SetResult } from './training';
import { weekPrompt } from './trackPrompt';

export const CHECKIN_VERSION = 1;
export const CHECKIN_KEYWORD = `coaching-checkin-v${CHECKIN_VERSION}`;

export interface WeekGoals {
  phaseLabel: string;
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  steps?: number;
  sessions?: number;
  /** Tempo in % Körpergewicht pro Woche */
  ratePct: number;
  /** aktueller 7-Tage-Schnitt */
  weightKg?: number;
}

export interface WeekSheetInput {
  coachName?: string;
  logo?: string;
  clientId: string;
  clientName: string;
  /** Tag des nächsten Check-ins; die Tabelle umfasst die 7 Tage bis einschließlich diesem Tag */
  checkInDate: string;
  goals?: WeekGoals;
  note?: string;
  cycle?: boolean;
  /** Messwoche: Umfänge und Körperfett abfragen (Standard: ja) */
  measure?: boolean;
  /** Trainingsziele je Trainingstag */
  training?: { day: string; exercises: { exercise: string; target: string; sets: number }[] }[];
  /** Klient nutzt Hevy: Trainings-Tabelle nur optional */
  hevy?: boolean;
  /** im Browser-Formular ausgefüllt (andere Anleitung oben in der PDF) */
  online?: boolean;
}

/** Text ↔ base64url (für die Zuordnung der Trainingsfelder in den PDF-Stichwörtern) */
const toB64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)));

const WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];
const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * 864e5).toISOString().slice(0, 10);
export const de = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.`;
const deFull = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;
const n = (v: number, d = 0) => v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
const r10 = (v: number) => Math.round(v / 10) * 10;
const signed = (v: number, d: number) => `${v > 0 ? '+' : v < 0 ? '-' : '±'}${n(Math.abs(v), d)}`;

export function weekDays(checkInDate: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(checkInDate, i - 6));
}

const DAY_COLS = [
  { key: 'gewicht', label: 'Gewicht morgens (kg)', type: 'text', w: 1.1 },
  { key: 'kcal', label: 'Kalorien', type: 'text', w: 1 },
  { key: 'protein', label: 'Protein (g)', type: 'text', w: 0.9 },
  { key: 'fett', label: 'Fett (g)', type: 'text', w: 0.9 },
  { key: 'kh', label: 'Kohlenhydrate (g)', type: 'text', w: 0.9 },
  { key: 'training', label: 'Krafttraining gemacht', type: 'check', w: 0.75 },
] as const;

export function sheetSections(x: WeekSheetInput): Section[] {
  const days = weekDays(x.checkInDate);
  const out: Section[] = [];
  const g = x.goals;
  if (g) {
    const tiles: Extract<Section['rows'][number][number], { kind: 'tiles' }>['tiles'] = [
      { icon: 'flamme', label: 'Kalorien pro Tag', value: `${n(r10(g.kcal))} kcal` },
    ];
    if (g.steps) tiles.push({ icon: 'schritte', label: 'Schritte pro Tag', value: `mind. ${n(g.steps)}` });
    if (g.sessions) tiles.push({ icon: 'hantel', label: 'Krafttraining', value: `${n(g.sessions)}x pro Woche` });
    tiles.push(
      { label: 'Protein', value: `${n(g.proteinG)} g`, accent: 'protein' },
      { label: 'Fett', value: `${n(g.fatG)} g`, accent: 'fat' },
      { label: 'Kohlenhydrate', value: `${n(g.carbsG)} g`, accent: 'carbs' },
    );
    if (g.weightKg) {
      const kg = g.weightKg * g.ratePct / 100;
      tiles.push({ icon: 'trend', label: 'Gewicht Ziel-Tempo', value: `${signed(kg, 1)} kg/Woche`, sub: `${signed(g.ratePct, 1)} % pro Woche` });
      tiles.push({ icon: 'waage', label: 'Ø Gewicht nächste Woche', value: `ca. ${n(g.weightKg + kg, 1)} kg`, sub: 'Wochenschnitt' });
    } else tiles.push({ icon: 'trend', label: 'Gewicht Ziel-Tempo', value: `${signed(g.ratePct, 1)} % pro Woche` });
    const rows: Section['rows'] = [
      [{ kind: 'note', text: `Phase: ${g.phaseLabel}` }],
      [{ kind: 'tiles', tiles }],
    ];
    if (x.note?.trim()) rows.push([{ kind: 'note', text: 'Von mir für dich:' }], [{ kind: 'para', text: x.note.trim() }]);
    rows.push([{ kind: 'para', text: 'Das Gewicht schwankt von Tag zu Tag um 1 bis 2 kg (Wasser, Salz, Kohlenhydrate, Zyklus). Entscheidend ist der Wochenschnitt, nicht der einzelne Tag.' }]);
    out.push({ title: `Deine Ziele bis ${de(x.checkInDate)}`, rows });
  } else if (x.note?.trim()) {
    out.push({ title: 'Von mir für dich', rows: [[{ kind: 'para', text: x.note.trim() }]] });
  }
  out.push({
    title: 'Jeden Tag',
    rows: [
      [{ kind: 'para', text: 'Gewicht morgens nach dem Toilettengang, vor dem Essen. Gewicht und Essen schreibst du jeden Tag in deinen Tracking-Chat bei ChatGPT oder Claude (der Start-Text steht in deinem Fahrplan). Vor dem Check-in überträgst du die Werte hier, wie, steht unter der Tabelle.' }],
      [{ kind: 'table', name: 'tag', rowLabels: days.map(d => `${WD[new Date(d).getUTCDay()]} ${de(d)}`), cols: DAY_COLS.filter(c => !(x.hevy && c.key === 'training')).map(c => ({ ...c })) }],
      [{ kind: 'note', text: 'Vor dem Check-in diesen Satz in deinen Tracking-Chat kopieren und die Werte oben eintragen:' }],
      [{ kind: 'para', copy: true, text: weekPrompt(de(days[0]), de(days[6])) }],
      [{ kind: 'para', text: 'Im Chat so genau wie möglich: mit Mengen in Gramm, wenn du sie weißt (z. B. 150 g Reis gekocht, 200 g Hähnchenbrust, 1 EL Olivenöl). Unterwegs reicht eine gute Beschreibung, z. B. „mittelgroße Pizza Salami vom Italiener“, im Notfall ein Foto mit kurzer Beschreibung. Getränke, Soßen und Öl nicht vergessen. Start-Text nicht mehr da? Steht in deinem Fahrplan, oder frag mich.' }],
    ],
  });
  const week: Section['rows'] = [
    [{ kind: 'text', name: 'datum', label: 'Check-in am (TT.MM.JJJJ)', w: 2, value: deFull(x.checkInDate) }, { kind: 'text', name: 'schlaf', label: 'Schlaf pro Nacht (Ø)', unit: 'Std.', w: 2 }],
    [{ kind: 'text', name: 'schritte_woche', label: 'Ø Schritte pro Tag diese Woche (iPhone: App Health > Schritte > W · Android: Google Fit oder Samsung Health, Wochenansicht)', w: 4 }],
    [{ kind: 'radio', name: 'hunger', label: 'Hunger (1 = kaum, 5 = ständig)', options: scale5 }],
    [{ kind: 'radio', name: 'energie', label: 'Energie (1 = sehr müde, 5 = top)', options: scale5 }],
    [{ kind: 'radio', name: 'leistung', label: 'Training im Vergleich zur Vorwoche', options: [{ value: 'besser', label: 'Stärker' }, { value: 'gleich', label: 'Gleich' }, { value: 'schlechter', label: 'Schwächer' }] }],
  ];
  if (x.cycle) week.push([{ kind: 'radio', name: 'periode', label: 'Periode in dieser Woche gehabt?', options: [{ value: 'nein', label: 'Nein' }, { value: 'ja', label: 'Ja' }] }]);
  if (x.cycle) week.push([{ kind: 'radio', name: 'zyklus', label: 'Zyklus gerade', options: [
    { value: 'menstruation', label: 'Periode' }, { value: 'follikel', label: 'Nach der Periode' }, { value: 'eisprung', label: 'Eisprung' }, { value: 'luteal', label: '2. Hälfte (vor der Periode)' },
  ] }]);
  out.push({ title: 'Diese Woche', rows: week });
  if (x.training?.some(d => d.exercises.length)) {
    const rows: Section['rows'] = [[{ kind: 'para', text: x.hevy
      ? 'Deine Ziele für jeden Satz einzeln (kg x Wiederholungen). Du trackst mit Hevy: Aufwärmsätze dort als Aufwärmsatz markieren (Satznummer antippen und „W“ wählen). Schick mir vor dem Check-in deinen Hevy-Export (Profil > Einstellungen > Daten exportieren), eintragen musst du hier nichts. Jeder Satz nah ans Muskelversagen, aber sauber. Schaffst du ein Ziel nicht sauber, ist das okay: Trag in Hevy ein, was du sauber geschafft hast. Wiederholungen mit Schwung zählen nicht.'
      : 'Ziel für jeden Satz einzeln. Trag ein, was du geschafft hast, z. B. „32,5 x 7“ (kg x Wiederholungen); ohne Gewicht nur die Wiederholungen. Nur Arbeitssätze, kein Aufwärmen. Jeder Satz nah ans Muskelversagen, aber sauber. Schaffst du ein Ziel nicht sauber, ist das okay: Trag ein, was du sauber geschafft hast. Wiederholungen mit Schwung zählen nicht.' }]];
    let start = 0;
    for (const d of x.training) {
      if (!d.exercises.length) continue;
      rows.push([{ kind: 'note', text: d.day }]);
      rows.push([{ kind: 'workout', name: 'tr', start, rows: d.exercises.map(e => ({ label: e.exercise, target: e.target, sets: x.hevy ? 0 : Math.min(4, Math.max(1, e.sets)) })) }]);
      start += d.exercises.length;
    }
    out.push({ title: 'Training', rows });
  }
  if (x.measure === false) {
    out.push({ title: 'Wie lief die Woche?', rows: [[{ kind: 'text', name: 'notiz', label: 'Was lief gut, was war schwer? Fragen an mich?', w: 4, lines: 4 }]] });
    return out;
  }
  out.push({
    title: 'Messungen (alle 4 Wochen)',
    rows: [
      [{ kind: 'para', text: 'Diese Woche bitte messen: morgens nüchtern, entspannt stehen, Maßband waagerecht und immer an derselben Stelle. Taille: auf Höhe des Bauchnabels · Hüfte: breiteste Stelle am Po · Brust: auf Höhe der Brustwarzen · Hals: direkt unter dem Kehlkopf · Arm und Oberschenkel: dickste Stelle, entspannt, immer dieselbe Seite.' }],
      [{ kind: 'text', name: 'taille', label: 'Taille (Bauchnabel)', unit: 'cm' }, { kind: 'text', name: 'huefte', label: 'Hüfte', unit: 'cm' }, { kind: 'text', name: 'brust', label: 'Brust', unit: 'cm' }, { kind: 'text', name: 'hals', label: 'Hals', unit: 'cm' }],
      [{ kind: 'text', name: 'arm', label: 'Arm', unit: 'cm' }, { kind: 'text', name: 'oberschenkel', label: 'Oberschenkel', unit: 'cm' }, { kind: 'text', name: 'kfa', label: 'Körperfett', unit: '%' }],
      [{ kind: 'radio', name: 'kfa_methode', label: 'Körperfett gemessen mit', options: [
        { value: 'dexa', label: 'DEXA' }, { value: 'caliper', label: 'Caliper' }, { value: 'bia', label: 'Waage (BIA)' }, { value: 'visual', label: 'Geschätzt' },
      ] }],
    ],
  });
  out.push({ title: 'Wie lief die Woche?', rows: [[{ kind: 'text', name: 'notiz', label: 'Was lief gut, was war schwer? Fragen an mich?', w: 4, lines: 4 }]] });
  return out;
}

export function checkInFileName(clientName: string, checkInDate: string) {
  const safe = clientName.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'Klient';
  return `Wochen-Check-in_${safe}_${checkInDate}.pdf`;
}

export function generateCheckInPdf(x: WeekSheetInput): Promise<Uint8Array> {
  const kw = [CHECKIN_KEYWORD, `client:${x.clientId}`, `checkin:${x.checkInDate}`];
  const map = (x.training ?? []).flatMap(d => d.exercises.map(e => [d.day, e.exercise, Math.min(4, Math.max(1, e.sets))]));
  if (map.length && !x.hevy) kw.push(`tr:${toB64(JSON.stringify(map))}`);
  if (x.hevy) kw.push('hevy:1');
  if (x.goals) kw.push(`kcal:${Math.round(x.goals.kcal)}`, `protein:${Math.round(x.goals.proteinG)}`);
  return buildFormPdf({
    coachName: x.coachName,
    logo: x.logo,
    title: `Wochen-Check-in ${x.clientName.trim()}`.trim(),
    subject: `Coaching-Wochen-Check-in v${CHECKIN_VERSION}`,
    keywords: kw,
    intro: x.online ? `Woche ${de(weekDays(x.checkInDate)[0])} bis ${de(x.checkInDate)} Online ausgefüllt.` : `Woche ${de(weekDays(x.checkInDate)[0])} bis ${de(x.checkInDate)} Bitte direkt in der PDF ausfüllen, am besten jeden Tag kurz, und vor unserem Check-in an mich zurückschicken. Kästchen lassen sich nicht antippen? Dann ist der Schreibmodus an: unten auf das Symbol mit den drei Punkten und dem Stift tippen, um ihn auszuschalten, dann kannst du ankreuzen. Falls sich die PDF in WhatsApp gar nicht ausfüllen lässt: oben rechts auf Teilen tippen, „In Dateien sichern“ wählen, die Datei in der App „Dateien“ öffnen, dort ausfüllen und mir von dort zurückschicken. Am PC geht es mit Adobe Reader.`,
    sections: sheetSections(x),
    outro: x.online ? undefined : 'Danke! Bitte speichern und zurückschicken.',
  });
}

// ---------------------------------------------------------------------------
// Einlesen

export interface CheckInImport {
  clientId?: string;
  /** Felder für den Check-in (ohne id/clientId/updatedAt) */
  draft: Omit<CheckInRecord, 'id' | 'clientId' | 'updatedAt'>;
  /** eingetragene Trainingssätze je Tag + Übung */
  training: { day: string; exercise: string; sets: SetResult[] }[];
  warnings: string[];
  filled: number;
}

const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;

export function checkInFromFields(v: Record<string, string>, keywords = ''): CheckInImport {
  const warnings: string[] = [];
  const kw = (k: string) => keywords.match(new RegExp(`(?:^|\\s)${k}:(\\S+)`))?.[1];
  const clientId = kw('client');
  const targetKcal = num(kw('kcal')), targetProtein = num(kw('protein'));
  const date = parseDate(v.datum) ?? kw('checkin');
  if (v.datum && !parseDate(v.datum)) warnings.push(`Datum „${v.datum}“ nicht lesbar: Datum des Bogens genommen.`);
  const draft: CheckInImport['draft'] = { date: date ?? '' };

  /** Zahl in üblichen Schreibweisen lesen (siehe parseInput); Umrechnungen als Hinweis, Unplausibles weglassen */
  const val = (k: string, label: string, min: number, max: number, kind: NumberKind = 'zahl') => {
    const raw = v[k];
    const r = readNumber(raw, kind);
    if (r.unreadable) { warnings.push(`${label}: „${raw}“ nicht lesbar.`); return undefined; }
    if (r.value == null) return undefined;
    if (r.value < min || r.value > max) { warnings.push(`${label}: „${raw}“ wirkt unplausibel, weggelassen.`); return undefined; }
    if (r.note) warnings.push(`${label}: „${raw}“ ${r.note}.`);
    return r.value;
  };

  // Tage
  const weights: number[] = [], kcals: number[] = [], prots: number[] = [], fats: number[] = [], carbs: number[] = [], steps: number[] = [];
  let kcalTicks = 0, protTicks = 0, sessions = 0, dayInfo = false, kcalNoInfo = 0, protNoInfo = 0;
  for (let i = 0; i < 7; i++) {
    const f = (c: string) => `tag_${c}_${i}`;
    const day = `Tag ${i + 1}`;
    const w = val(f('gewicht'), `Gewicht ${day}`, 30, 300); if (w != null) weights.push(w);
    const k = val(f('kcal'), `Kalorien ${day}`, 300, 10000, 'kcal');
    if (k != null) kcals.push(k);
    else if (v[f('kcalok')] && targetKcal) { kcals.push(targetKcal); kcalTicks++; }
    else kcalNoInfo++;
    const p = val(f('protein'), `Protein ${day}`, 0, 600);
    if (p != null) prots.push(p);
    else if (v[f('proteinok')] && targetProtein) { prots.push(targetProtein); protTicks++; }
    else protNoInfo++;
    const fa = val(f('fett'), `Fett ${day}`, 0, 500); if (fa != null) fats.push(fa);
    const kh = val(f('kh'), `Kohlenhydrate ${day}`, 0, 1500); if (kh != null) carbs.push(kh);
    const s = val(f('schritte'), `Schritte ${day}`, 0, 100000, 'schritte'); if (s != null) steps.push(s);
    if (v[f('training')]) sessions++;
    if ([w, k, p, fa, kh, s].some(x => x != null) || ['kcalok', 'proteinok', 'training'].some(c => v[f(c)])) dayInfo = true;
  }
  if (weights.length) draft.dailyWeightsKg = weights;
  if (kcals.length) {
    draft.avgKcal = r10(avg(kcals));
    if (kcalTicks) warnings.push(`Kalorien: an ${kcalTicks} Tag${kcalTicks > 1 ? 'en' : ''} nur „Ziel eingehalten“ angehakt, dort mit dem Ziel (${n(targetKcal!)} kcal) gerechnet.`);
    if (kcalNoInfo) warnings.push(`Kalorien: an ${kcalNoInfo} Tag${kcalNoInfo > 1 ? 'en' : ''} keine Angabe. Ø nur aus ${kcals.length} Tagen, liegt real eher höher.`);
  }
  if (prots.length) {
    draft.avgProteinG = Math.round(avg(prots));
    if (protTicks) warnings.push(`Protein: an ${protTicks} Tag${protTicks > 1 ? 'en' : ''} nur abgehakt, dort mit dem Ziel (${n(targetProtein!)} g) gerechnet.`);
    if (protNoInfo && protNoInfo < 7) warnings.push(`Protein: an ${protNoInfo} Tag${protNoInfo > 1 ? 'en' : ''} keine Angabe. Ø nur aus ${prots.length} Tagen.`);
  }
  if (!targetKcal && Object.keys(v).some(k => /^tag_(kcalok|proteinok)_/.test(k))) warnings.push('Häkchen bei Kalorien/Protein ohne Ziel im Bogen: nicht verrechnet.');
  if (fats.length) draft.avgFatG = Math.round(avg(fats));
  if (carbs.length) draft.avgCarbsG = Math.round(avg(carbs));
  const weekSteps = val('schritte_woche', 'Ø Schritte', 0, 100000, 'schritte');
  if (weekSteps != null) draft.avgSteps = Math.round(weekSteps);
  else if (steps.length) draft.avgSteps = Math.round(avg(steps));
  // Hevy-Klient ohne Häkchen: Trainings kommen aus dem Hevy-Export, nicht als 0 zählen
  if (dayInfo && !(sessions === 0 && kw('hevy'))) draft.trainingSessions = sessions;
  if (weights.length && weights.length < 4) warnings.push(`Nur ${weights.length} Gewichtswert${weights.length > 1 ? 'e' : ''}: der Wochenschnitt ist unsicher.`);

  // Woche
  draft.sleepHours = val('schlaf', 'Schlaf', 2, 14, 'stunden');
  const h = num(v.hunger); if (h) draft.hunger = h;
  const e = num(v.energie); if (e) draft.energy = e;
  if (v.leistung === 'besser' || v.leistung === 'gleich' || v.leistung === 'schlechter') draft.performance = v.leistung;
  if (v.periode === 'ja' || v.periode === 'nein') draft.period = v.periode === 'ja';
  if (v.zyklus) draft.cyclePhase = v.zyklus as CheckInRecord['cyclePhase'];
  draft.waistCm = val('taille', 'Taille', 40, 200);
  draft.hipCm = val('huefte', 'Hüfte', 50, 200);
  draft.chestCm = val('brust', 'Brust', 50, 200);
  draft.neckCm = val('hals', 'Hals', 20, 70);
  draft.armCm = val('arm', 'Arm', 15, 70);
  draft.thighCm = val('oberschenkel', 'Oberschenkel', 30, 110);
  draft.bodyFatPct = val('kfa', 'Körperfett', 3, 60);
  if (draft.bodyFatPct != null) {
    if (v.kfa_methode) draft.bodyFatMethod = v.kfa_methode as CheckInRecord['bodyFatMethod'];
    else { draft.bodyFatMethod = 'visual'; warnings.push('Körperfett ohne Messmethode: als „geschätzt“ übernommen.'); }
  }
  if (v.notiz) draft.note = v.notiz;
  for (const k of Object.keys(draft) as (keyof typeof draft)[]) if (draft[k] === undefined) delete draft[k];

  // Training
  const training: CheckInImport['training'] = [];
  const trKw = kw('tr');
  if (trKw) {
    try {
      const map = JSON.parse(fromB64(trKw)) as [string, string, number][];
      map.forEach(([day, exercise, n], i) => {
        const sets: SetResult[] = [];
        for (let k = 0; k < n; k++) {
          const raw = v[`tr_${i}_${k}`];
          if (!raw) continue;
          const st = parseSetText(raw);
          if (!st || !st.reps || st.reps > 100 || (st.kg != null && st.kg > 500)) warnings.push(`Training ${exercise}, Satz ${k + 1}: „${raw}“ nicht lesbar.`);
          else sets.push(st);
        }
        if (sets.length) training.push({ day, exercise, sets });
      });
    } catch { warnings.push('Trainingsfelder konnten nicht zugeordnet werden.'); }
  }

  const filled = Object.keys(v).filter(k => k !== 'datum').length;
  return { clientId, draft, warnings, filled, training };
}

export async function parseCheckInPdf(bytes: ArrayBuffer | Uint8Array): Promise<CheckInImport> {
  const { fields, keywords } = await readPdf(bytes);
  return checkInFromFields(fields, keywords);
}

/** Welche Art Bogen ist das (aus den Stichwörtern der PDF)? */
export function pdfKind(keywords: string): 'checkin' | 'fragebogen' | 'unbekannt' {
  if (keywords.includes('coaching-checkin-')) return 'checkin';
  if (keywords.includes('coaching-fragebogen-')) return 'fragebogen';
  return 'unbekannt';
}
