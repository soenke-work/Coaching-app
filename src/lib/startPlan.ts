/**
 * Start-Fahrplan für den Klienten: Ablauf des Coachings + Ziele bis zum ersten Check-in.
 * Bewusst ohne Formeln, Grundumsatz/Gesamtumsatz, Erhaltungskalorien und Prognose-Kurven.
 */
import { START_PROMPT } from './trackPrompt';
import type { GoalPlan, PlanSegment } from './engine';
import type { IconKind } from './pdfKit';

export interface StartPlanPhase { role: PlanSegment['role']; name: string; text: string; from: string; to: string; weeks: number; now: boolean }
export interface StartPlanRow { label: string; value: string; sub?: string }

export interface StartPlanContent {
  clientName: string;
  /** z. B. „−6 kg · in 6 Monaten“ */
  goalText?: string;
  /** Plan-Ende (ungefähr) */
  endDate?: string;
  totalWeeks?: number;
  phases: StartPlanPhase[];
  /** Ablauf-Punkte (Teil 1) */
  howTo: { icon: IconKind; title: string; text: string }[];
  /** Anleitung Tracking-Chat (ChatGPT/Claude): Schritte und Start-Text zum Kopieren */
  trackChat: { steps: string[]; prompt: string };
  /** Was der Klient braucht (Apps und Geräte) */
  needs: string[];
  /** Anleitung Training (Hevy oder Wochen-Bogen) */
  trackTraining: { title: string; steps: string[] };
  firstCheckIn: string;
  phaseName: string;
  /** Ziele bis zum ersten Check-in (Teil 2) */
  targets: StartPlanRow[];
  /** Grundregeln */
  basics: { icon: IconKind; text: string }[];
  /** Makros für die Verteilung */
  macros: { kcal: number; proteinG: number; fatG: number; carbsG: number; meals?: number };
  /** Schritt-Ziel je Woche bis zum Endziel (nur bei Steigerung) */
  stepRamp?: number[];
  note?: string;
}

export interface StartPlanInput {
  clientName: string;
  goalText?: string;
  plan?: GoalPlan;
  today: string;
  first: {
    role?: PlanSegment['role']; label: string;
    kcal: number; proteinG: number; fatG: number; carbsG: number;
    ratePct: number; weightKg: number;
    fiberG?: number; waterL?: [number, number]; meals?: number;
  };
  steps: { first: number; goal: number };
  sessions?: number;
  /** Wiederholungsbereich für Arbeitssätze, Standard 6–10 */
  reps?: [number, number];
  checkInDate: string;
  hevy: boolean;
  cycle: boolean;
  note?: string;
}

const WD = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * 864e5).toISOString().slice(0, 10);
const r10 = (x: number) => Math.round(x / 10) * 10;
const int = (x: number) => Math.round(x).toLocaleString('de-DE');
const dec = (x: number) => x.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Phasen-Namen und Erklärung in Klienten-Sprache */
export function phaseForClient(role: PlanSegment['role'] | undefined, label: string): { name: string; text: string } {
  if (label === 'Abschluss-Cut') return { name: 'Abschluss-Abnehmphase', text: 'Zum Schluss noch einmal Körperfett runter, damit das Ergebnis sichtbar wird.' };
  switch (role) {
    case 'cut': return { name: 'Abnehmphase', text: 'Leichtes Kaloriendefizit. Krafttraining und viel Protein sorgen dafür, dass vor allem Fett runtergeht und die Muskeln bleiben.' };
    case 'mini_cut': return { name: 'Kurze Abnehmphase', text: 'Ein paar Wochen etwas weniger essen, um Körperfett zwischendurch zu senken. Danach geht es mit dem Aufbau weiter.' };
    case 'diet_break': return { name: 'Diätpause', text: 'Etwas mehr essen, ohne zuzunehmen. Gibt Kopf und Körper eine Pause und macht die nächste Abnehmphase leichter.' };
    case 'aufbau': return { name: 'Aufbauphase', text: 'Leichter Kalorienüberschuss, damit aus dem Training neue Muskeln werden. Das Gewicht steigt langsam.' };
    case 'rekomp': return { name: 'Rekomposition', text: 'Etwa so viel essen, wie du verbrauchst: Fett runter und Muskeln rauf, das Gewicht bleibt ungefähr gleich.' };
    default: return { name: label, text: '' };
  }
}

