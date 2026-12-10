/**
 * Zentrale Konfiguration aller Faktoren der Berechnungs-Engine.
 * Alle Werte sind Startwerte und später in den Einstellungen änderbar.
 * Quellen siehe Kommentare und Methodik-Seite.
 */
import type { CardioType, Experience, Intensity, PhaseId, BfMethod } from './types';

export interface PhaseConfig {
  id: PhaseId;
  label: string;
  /** Zielrate Gewichtsänderung in % Körpergewicht pro Woche (negativ = Abnahme). Nur für Cuts maßgeblich. */
  ratePctPerWeek: number;
  /** Überschuss/Defizit in % vom TDEE (nur für Erhalt/Rekomp/Aufbau). Je Erfahrungsstufe. */
  surplusPct?: Record<Experience, number>;
  /** Erwartete Zunahmerate % KG/Woche je Erfahrung (für Aufbau, zur Kontrolle über Check-ins) */
  expectedRatePct?: Record<Experience, number>;
  /** Fettanteil an den Kalorien */
  fatPctOfKcal: number;
  hint?: string;
}

export const defaultConfig = {
  /** Energiegehalt pro kg Gewichtsänderung (klassischer Richtwert, Wishnofsky 1958). Für Cut-Defizit und adaptiven TDEE. */
  kcalPerKg: 7700,

  /** Hall 2008: Energiegehalt von Fettmasse bzw. fettfreier Masse (kcal/kg) */
  kcalPerKgFat: 9440,
  kcalPerKgLean: 1816,

  /** Thermischer Effekt der Nahrung als Anteil am Gesamtumsatz */
  tef: 0.1,

  /** Erfahrungsstufen nach Jahren (nur Fallback ohne KFA) */
  experienceYears: { fortgeschritten: 1, erfahren: 3 },
  /**
   * Natürliches Limit über den normalisierten FFMI (Kouri et al. 1995: Männer ca. 25).
   * Frauen: kein harter Literaturwert; Harty et al. 2019: 97,5. Perzentile bei College-Athletinnen 23,9 → 22 als realistisches Limit.
   * Untrainierter Ausgangswert: Kyle et al. 2003, Normalbereich Männer 16,7–19,8, Frauen 14,6–16,8.
   */
  ffmi: {
    limit: { m: 25, f: 22 },
    untrained: { m: 18.5, f: 15.5 },
    /** Ab diesem Anteil des Potenzials (zwischen untrainiert und Limit) gilt die Stufe */
    levelThresholds: { fortgeschritten: 0.5, erfahren: 0.8 },
  },

  /** Genauigkeit der KFA-Messmethoden (typischer Fehler in %-Punkten) */
  bfMethodAccuracy: {
    dexa: { label: 'DEXA', errorPct: 2, grade: 'hoch' },
    caliper: { label: 'Caliper', errorPct: 3.5, grade: 'mittel' },
    navy: { label: 'Navy-Methode', errorPct: 3.5, grade: 'mittel' },
    bia: { label: 'BIA-Waage', errorPct: 5, grade: 'niedrig' },
    visual: { label: 'Visuelle Schätzung', errorPct: 5, grade: 'niedrig' },
  } as Record<BfMethod, { label: string; errorPct: number; grade: 'hoch' | 'mittel' | 'niedrig' }>,
  /** Methoden, bei denen der KFA für die BMR-Wahl (Cunningham) als ausreichend zuverlässig gilt */
  bfMethodsReliableForBmr: ['dexa', 'caliper', 'navy'] as BfMethod[],
  /** Methoden mit mittlerer Zuverlässigkeit: Mittelwert aus Cunningham und Mifflin */
  bfMethodsBlendForBmr: ['bia'] as BfMethod[],

  /** Alltagsbewegung ohne Schritte (Stehen, Haushalt, Zappeln), als Anteil am BMR. Pauschal für alle. */
  dailyLifeNeatFactor: 0.15,

  /** Netto-Energiekosten Gehen: kcal pro kg Körpergewicht pro km (über Ruheumsatz) */
  walkingNetKcalPerKgKm: 0.5,
  /** Schrittlänge als Anteil der Körpergröße */
  stepLengthFactor: 0.415,

  /** MET-Werte Krafttraining (Compendium of Physical Activities 2024) */
  strengthMet: { leicht: 3.5, mittel: 5.0, hart: 6.0 } as Record<Intensity, number>,
  /** Anteil der Einheit, der tatsächlich aktiv ist (Pausen zwischen Sätzen sind im MET schon enthalten) */
  cardioMet: {
    gehen_steigung: 6.0,
    radfahren: 7.0,
    laufen: 9.8,
    crosstrainer: 5.0,
    schwimmen: 6.0,
    hiit: 8.0,
    rudern: 7.0,
    sonstiges: 5.0,
  } as Record<CardioType, number>,

  /** Wenn eine genau getrackte Kalorienaufnahme bei stabilem Gewicht vorliegt: Gewichtung gegenüber Formel */
  intakeWeight: { genau: 1.0, geschaetzt: 0.5, nicht: 0 },

  phases: [
    { id: 'harter_cut', label: 'Harter Cut', ratePctPerWeek: -1.0, fatPctOfKcal: 0.2, hint: 'Max. 6–8 Wochen' },
    { id: 'normaler_cut', label: 'Normaler Cut', ratePctPerWeek: -0.7, fatPctOfKcal: 0.25 },
    { id: 'leichter_cut', label: 'Leichter Cut', ratePctPerWeek: -0.4, fatPctOfKcal: 0.25, hint: 'Gut bei schon niedrigem KFA' },
    { id: 'erhalt', label: 'Erhalt', ratePctPerWeek: 0, surplusPct: { anfaenger: 0, fortgeschritten: 0, erfahren: 0 }, fatPctOfKcal: 0.3 },
    {
      id: 'rekomp', label: 'Rekomposition', ratePctPerWeek: 0,
      surplusPct: { anfaenger: -0.05, fortgeschritten: -0.05, erfahren: -0.05 }, fatPctOfKcal: 0.27,
      hint: 'Vor allem für Anfänger, Wiedereinsteiger und höheren KFA',
    },
    {
      id: 'lean_bulk', label: 'Lean Bulk', ratePctPerWeek: 0.25,
      surplusPct: { anfaenger: 0.1, fortgeschritten: 0.075, erfahren: 0.05 },
      expectedRatePct: { anfaenger: 0.3, fortgeschritten: 0.25, erfahren: 0.15 },
      fatPctOfKcal: 0.25,
    },
    {
      id: 'bulk', label: 'Bulk', ratePctPerWeek: 0.5,
      surplusPct: { anfaenger: 0.2, fortgeschritten: 0.15, erfahren: 0.1 },
      expectedRatePct: { anfaenger: 0.5, fortgeschritten: 0.4, erfahren: 0.25 },
      fatPctOfKcal: 0.25, hint: 'Eher für Anfänger',
    },
  ] as PhaseConfig[],

  /** Harter Cut: erhöhte Rate erlaubt ab diesem KFA */
  hardCutHighRate: { ratePctPerWeek: -1.25, minBf: { m: 25, f: 33 } },

  protein: {
    /** Cut, g/kg FFM (Helms et al. 2014: 2,3–3,1) */
    cutPerKgFfm: { harter_cut: 2.8, normaler_cut: 2.6, leichter_cut: 2.4 } as Partial<Record<PhaseId, number>>,
    cutMin: 2.3,
    cutMax: 3.1,
    /** Zuschlag bei niedrigem KFA (g/kg FFM) */
    leanBonus: [
      { maxBf: { m: 12, f: 20 }, bonus: 0.3 },
      { maxBf: { m: 15, f: 23 }, bonus: 0.15 },
    ],
    /** Cut ohne KFA: g/kg Referenzgewicht (Phillips & van Loon 2011: 1,8–2,7) */
    cutPerKgBwNoBf: { harter_cut: 2.4, normaler_cut: 2.2, leichter_cut: 2.0 } as Partial<Record<PhaseId, number>>,
    /** Erhalt/Aufbau g/kg Referenzgewicht (Morton et al. 2018: 1,6–2,2) */
    perKgBw: { erhalt: 1.8, rekomp: 2.2, lean_bulk: 2.0, bulk: 1.8 } as Partial<Record<PhaseId, number>>,
    /** Pro Mahlzeit g/kg (Schoenfeld & Aragon 2018: 0,4–0,55) */
    perMealPerKg: { min: 0.4, max: 0.55 },
  },

  /** Ab diesem KFA wird Protein auf ein Referenzgewicht statt aufs Gesamtgewicht bezogen */
  highBf: { m: 25, f: 33 },
  /** Ziel-KFA für das Referenzgewicht */
  referenceBf: { m: 15, f: 25 },
  /** Ohne KFA: ab BMI > 30 Referenzgewicht bei BMI 25 */
  referenceBmi: { threshold: 30, target: 25 },

  fat: {
    /** Untergrenze g/kg Referenzgewicht (Praxis-Richtwert; Iraki et al. 2019: 0,5–1,5 g/kg) */
    minPerKg: { m: 0.6, f: 0.8 },
  },

  fiber: { perThousandKcal: 14, minPerDay: 30 },

  water: { mlPerKg: 35, mlPerTrainingHour: 500 },

  /** Ziel-Planer: Muskelzunahme pro Monat in % KG (Aragon-Modell, Praxis-Heuristik) */
  muscleGainPctPerMonth: {
    anfaenger: { min: 1.0, max: 1.5 },
    fortgeschritten: { min: 0.5, max: 1.0 },
    erfahren: { min: 0.25, max: 0.5 },
  } as Record<Experience, { min: number; max: number }>,
  /** Faktor für Frauen (absolute Zunahme geringer, relative ähnlich: Roberts 2020, Refalo 2025) */
  femaleMuscleFactor: 0.75,
  /** Anteil Magermasse am Gewichtsverlust im Cut (bei hohem Protein + Krafttraining) */
  leanLossFraction: 0.1,
  /**
   * Anteil der maximal möglichen Muskelzunahme je Phase und Erfahrung (Heuristik).
   * Lean Bulk: Anfänger profitieren noch etwas von mehr Überschuss (Iraki 2019), Trainierte kaum (Helms 2023).
   * Rekomp/Cut: Muskelaufbau im Defizit v. a. bei Anfängern/Wiedereinsteigern mit höherem KFA (Barakat 2020).
   */
  muscleRateFactor: {
    lean_bulk: { anfaenger: 0.85, fortgeschritten: 0.95, erfahren: 1 },
    bulk: { anfaenger: 1, fortgeschritten: 1, erfahren: 1 },
    rekomp: { anfaenger: 0.5, fortgeschritten: 0.25, erfahren: 0.1 },
    /** nur wenn KFA über „erst Cut“-Schwelle */
    cut: { anfaenger: 0.25, fortgeschritten: 0, erfahren: 0 },
  } as Record<'lean_bulk' | 'bulk' | 'rekomp' | 'cut', Record<Experience, number>>,
  /** Rekomp: leichte Abnahme pro Woche in % KG */
  recompRatePct: 0.1,
  /** Rekomp-Phase im Ziel-Planer höchstens so lange, danach Cut */
  maxRecompWeeks: 26,
  /** Planungshorizont für „so schnell wie möglich“ */
  maxPlanWeeks: 520,

  /** Ab diesem KFA zuerst Cut empfehlen */
  cutFirstBf: { m: 20, f: 30 },
  /** Ziel-KFA am Ende eines vorgeschalteten Cuts */
  cutFirstTargetBf: { m: 15, f: 24 },
  /** Im Aufbau: Mini-Cut auslösen, wenn KFA diesen Wert erreicht */
  bulkCeilingBf: { m: 18, f: 27 }, // Frauen ≈ Männer + 9 %-Punkte (essenzielles Fett ca. 3 vs. 12 %)
  miniCutWeeks: 4,
  /** Diet Break: nach X Wochen Defizit Y Wochen Erhalt */
  dietBreak: { afterWeeks: 10, lengthWeeks: 1 },
  maxHardCutWeeks: 8,

  /** Sicherheits-Grenzen */
  lowBf: { m: 8, f: 15 },
  hardCutMinBf: { m: 12, f: 20 },

  /** Adaptiver TDEE */
  adaptive: {
    minDays: 14,
    fullWeightDays: 28,
    windowWeeks: 4,
    waterPhaseDays: 14,
  },

  /** Anpassungsvorschläge */
  adjust: {
    /** Abweichung von der Zielrate (in %-Punkten KG/Woche), ab der angepasst wird */
    toleranceRatePct: 0.2,
    minWeeksOffTrack: 2,
    maxStepKcal: 250,
    roundTo: 25,
  },

  training: {
    setsPerMuscleWeek: {
      anfaenger: { min: 10, max: 12 },
      fortgeschritten: { min: 12, max: 16 },
      erfahren: { min: 14, max: 20 },
    } as Record<Experience, { min: number; max: number }>,
  },

  steps: {
    harter_cut: 11000, normaler_cut: 10000, leichter_cut: 9000,
    erhalt: 8000, rekomp: 9000, lean_bulk: 8000, bulk: 7000,
  } as Record<PhaseId, number>,

  /** Rundung der Anzeige (Engine rechnet intern genau) */
  rounding: { kcal: 10 },
};

export type EngineConfig = typeof defaultConfig;
