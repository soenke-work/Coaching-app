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
    /**
     * Cut, g/kg FFM (Helms et al. 2014: 2,3–3,1). Untere Hälfte des Bereichs: Die Meta-Analyse von Morton 2018 findet ab ca. 1,6 g/kg (obere Grenze 2,2)
     * Körpergewicht kaum Zusatznutzen; mehr Protein bringt vor allem bei sehr Schlanken etwas (Zuschlag unten).
     */
    cutPerKgFfm: { harter_cut: 2.6, normaler_cut: 2.4, leichter_cut: 2.3 } as Partial<Record<PhaseId, number>>,
    cutMin: 2.3,
    cutMax: 3.1,
    /** Zuschlag bei niedrigem KFA (g/kg FFM) */
    leanBonus: [
      { maxBf: { m: 12, f: 20 }, bonus: 0.3 },
      { maxBf: { m: 15, f: 23 }, bonus: 0.15 },
    ],
    /** Cut ohne KFA: g/kg Referenzgewicht (Phillips & van Loon 2011: 1,8–2,7) */
    cutPerKgBwNoBf: { harter_cut: 2.2, normaler_cut: 2.0, leichter_cut: 1.8 } as Partial<Record<PhaseId, number>>,
    /** Erhalt/Aufbau g/kg Referenzgewicht (Morton et al. 2018: 1,6–2,2) */
    perKgBw: { erhalt: 1.8, rekomp: 2.2, lean_bulk: 2.0, bulk: 1.8 } as Partial<Record<PhaseId, number>>,
    /** Pro Mahlzeit g/kg (Schoenfeld & Aragon 2018: 0,4–0,55). Kein Maximum: auch 100 g auf einmal werden verwertet (Trommelen 2023). */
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

  /**
   * Trinkmenge (ohne Wasser aus dem Essen, das sind ca. 20 %). EFSA 2010: gesamt ca. 2,5 l (Männer) bzw. 2,0 l (Frauen) pro Tag,
   * davon ca. 80 % getrunken → ca. 30 ml/kg. Plus Schweißverlust beim Training [Praxis].
   */
  water: { mlPerKg: 30, mlPerTrainingHour: 500 },

  /**
   * Energieverfügbarkeit = (Kalorien − Trainingsverbrauch) ÷ fettfreie Masse. Unter ca. 30 kcal/kg FFM steigt das Risiko für
   * RED-S: Hormone, Periode, Knochen, Leistung (Loucks 2011; IOC-Konsens 2023, dort als Richtwert, nicht als harte Grenze).
   */
  energyAvailability: { low: 30 },
  /** Kalorien-Untergrenze ohne ärztliche Begleitung [Praxis]: darunter sind Nährstoffe schwer abzudecken */
  minKcal: { m: 1500, f: 1200 },

  /** Ziel-Planer: Muskelzunahme pro Monat in % KG (Aragon-Modell, Praxis-Heuristik) */
  muscleGainPctPerMonth: {
    anfaenger: { min: 1.0, max: 1.5 },
    fortgeschritten: { min: 0.5, max: 1.0 },
    erfahren: { min: 0.25, max: 0.5 },
  } as Record<Experience, { min: number; max: number }>,
  /** Faktor für Frauen (absolute Zunahme geringer, relative ähnlich: Roberts 2020, Refalo 2025) */
  femaleMuscleFactor: 0.75,
  /**
   * Muskelaufbau im Defizit/bei Erhalt als Anteil des Maximums (Heuristik).
   * Rekomposition: v. a. Anfänger, Wiedereinsteiger, höherer KFA, aber auch Trainierte (Barakat 2020).
   */
  muscleRateFactor: {
    rekomp: { anfaenger: 0.5, fortgeschritten: 0.25, erfahren: 0.1 },
    /** im Cut nur bei höherem KFA (siehe plan.cutMuscleMinBf) */
    cut: { anfaenger: 0.25, fortgeschritten: 0, erfahren: 0 },
  } as Record<'rekomp' | 'cut', Record<Experience, number>>,
  /** Rekomp: leichte Abnahme pro Woche in % KG */
  recompRatePct: 0.1,

  /** Ziel-Planer */
  plan: {
    /** Planungszeitraum, wenn das Ziel offen ist (Muskelaufbau ohne Zahl, Halten ohne Ziel-KFA): rollierend 12 Wochen */
    horizonWeeks: 12,
    /**
     * Hauptziel „Abnehmen + Muskeln aufbauen“: moderates Defizit, in dem Muskelaufbau noch möglich ist.
     * Murphy & Koehler 2022 (Meta-Analyse): ab ca. 500 kcal Defizit/Tag wird der Muskelaufbau deutlich gebremst.
     * Garthe 2011: Sportler mit 0,7 % KG/Woche nahmen Fett ab und Magermasse zu, mit 1,4 % nicht.
     * Muskelaufbau dabei als Anteil des Maximums [Modell]: Einsteiger/Wiedereinsteiger am meisten (Barakat 2020, Longland 2016).
     */
    formen: {
      maxDeficitKcal: 500,
      maxRatePct: 0.7,
      muscleFactor: { anfaenger: 0.4, fortgeschritten: 0.2, erfahren: 0.1 } as Record<Experience, number>,
      /** Zielgewicht erreicht, KFA noch nicht: höchstens so lange Rekomposition */
      maxRecompWeeks: 26,
    },
    /**
     * Hauptziel „Einfach besser aussehen“: die App wählt nach KFA [Praxis].
     * Über highBf erst abnehmen bis cutToBf, darüber bis athletisch (athleticBf) Abnehmen + Muskeln, darunter Lean Bulk.
     */
    aussehen: { highBf: { m: 18, f: 28 }, cutToBf: { m: 15, f: 25 } },
    /** Zielfigur in Alltagssprache → Ziel-KFA [Praxis]; „etwas schlanker“ = aktueller KFA − schlankerPts (höchstens bis „flacher Bauch“) */
    look: { flach: { m: 15, f: 24 }, bauchmuskeln: { m: 11, f: 20 }, schlankerPts: 4 },
    /** Ziel dauert länger: zusätzlich zeigen, was in so vielen Wochen realistisch ist (typische Coaching-Dauer 3–6 Monate) */
    realisticWeeks: 26,
    /** Aufbau bei KFA über dem Lean-Korridor ohne Cut vorneweg: so viele %-Punkte Spielraum über dem Start-KFA [Praxis] */
    highStartRoomPts: 3,
    /** längster simulierter Zeitraum */
    maxWeeks: 520,
    /**
     * Wie viel vom maximal möglichen Muskelaufbau ein Überschuss bringt:
     * Anteil = 1 − (1 − base) · e^(−Überschuss/tau). Anfänger profitieren länger von mehr Überschuss (Iraki 2019),
     * Trainierte kaum (Helms 2023: 5 % vs. 15 % Überschuss ohne klaren Unterschied bei den Muskeln). Heuristik.
     */
    surplusResponse: {
      anfaenger: { base: 0.5, tau: 250 },
      fortgeschritten: { base: 0.3, tau: 100 },
      erfahren: { base: 0.2, tau: 90 },
    } as Record<Experience, { base: number; tau: number }>,
    /** Energie für 1 kg neue Magermasse inkl. Aufbaukosten (kcal) */
    kcalPerKgLean: 2500,
    /** Überschuss-Stufen in kcal/Tag, die der Planer vergleicht */
    leanBulkSurplus: [150, 200, 250, 300],
    bulkSurplus: [350, 500],
    /** Höchster Überschuss bei „wenig Appetit“ bzw. „immer lean“ */
    smallSurplusMax: 200,
    /**
     * KFA-Korridore im Aufbau (Praxis-Faustregeln, nicht Studienwerte; KFA beeinflusst die Aufbaurate nicht):
     * Lean Bulk ca. 10–15 % (Männer) / 20–24 % (Frauen), Bulk bis 18 / 27 %. Frauen ≈ Männer + 9 %-Punkte.
     * Bei der Obergrenze Mini-Cut zurück auf die Untergrenze.
     */
    corridor: {
      lean: { ceiling: { m: 15, f: 24 }, floor: { m: 11, f: 21 } },
      leanStrict: { ceiling: { m: 13, f: 22 }, floor: { m: 10, f: 20 } },
      bulk: { ceiling: { m: 18, f: 27 }, floor: { m: 13, f: 23 } },
    },
    /**
     * Schnellstes muskelschonendes Defizit (Alpert 2005): ca. 69 kcal pro kg Fettmasse und Tag (31 kcal/lb).
     * Je mehr Fett, desto schneller geht es ohne Muskelverlust.
     */
    alpertKcalPerKgFat: 69,
    /**
     * Praktische Obergrenze im Cut in % KG/Woche je nach KFA: Helms 2014 empfiehlt 0,5–1 % für schlankere Sportler;
     * bei viel Körperfett ist schneller vertretbar (Ashtary-Larky 2020: kein Unterschied bei der Magermasse).
     */
    cutRateCaps: [
      { minBf: { m: 0, f: 0 }, rate: 1.0 },
      { minBf: { m: 25, f: 33 }, rate: 1.25 },
      { minBf: { m: 30, f: 38 }, rate: 1.5 },
    ],
    /** Obergrenze bei Essstörung in der Vorgeschichte, Schwangerschaft/Stillzeit, unter 18 */
    guardedCutRatePct: 0.7,
    /** Wunsch „Muskeln maximal erhalten“: Anteil des Alpert-Maximums */
    /** Anteil Magermasse am Verlust innerhalb des Alpert-Limits; darüber steigt er */
    leanLossBase: 0.1,
    leanLossPerExcess: 0.25,
    leanLossMax: 0.5,
    /** Im Cut Muskelaufbau nur bei KFA darüber (Anfänger/Wiedereinsteiger) */
    cutMuscleMinBf: { m: 20, f: 30 },
    /** „Abnehmen offen“: athletischer Ziel-KFA */
    athleticBf: { m: 12, f: 22 },
    /** Wunsch „Diet Breaks“: nach X Wochen Defizit Y Wochen Erhalt */
    dietBreak: { afterWeeks: 10, lengthWeeks: 1 },
    /** Gewichtung bei der Wahl: Wochen + fatWeight·kg Fettzunahme − muscleWeight·kg Muskeln (+ bulkPenaltyWeeks bei Bulk) */
    muscleWeight: 4,
    fatWeight: { normal: 1, lean: 2, tempo: 0 },
    bulkPenaltyWeeks: 4,
    /** Faktor für Kalorienbedarf bei anderem Gewicht: TDEE · (Gewicht/Startgewicht)^x */
    tdeeWeightExponent: 0.75,
  },

  /** Hinweis bei sehr niedrigem KFA */
  lowBf: { m: 8, f: 15 },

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

  /** Persönliches Schritt-Ziel [Praxis]: mindestens min; wer mehr macht, behält seinen Wert; darunter schrittweise steigern */
  stepGoal: { min: 10000, rampPerWeek: 1000, round: 500 },

  /** Rundung der Anzeige (Engine rechnet intern genau) */
  rounding: { kcal: 10 },
};

export type EngineConfig = typeof defaultConfig;
