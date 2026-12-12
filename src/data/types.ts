import type { BfMethod, CardioEntry, Intensity, PhaseId, SegmentRole, Sex, TrackingQuality, Wish } from '../lib/engine';

/** Gemeinsame Felder für Synchronisierung: zuletzt geändert + Löschmarker */
export interface SyncBase {
  id: string;
  updatedAt: number;
  deletedAt?: number;
}

export interface ClientProfile {
  sex: Sex;
  birthDate: string;
  heightCm: number;
  weightKg: number;
  bodyFatPct?: number;
  bodyFatMethod?: BfMethod;
  /** Tag, an dem der KFA im Profil zuletzt eingetragen wurde (zählt dann vor älteren Check-in-Werten) */
  bodyFatSetAt?: string;
  /** Ziel-Planer darf ohne KFA mit der groben BMI-Schätzung rechnen (ausdrücklich gewählt) */
  allowBfEstimate?: boolean;
  neckCm?: number;
  waistCm?: number;
  hipCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;

  activityMode: 'detailliert' | 'pal';
  pal?: number;
  stepsPerDay: number;
  strengthSessionsPerWeek: number;
  strengthMinutes: number;
  strengthIntensity: Intensity;
  cardio: CardioEntry[];
  stepsIncludeCardio?: boolean;
  /** Schritt-Ziel von Hand (leer = automatisch: mind. 10.000, wer mehr macht, behält seinen Wert) */
  stepGoal?: number;
  /** schrittweise steigern (+1.000 pro Woche), Standard an */
  stepRamp?: boolean;
  /** Training wird getrackt mit: Hevy oder im Wochen-Bogen (leer = automatisch an den eingelesenen Trainings erkennen) */
  trainingTracking?: 'hevy' | 'bogen';

  trainingYears: number;
  trainingDaysPossible?: number;
  minutesPerSession?: number;
  equipment?: 'studio' | 'home' | 'beides';
  weakPoints?: string;
  injuries?: string;

  sleepHours?: number;
  stress?: number;
  weeksInDeficit?: number;
  currentIntakeKcal?: number;
  /** manuell festgelegter TDEE (ersetzt den Formelwert als Startwert; Check-ins passen ihn weiter an) */
  tdeeManualKcal?: number;
  tdeeManualNote?: string;
  weightStable?: boolean;
  tracking?: TrackingQuality;
  dietForm?: 'omnivor' | 'vegetarisch' | 'vegan';
  dislikes?: string;
  allergies?: string;
  mealsPerDay?: number;
  trainingTimeOfDay?: string;
  alcohol?: string;
  cycleTracking?: boolean;
  hormonalStatus?: string;

  pregnantOrBreastfeeding?: boolean;
  eatingDisorderHistory?: boolean;
  medicalConditions?: string;
  weightAffectingMeds?: string;
}

export type GoalDirection = 'muskel' | 'abnehmen' | 'zunehmen';
/** Hauptziel: abnehmen (Muskeln halten), formen (Fett runter + Muskeln rauf), aufbau, halten (Rekomposition) */
export type MainGoal = 'abnehmen' | 'formen' | 'aufbau' | 'halten' | 'aussehen';
/** Häkchen des Kunden (mehrere möglich); daraus folgt das Hauptziel */
export type GoalWant = 'abnehmen' | 'muskeln' | 'halten' | 'aussehen';
export type GoalLook = 'schlanker' | 'flach' | 'bauchmuskeln' | 'straffer' | 'muskuloeser' | 'breiter' | 'po_beine';

/** Ziel: ein Hauptziel, optional Zielwerte, Zeit, Wünsche */
export interface GoalSettings {
  /** Häkchen (mehrere möglich); main wird daraus abgeleitet */
  wants?: GoalWant[];
  main?: MainGoal;
  /** Zielfigur in Alltagssprache (mehrere möglich) */
  looks?: GoalLook[];
  /** Zielgewicht (abnehmen: Ziel; formen: nicht darunter; aufbau: Zielgewicht beim Zunehmen) */
  targetWeightKg?: number;
  /** altes Format: Richtungen (werden beim Lesen in main übersetzt) */
  directions?: GoalDirection[];
  muscleMode?: 'offen' | 'kg';
  muscleKg?: number;
  lossMode?: 'offen' | 'kg' | 'kfa';
  lossKg?: number;
  targetBfPct?: number;
  gainMode?: 'offen' | 'kg';
  gainKg?: number;
  mode: 'monate' | 'datum' | 'asap';
  months?: number;
  eventDate?: string;
  eventName?: string;
  /** Endpunkt beim Aufbau: wie es kommt, bis KFA oder bis Gewicht (Abschluss-Cut) */
  endMode?: 'offen' | 'kfa' | 'kg';
  endBfPct?: number;
  endWeightKg?: number;
  wishes?: Wish[];
  /** vom Coach gewählter Weg (sonst Empfehlung) */
  strategy?: string;
  /** Start des Plans (erste aus dem Plan gestartete Phase): Zeiträume zählen ab hier */
  startedAt?: string;
  /** Stand beim Planstart: Ziele in kg zählen ab hier */
  startWeightKg?: number;
  startBfPct?: number;
  /** Plan beim Start (für Soll/Ist): [Woche, Gewicht] und Dauer; nur bei Ziel mit Zielwert */
  startSeries?: [number, number][];
  startTotalWeeks?: number;
  /** altes Format (vor Kombi-Zielen) */
  type?: 'muskel' | 'gewicht_zu' | 'gewicht_ab' | 'kfa';
  amountKg?: number;
}

