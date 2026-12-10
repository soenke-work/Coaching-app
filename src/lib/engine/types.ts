export type Sex = 'm' | 'f';
export type BfMethod = 'dexa' | 'bia' | 'caliper' | 'navy' | 'visual';
export type JobActivity = 'sitzend' | 'teils_stehend' | 'koerperlich' | 'schwer';
export type Experience = 'anfaenger' | 'fortgeschritten' | 'erfahren';
export type Intensity = 'leicht' | 'mittel' | 'hart';
export type CardioType =
  | 'gehen_steigung' | 'radfahren' | 'laufen' | 'crosstrainer' | 'schwimmen' | 'hiit' | 'rudern' | 'sonstiges';
export type PhaseId =
  | 'harter_cut' | 'normaler_cut' | 'leichter_cut' | 'erhalt' | 'rekomp' | 'lean_bulk' | 'bulk';
export type TrackingQuality = 'genau' | 'geschaetzt' | 'nicht';

/** Ein Ergebnis-Wert mit kurzer Herleitung („warum dieser Wert"). */
export interface Explained {
  value: number;
  unit: string;
  label: string;
  why: string;
}

export interface CardioEntry {
  type: CardioType;
  minutesPerSession: number;
  sessionsPerWeek: number;
}

export interface ActivityInput {
  mode: 'detailliert' | 'pal';
  job: JobActivity;
  stepsPerDay: number;
  strength: { sessionsPerWeek: number; minutesPerSession: number; intensity: Intensity };
  cardio: CardioEntry[];
  /** Wenn die Schrittzahl das Cardio (Gehen/Laufen) bereits enthält: Cardio nicht doppelt zählen */
  stepsIncludeCardio?: boolean;
  pal?: number;
}

export interface SafetyInput {
  pregnantOrBreastfeeding?: boolean;
  eatingDisorderHistory?: boolean;
  medicalConditions?: string;
  weightAffectingMeds?: string;
}

export interface ClientInput {
  sex: Sex;
  birthDate: string; // ISO yyyy-mm-dd
  heightCm: number;
  weightKg: number;
  bodyFatPct?: number;
  bodyFatMethod?: BfMethod;
  circumferences?: { neckCm?: number; waistCm?: number; hipCm?: number };
  activity: ActivityInput;
  trainingYears: number;
  trainingDaysPossible?: number;
  minutesPerSession?: number;
  mealsPerDay?: number;
  currentIntake?: { kcal: number; weightStable: boolean; tracking: TrackingQuality };
  /** Wochen seit Beginn der aktuellen Diätphase (falls im Defizit) */
  weeksInDeficit?: number;
  safety?: SafetyInput;
}