export function buildStartPlan(x: StartPlanInput): StartPlanContent {
  const f = x.first;
  const phases: StartPlanPhase[] = (x.plan?.timeline ?? []).map((t, i) => ({
    role: t.role, ...phaseForClient(t.role, t.label),
    from: addDays(x.today, Math.round(t.startWeek * 7)), to: addDays(x.today, Math.round((t.startWeek + t.weeks) * 7)), weeks: t.weeks, now: i === 0,
  }));
  const day = WD[new Date(x.checkInDate + 'T00:00:00Z').getUTCDay()];
  const howTo: StartPlanContent['howTo'] = [
    { icon: 'kalender', title: 'Jede Woche Check-in', text: `Dein Check-in-Tag ist der ${day}. Du bekommst von mir jede Woche einen Wochen-Bogen als PDF. Darin stehen deine Ziele, und du trägst jeden Tag kurz deine Werte ein. Am ${day} schickst du ihn mir ausgefüllt zurück.` },
    { icon: 'waage', title: 'Jeden Morgen wiegen', text: 'Nach dem Aufstehen und der Toilette, vor dem Essen und Trinken, immer mit derselben Waage. Einzelne Tage schwanken um 1–2 kg (Wasser, Salz' + (x.cycle ? ', Zyklus' : '') + '). Das ist normal: Es zählt der Wochenschnitt.' },
    { icon: 'teller', title: 'Essen tracken mit ChatGPT oder Claude', text: 'Jeden Tag in einem eigenen Chat, den du für das ganze Coaching behältst. Wie du ihn einrichtest, steht auf der letzten Seite unter „So trackst du“.' },
    { icon: 'hantel', title: 'Training', text: x.hevy ? `${x.sessions ? `${x.sessions}× pro Woche Krafttraining. ` : ''}Jedes Training trägst du in der App Hevy ein, vor dem Check-in schickst du mir den Export. So sehe ich, wo du stärker wirst, und plane die nächsten Ziele. Wie genau, steht auf der letzten Seite.` : `${x.sessions ? `${x.sessions}× pro Woche Krafttraining. ` : ''}Im Wochen-Bogen hakst du deine Trainings ab und trägst Gewichte und Wiederholungen ein.` },
    { icon: 'massband', title: 'Alle 4 Wochen messen', text: 'Bauch, Hüfte und weitere Umfänge. Im Wochen-Bogen steht, wann es so weit ist. Die Maße zeigen Fortschritt oft früher als die Waage.' },
    { icon: 'anpassen', title: 'Ich passe an', text: 'Alle Werte sind Startwerte. Anhand deiner Check-ins passe ich Kalorien und Schritte an, du musst nichts selbst rechnen. Alle 12 Wochen bekommst du einen Bericht über deine Fortschritte.' },
  ];
  const kgWeek = f.ratePct / 100 * f.weightKg;
  const tempo = Math.abs(kgWeek) < 0.05 ? 'Gewicht ungefähr halten' : `ca. ${kgWeek > 0 ? '+' : '−'}${dec(Math.abs(kgWeek))} kg pro Woche`;
  const targets: StartPlanRow[] = [
    { label: 'Kalorien', value: `${int(r10(f.kcal))} kcal pro Tag`, sub: 'jeden Tag ungefähr gleich' },
    { label: 'Protein', value: `${int(f.proteinG)} g pro Tag`, sub: f.meals ? `z. B. ${f.meals} Mahlzeiten mit je ca. ${int(f.proteinG / f.meals)} g` : undefined },
    { label: 'Fett', value: `${int(f.fatG)} g pro Tag` },
    { label: 'Kohlenhydrate', value: `${int(f.carbsG)} g pro Tag` },
    { label: 'Schritte', value: `mind. ${int(x.steps.first)} pro Tag`, sub: x.steps.first < x.steps.goal ? `steigt jede Woche um 1.000 bis ${int(x.steps.goal)}` : undefined },
    ...(x.sessions ? [{ label: 'Krafttraining', value: `${x.sessions}× pro Woche` }] : []),
    { label: 'Gewicht', value: tempo, sub: 'im Wochenschnitt, nicht an einzelnen Tagen' },
  ];
  const basics: StartPlanContent['basics'] = [
    ...(f.fiberG ? [{ icon: 'blatt' as const, text: `Ballaststoffe: mind. ${int(f.fiberG)} g pro Tag (Gemüse, Obst, Vollkorn, Hülsenfrüchte). Sie machen satt.` }] : []),
    ...(f.waterL ? [{ icon: 'tropfen' as const, text: f.waterL[1] - f.waterL[0] >= 0.1 ? `Trinken: ca. ${dec(f.waterL[0])} Liter pro Tag, an Trainingstagen ca. ${dec(f.waterL[1])} Liter.` : `Trinken: ca. ${dec(f.waterL[0])} Liter pro Tag.` }] : []),
    { icon: 'mond', text: 'Schlaf: möglichst 7–9 Stunden. Wenig Schlaf macht hungrig und bremst den Fortschritt.' },
    { icon: 'kalender', text: 'Tipp: Stell dir einen täglichen Wecker, z. B. um 21 Uhr: Essen und Gewicht in deinen Tracking-Chat schreiben. Dauert 2 Minuten.' },
    { icon: 'herz', text: 'Ein Ausrutscher ist kein Problem: einfach eintragen und am nächsten Tag normal weitermachen.' },
    { icon: 'anpassen', text: 'Krank oder im Urlaub? Sag mir kurz Bescheid. Wiegen und Tracken so gut es geht weitermachen, ich passe den Plan an.' },
  ];
  const reps = x.reps ?? [6, 10];
  const stepRamp: number[] = [];
  for (let s = x.steps.first; x.steps.first < x.steps.goal && stepRamp.length < 12; s += 1000) { stepRamp.push(Math.min(s, x.steps.goal)); if (s >= x.steps.goal) break; }
  return {
    clientName: x.clientName, goalText: x.goalText,
    endDate: x.plan ? addDays(x.today, Math.round(x.plan.totalWeeks * 7)) : undefined, totalWeeks: x.plan?.totalWeeks,
    phases, howTo, trackChat: {
      steps: [
        'In ChatGPT oder Claude einen neuen Chat anlegen, z. B. „Mein Tracking“. Diesen Chat nutzt du für das ganze Coaching.',
        'Den Text unten einmal hineinkopieren und abschicken.',
        'Jeden Tag: Datum, Morgengewicht und was du gegessen und getrunken hast. So genau wie möglich: Gramm, wenn du sie weißt (150 g Reis gekocht, 1 EL Olivenöl). Unterwegs reicht eine gute Beschreibung (mittelgroße Pizza Salami vom Italiener), im Notfall ein Foto.',
        'Vor dem Check-in „Wochenübersicht“ schreiben (der genaue Satz steht im Wochen-Bogen) und die Werte in den Wochen-Bogen übertragen.',
        'Hält sich die KI irgendwann nicht mehr an das Format, schick den Text einfach noch einmal.',
      ],
      prompt: START_PROMPT,
    },
    needs: [
      'Smartphone mit Schrittzähler (iPhone: App Health · Android: Google Fit oder Samsung Health)',
      'ChatGPT oder Claude für deinen Tracking-Chat',
      ...(x.hevy ? ['Die App Hevy fürs Training (die kostenlose Version reicht)'] : []),
      'Digitale Körperwaage',
      'Maßband für die Umfänge alle 4 Wochen',
    ],
    trackTraining: {
      title: x.hevy ? 'Training: Hevy' : 'Training: Wochen-Bogen',
      steps: [
        ...(x.hevy ? [
          'Die App Hevy installieren und ein Konto anlegen.',
          'Jedes Training eintragen: jede Übung, jeden Satz mit Gewicht und Wiederholungen.',
          'Aufwärmsätze darfst du eintragen, markier sie aber: auf die Satznummer tippen und „W“ wählen.',
        ] : ['Jedes Training trägst du im Wochen-Bogen ein: Gewicht und Wiederholungen für jeden Satz, ohne Aufwärmsätze.']),
        `Erste Woche: Nimm pro Übung ein Gewicht, mit dem du mindestens ${reps[0]} und höchstens ${reps[1]} saubere Wiederholungen schaffst. Geh jeden Satz nah ans Muskelversagen: Die letzte Wiederholung schaffst du gerade noch sauber, eine weitere nicht mehr. Schaffst du mehr als ${reps[1]}, nimm beim nächsten Satz mehr Gewicht. Ab dem ersten Check-in stehen deine Ziele für jeden Satz im Wochen-Bogen.`,
        ...(x.hevy ? ['Vor jedem Check-in: Profil > Einstellungen > Daten exportieren > Workouts. Die Datei schickst du mir zusammen mit dem Wochen-Bogen.'] : []),
      ],
    },
    firstCheckIn: x.checkInDate, phaseName: phaseForClient(f.role, f.label).name, targets, basics, note: x.note?.trim() || undefined,
    macros: { kcal: f.kcal, proteinG: f.proteinG, fatG: f.fatG, carbsG: f.carbsG, meals: f.meals },
    stepRamp: stepRamp.length > 1 ? stepRamp : undefined,
  };
}
