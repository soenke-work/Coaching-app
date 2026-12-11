/**
 * Fragebogen-PDF: ausfüllbares Formular für neue Klienten (erzeugen) und Einlesen der
 * ausgefüllten PDF in ein vorausgefülltes Klienten-Formular. Läuft komplett im Browser (pdf-lib),
 * es verlassen keine Daten das Gerät.
 */
import { WISHES, type BfMethod, type CardioEntry, type CardioType } from './engine';
import type { ClientProfile, GoalDirection, GoalSettings } from '../data/types';
import { buildFormPdf, num, parseDate, readPdf, scale5, yesNo, type Section } from './pdfForm';

export { num, parseDate };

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
        [{ kind: 'radio', name: 'stress', label: 'Stress im Alltag (1 = kaum, 5 = sehr hoch)', options: scale5 }],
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

export const INTAKE_KEYWORD = `coaching-fragebogen-v${INTAKE_VERSION}`;

export function consentText(coachName?: string) {
  const who = coachName?.trim() || 'mein Coach';
  return `Ich willige ausdrücklich ein, dass ${who} die in diesem Fragebogen angegebenen Daten, einschließlich Gesundheitsdaten (z. B. Körpermaße, Erkrankungen, Medikamente), zum Zweck meiner Ernährungs- und Trainingsbetreuung verarbeitet und speichert (Art. 9 Abs. 2 lit. a DSGVO). Die Daten werden nicht an Dritte weitergegeben. Die Einwilligung ist freiwillig und kann jederzeit mit Wirkung für die Zukunft widerrufen werden; meine Daten werden dann gelöscht.`;
}

export function generateIntakePdf(opts: { coachName?: string } = {}): Promise<Uint8Array> {
  return buildFormPdf({
    coachName: opts.coachName,
    title: 'Fragebogen für dein Coaching',
    subject: `Coaching-Fragebogen v${INTAKE_VERSION}`,
    keywords: [INTAKE_KEYWORD],
    intro: 'Bitte direkt in der PDF ausfüllen (iPhone: Datei in „Dateien“ öffnen; Mac: Vorschau; PC: Adobe Reader), speichern und an mich zurückschicken. Felder, die du nicht weißt, einfach leer lassen. Kommazahlen gehen mit Komma oder Punkt.',
    sections: [...sections(), { title: '9. Einwilligung', rows: [[{ kind: 'consent', name: 'einwilligung', text: consentText(opts.coachName) }]] }],
    outro: 'Danke! Bitte die ausgefüllte PDF speichern und zurückschicken.',
  });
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
  return (await readPdf(bytes)).fields;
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