export interface ClientRecord extends SyncBase {
  name: string;
  createdAt: number;
  consentDate?: string;
  profile: ClientProfile;
  goal?: GoalSettings;
  notes?: string;
  training?: TrainingSettings;
  /** Check-in-Rhythmus: alle 7 Tage ab diesem Datum (Standard: Tag des Anlegens) */
  checkInAnchor?: string;
  /** Check-in-Datum des zuletzt gesendeten Wochen-Bogens */
  sheetSentFor?: string;
  /** Start-Fahrplan zuletzt gesendet am */
  startPlanSentAt?: string;
  /** Ende des Quartals, für das zuletzt ein Quartalsbericht gesendet wurde */
  reportSentFor?: string;
  /** Coaching beendet am (für Löschfrist) */
  endedAt?: string;
}

/** Einstellungen fürs Krafttraining (Progression) */
export interface TrainingSettings {
  /** Wiederholungsbereich für die doppelte Progression, Standard 6–10 */
  repMin?: number;
  repMax?: number;
  /** abweichender Bereich je Übung (Name wie in Hevy) */
  exerciseReps?: Record<string, [number, number]>;
}

export type SetType = 'normal' | 'warmup' | 'dropset' | 'failure';
export interface WorkoutSet {
  exercise: string;
  /** Reihenfolge innerhalb der Übung, ab 0 */
  set: number;
  type: SetType;
  kg?: number;
  reps?: number;
}
/** Ein Training (z. B. aus dem Hevy-Export); id = clientId:key, damit doppeltes Einlesen nichts verdoppelt */
export interface WorkoutRecord extends SyncBase {
  clientId: string;
  /** eindeutig je Training, z. B. Startzeit + Name */
  key: string;
  /** Trainingstag (Name des Workouts, z. B. „Push“) */
  day: string;
  /** Start, lokale Zeit JJJJ-MM-TTTHH:MM */
  start: string;
  source: 'hevy' | 'bogen' | 'manuell';
  sets: WorkoutSet[];
}

export interface CheckInRecord extends SyncBase {
  clientId: string;
  date: string;
  weightKg?: number;
  dailyWeightsKg?: number[];
  bodyFatPct?: number;
  bodyFatMethod?: BfMethod;
  waistCm?: number;
  hipCm?: number;
  neckCm?: number;
  chestCm?: number;
  armCm?: number;
  thighCm?: number;
  avgKcal?: number;
  avgSteps?: number;
  /** Ø Protein pro Tag in der Woche */
  avgProteinG?: number;
  /** Ø Fett und Kohlenhydrate pro Tag (aus dem Wochen-Bogen, nur zur Info) */
  avgFatG?: number;
  avgCarbsG?: number;
  /** Krafttrainings-Einheiten in der Woche */
  trainingSessions?: number;
  performance?: 'besser' | 'gleich' | 'schlechter';
  sleepHours?: number;
  hunger?: number;
  energy?: number;
  cyclePhase?: 'menstruation' | 'follikel' | 'eisprung' | 'luteal' | '';
  /** Periode in dieser Woche gehabt (bei Zyklus-Tracking) */
  period?: boolean;
  note?: string;
}

export interface Adjustment {
  date: string;
  kcalChange: number;
  carbsChangeG: number;
  fatChangeG: number;
  reason: string;
}

export interface PhaseRecord extends SyncBase {
  clientId: string;
  phase: PhaseId;
  startDate: string;
  endDate?: string;
  startWeightKg?: number;
  startBfPct?: number;
  endWeightKg?: number;
  endBfPct?: number;
  /** Zielwerte beim Start (Snapshot), danach nur über Anpassungen verändert */
  kcal: number;
  proteinG: number;
  fatG: number;
  carbsG: number;
  targetRatePct: number;
  adjustments: Adjustment[];
  note?: string;
  /** aus dem Ziel-Plan gestartet: Rolle im Plan (für Phasenwechsel-Vorschläge) */
  planRole?: SegmentRole;
  planLabel?: string;
  /** Anteil Fett an der geplanten Gewichtsänderung (zum Schätzen des KFA ohne neue Messung) */
  planFatFrac?: number;
}

export interface SettingsRecord extends SyncBase {
  coachName?: string;
  /** Löschhinweis nach Coaching-Ende: 'verjaehrung' = Ende des 3. Kalenderjahres danach (Standard), sonst Monate */
  retention?: 'verjaehrung' | 'sofort' | 12 | 6;
  logoDataUrl?: string;
  /** Adresse des Klienten-Formulars (eigene Seite ohne Bezug zur App), für „Link senden“ */
  formUrl?: string;
  /** Abweichungen von der Standard-Config (nur geänderte Werte) */
  configOverrides?: Record<string, unknown>;
}

/** Nur lokal, wird nie synchronisiert */
export interface LocalSecret {
  id: 'sync';
  githubToken?: string;
  repo?: string;
  password?: string;
  lastSyncAt?: number;
  lastBackupAt?: number;
}
