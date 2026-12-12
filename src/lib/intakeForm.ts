/**
 * Fragebogen: Fragen und PDF-Erzeugung. Ohne Rechenlogik der App, damit das Klienten-Formular
 * (eigener Build) nur das hier braucht. Einlesen: intake.ts.
 */
import { LOOKS } from './engine/looks';
import { buildFormPdf, scale5, yesNo, type Section } from './pdfForm';

export const INTAKE_VERSION = 1;

export function intakeSections(): Section[] {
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
        [{ kind: 'checks', label: 'Was willst du erreichen? (mehrere möglich)', cols: 2, options: [
          { name: 'ziel_aussehen', label: 'Einfach besser aussehen' }, { name: 'ziel_abnehmen', label: 'Abnehmen' },
          { name: 'ziel_muskel', label: 'Muskeln aufbauen' }, { name: 'ziel_halten', label: 'Gewicht halten' },
        ] }],
        [{ kind: 'note', text: 'Alles Weitere ist freiwillig. Leer lassen ist völlig okay.' }],
        [{ kind: 'checks', label: 'Wie möchtest du aussehen? (mehrere möglich)', cols: 2, options: [
          ...LOOKS.map(l => ({ name: `figur_${l.id}`, label: l.label })), { name: 'figur_egal', label: 'Weiß nicht' },
        ] }],
        [{ kind: 'text', name: 'zielgewicht', label: 'Wunschgewicht', unit: 'kg' }, { kind: 'text', name: 'ziel_kfa', label: 'Ziel-Körperfett (falls bekannt)', unit: '%' }, { kind: 'text', name: 'muskel_kg', label: 'Muskeln (falls Ziel)', unit: 'kg' }],
        [{ kind: 'radio', name: 'zeit', label: 'Wie viel Zeit hast du?', options: [{ value: 'asap', label: 'So schnell wie sinnvoll' }, { value: 'monate', label: 'In ... Monaten' }, { value: 'datum', label: 'Bis Datum' }] }],
        [{ kind: 'text', name: 'monate', label: 'Monate' }, { kind: 'text', name: 'datum', label: 'Datum (TT.MM.JJJJ)' }, { kind: 'text', name: 'anlass', label: 'Anlass (z. B. Sommer, Hochzeit)', w: 2 }],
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

/** online: im Browser-Formular ausgefüllt (andere Anleitung oben) */
export function generateIntakePdf(opts: { coachName?: string; logo?: string; online?: boolean } = {}): Promise<Uint8Array> {
  return buildFormPdf({
    logo: opts.logo,
    coachName: opts.coachName,
    title: 'Fragebogen für dein Coaching',
    subject: `Coaching-Fragebogen v${INTAKE_VERSION}`,
    keywords: [INTAKE_KEYWORD],
    intro: opts.online ? 'Online ausgefüllt.' : 'Bitte direkt in der PDF ausfüllen und an mich zurückschicken. Felder, die du nicht weißt, einfach leer lassen. Kommazahlen gehen mit Komma oder Punkt. Kästchen lassen sich nicht antippen? Dann ist der Schreibmodus an: unten auf das Symbol mit den drei Punkten und dem Stift tippen, um ihn auszuschalten, dann kannst du ankreuzen. Falls sich die PDF in WhatsApp gar nicht ausfüllen lässt: oben rechts auf Teilen tippen, „In Dateien sichern“ wählen, die Datei in der App „Dateien“ öffnen, dort ausfüllen und mir von dort zurückschicken. Am PC geht es mit Adobe Reader.',
    sections: [...intakeSections(), { title: '9. Einwilligung', rows: [[{ kind: 'consent', name: 'einwilligung', text: consentText(opts.coachName) }]] }],
    outro: opts.online ? undefined : 'Danke! Bitte die ausgefüllte PDF speichern und zurückschicken.',
  });
}

