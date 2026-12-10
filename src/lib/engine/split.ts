import { defaultConfig, type EngineConfig } from './config';
import { isCut } from './phases';
import type { Experience, PhaseId } from './types';

export interface SplitRecommendation {
  name: string;
  why: string;
  frequencyPerMuscle: string;
  setsPerMuscleWeek: string;
  steps: number;
  cardio: string;
  notes: string[];
}

export function recommendSplit(
  p: { days: number; minutesPerSession: number; experience: Experience; phase: PhaseId },
  cfg: EngineConfig = defaultConfig,
): SplitRecommendation {
  const notes: string[] = [];
  let name: string, why: string, freq = 'ca. 2× pro Woche';
  const d = p.days;
  if (d <= 1) { name = 'Ganzkörper 1×'; why = 'Nur 1 Tag: Ganzkörper, Fokus auf Grundübungen.'; freq = '1× pro Woche (Minimum)'; notes.push('Mit 1 Einheit ist sinnvoller Muskelaufbau nur begrenzt möglich. 2 Tage wären deutlich besser.'); }
  else if (d <= 3) { name = 'Ganzkörper'; why = `${d} Tage: Ganzkörper trifft jeden Muskel ${d}× pro Woche.`; freq = `${d}× pro Woche`; }
  else if (d === 4) { name = 'Oberkörper / Unterkörper'; why = '4 Tage: OK/UK trifft jeden Muskel 2× pro Woche bei überschaubarer Einheitslänge.'; }
  else if (d === 5) { name = 'OK/UK + Push/Pull/Legs (Hybrid)'; why = '5 Tage: z. B. OK – UK – Push – Pull – Beine, jeder Muskel ca. 2× pro Woche.'; }
  else { name = 'Push/Pull/Legs 2×'; why = '6 Tage: PPL zweimal pro Woche.'; notes.push('6 Tage brauchen gute Regeneration (Schlaf, Stress). Im Cut ggf. auf 4–5 Tage reduzieren.'); }
  if (p.experience === 'anfaenger' && d >= 5) notes.push('Für Anfänger reichen 3–4 Tage meist. Mehr Tage bringen anfangs wenig Zusatznutzen.');
  if (p.minutesPerSession < 45 && d <= 3) notes.push('Kurze Einheiten bei wenigen Tagen: Volumen reicht evtl. nicht. Mehr Tage oder Supersätze erwägen.');
  if (p.minutesPerSession > 90) notes.push('Einheiten über 90 min: Volumen lieber auf mehr Tage verteilen.');
  const s = cfg.training.setsPerMuscleWeek[p.experience];
  let sets = `${s.min}–${s.max} harte Sätze pro Muskel/Woche`;
  if (isCut(p.phase)) sets += ' (im Cut Volumen halten, nicht steigern; Intensität/Gewichte halten)';
  const steps = cfg.steps[p.phase];
  const cardio: Record<PhaseId, string> = {
    harter_cut: '3–4× 30–40 min locker (Zone 2), z. B. Gehen mit Steigung. Wenig HIIT, um die Regeneration zu schonen.',
    normaler_cut: '2–3× 20–30 min locker (Zone 2).',
    leichter_cut: '2× 20–30 min locker.',
    erhalt: '2× 20–30 min für Herz-Kreislauf (WHO: 150 min moderate Aktivität/Woche inkl. Alltag).',
    rekomp: '2× 20–30 min locker.',
    lean_bulk: '2× 20 min locker für die Gesundheit, Kalorien entsprechend einplanen.',
    bulk: '1–2× 20 min locker für die Gesundheit.',
  };
  return { name, why, frequencyPerMuscle: freq, setsPerMuscleWeek: sets, steps, cardio: cardio[p.phase], notes };
}
