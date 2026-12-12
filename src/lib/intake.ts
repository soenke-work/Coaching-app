/**
 * Fragebogen-PDF: ausfüllbares Formular für neue Klienten (erzeugen) und Einlesen der
 * ausgefüllten PDF in ein vorausgefülltes Klienten-Formular. Läuft komplett im Browser (pdf-lib),
 * es verlassen keine Daten das Gerät.
 */
import { LOOKS, type BfMethod, type CardioEntry, type CardioType } from './engine';
import type { ClientProfile, GoalLook, GoalSettings, GoalWant } from '../data/types';
import { num, parseDate, readPdf } from './pdfForm';
import { mainFromWants } from '../data/compute';
import { countWeekdays, readNumber, type NumberKind } from './parseInput';

export { num, parseDate };

export { INTAKE_VERSION, INTAKE_KEYWORD, intakeSections, consentText, generateIntakePdf } from './intakeForm';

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
  /** Zahl lesen (übliche Schreibweisen, siehe parseInput); Umrechnungen als Hinweis, Unplausibles bleibt leer */
  const n = (k: string, label: string, min: number, max: number, kind: NumberKind = 'zahl') => {
    const raw = v[k];
    const r = readNumber(raw, kind);
    if (r.unreadable) { warnings.push(`${label}: „${raw}“ nicht lesbar, Feld bleibt leer.`); return undefined; }
    if (r.value == null) return undefined;
    if (r.value < min || r.value > max) { warnings.push(`${label}: „${raw}“ wirkt unplausibel, Feld bleibt leer. Bitte prüfen.`); return undefined; }
    if (r.note) warnings.push(`${label}: „${raw}“ ${r.note}.`);
    return r.value;
  };
  if (v.geschlecht === 'm' || v.geschlecht === 'f') p.sex = v.geschlecht;
  const bd = parseDate(v.geburtsdatum);
  if (v.geburtsdatum && !bd) warnings.push(`Geburtsdatum „${v.geburtsdatum}“ nicht lesbar.`);
  if (bd) p.birthDate = bd;
  p.heightCm = n('groesse', 'Größe (cm)', 120, 230, 'groesse');
  p.weightKg = n('gewicht', 'Gewicht', 30, 300);
  p.bodyFatPct = n('kfa', 'Körperfett', 3, 60);
  if (p.bodyFatPct != null && v.kfa_methode) p.bodyFatMethod = v.kfa_methode as BfMethod;
  if (p.bodyFatPct != null && !p.bodyFatMethod) { p.bodyFatMethod = 'visual'; warnings.push('Körperfett ohne Messmethode: als „geschätzt“ übernommen.'); }
  p.neckCm = n('hals', 'Hals', 20, 70);
  p.waistCm = n('taille', 'Taille', 40, 200);
  p.hipCm = n('huefte', 'Hüfte', 50, 200);
  const steps = n('schritte', 'Schritte', 0, 60000, 'schritte');
  if (steps != null) p.stepsPerDay = Math.round(steps);
  const ke = n('kraft_einheiten', 'Krafttraining pro Woche', 0, 14, 'anzahl');
  if (ke != null) p.strengthSessionsPerWeek = ke;
  const km = n('kraft_minuten', 'Dauer Krafttraining', 0, 300, 'minuten');
  if (km != null) p.strengthMinutes = km;
  if (v.kraft_intensitaet) p.strengthIntensity = v.kraft_intensitaet as ClientProfile['strengthIntensity'];
  const cardio: CardioEntry[] = [];
  for (const i of [1, 2]) {
    const art = v[`cardio${i}_art`];
    const min = n(`cardio${i}_minuten`, `Cardio ${i} Minuten`, 1, 600, 'minuten'), wk = n(`cardio${i}_proWoche`, `Cardio ${i} pro Woche`, 0, 21, 'anzahl');
    if (art && min && wk) cardio.push({ type: cardioType(art), minutesPerSession: min, sessionsPerWeek: wk });
    else if (art || min || wk) warnings.push(`Cardio ${i} unvollständig (Art, Minuten und pro Woche nötig).`);
  }
  p.cardio = cardio;
  p.trainingYears = n('trainingsjahre', 'Trainingsjahre', 0, 60, 'jahre');
  // „Di, Mi, Do“, „Mo-Fr“, „täglich“ → Anzahl Tage
  const dayCount = readNumber(v.trainingstage).value == null || /[a-z]/i.test(v.trainingstage ?? '') ? countWeekdays(v.trainingstage) : undefined;
  if (dayCount != null) {
    p.trainingDaysPossible = dayCount;
    warnings.push(`Mögliche Trainingstage: „${v.trainingstage}“ als ${dayCount} ${dayCount === 1 ? 'Tag' : 'Tage'} übernommen.`);
  } else p.trainingDaysPossible = n('trainingstage', 'Mögliche Trainingstage', 0, 7, 'anzahl');
  p.minutesPerSession = n('einheit_minuten', 'Zeit pro Einheit', 0, 300, 'minuten');
  if (v.equipment) p.equipment = v.equipment as ClientProfile['equipment'];
  p.trainingTimeOfDay = v.trainingszeit;
  p.weakPoints = v.schwachstellen;
  p.injuries = v.verletzungen;
  p.mealsPerDay = n('mahlzeiten', 'Mahlzeiten', 1, 10, 'anzahl');
  p.currentIntakeKcal = n('kcal_aktuell', 'Aktuelle Kalorien', 800, 8000, 'kcal');
  if (v.gewicht_stabil) p.weightStable = v.gewicht_stabil === 'ja';
  if (v.tracking) p.tracking = v.tracking as ClientProfile['tracking'];
  if (v.ernaehrungsform) p.dietForm = v.ernaehrungsform as ClientProfile['dietForm'];
  p.allergies = v.unvertraeglichkeiten;
  p.dislikes = v.abneigungen;
  p.alcohol = v.alkohol;
  p.weeksInDeficit = n('diaet_wochen', 'Wochen in Diät', 0, 520, 'wochen');
  p.sleepHours = n('schlaf', 'Schlaf', 2, 14, 'stunden');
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

  // Ziel: Häkchen (mehrere möglich), Priorität setzt die App; ältere Bögen (Zunehmen, kg-Angaben, Ende bei) werden mitgelesen
  const wants: GoalWant[] = [];
  if (v.ziel_aussehen) wants.push('aussehen');
  if (v.ziel_abnehmen) wants.push('abnehmen');
  if (v.ziel_muskel) wants.push('muskeln');
  if (v.ziel_halten) wants.push('halten');
  if (v.ziel_zunehmen) {
    if (wants.includes('abnehmen')) warnings.push('Abnehmen und Zunehmen gleichzeitig angekreuzt: Zunehmen weggelassen.');
    else if (!wants.includes('muskeln')) wants.push('muskeln');
  }
  const anyGoal = wants.length || v.zielgewicht || v.ziel_kfa || LOOKS.some(l => v[`figur_${l.id}`]) || v.zeit || v.abnehmen_kg || v.muskel_kg;
  let goal: GoalSettings | undefined;
  if (anyGoal) {
    if (!wants.length) wants.push('aussehen');
    goal = { wants, main: mainFromWants(wants), mode: 'asap' };
    const w0 = p.weightKg;
    const zg = n('zielgewicht', 'Wunschgewicht', 30, 300), ak = n('abnehmen_kg', 'Ziel Abnehmen', 0.1, 150), gk = n('zunehmen_kg', 'Ziel Zunehmen', 0.1, 50);
    const tw = zg ?? (ak && w0 ? Math.round((w0 - ak) * 10) / 10 : gk && w0 ? Math.round((w0 + gk) * 10) / 10 : undefined);
    if (tw && goal.main !== 'aussehen' && goal.main !== 'halten') goal.targetWeightKg = tw;
    const zk = n('ziel_kfa', 'Ziel Körperfett', 3, 50);
    if (zk && goal.main !== 'aufbau') goal.targetBfPct = zk;
    const looks = LOOKS.filter(l => v[`figur_${l.id}`]).map(l => l.id as GoalLook);
    if (looks.length) { goal.looks = looks; goal.main = mainFromWants(wants, looks); }
    const mk = n('muskel_kg', 'Ziel Muskeln', 0.1, 30); if (goal.main === 'aufbau' && mk) goal.muscleKg = mk;
    const months = n('monate', 'Monate', 0.5, 60, 'monate');
    if (v.zeit === 'monate' && months) { goal.mode = 'monate'; goal.months = months; }
    else if (v.zeit === 'datum' || (!v.zeit && v.datum)) {
      const d = parseDate(v.datum);
      if (d) { goal.mode = 'datum'; goal.eventDate = d; } else if (v.datum) warnings.push(`Zieldatum „${v.datum}“ nicht lesbar.`);
    } else if (!v.zeit && months) { goal.mode = 'monate'; goal.months = months; }
    if (v.anlass) goal.eventName = v.anlass;
    if (goal.main === 'aufbau') {
      const ek = n('ende_kfa', 'Ende bei Körperfett', 3, 50), eg = n('ende_kg', 'Ende bei Gewicht', 30, 300);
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
