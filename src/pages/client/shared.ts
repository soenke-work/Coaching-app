import type { CheckInRecord, ClientRecord, PhaseRecord, WorkoutRecord } from '../../data/types';
import type { FullResult } from '../../data/compute';
import type { EngineConfig } from '../../lib/engine';

export interface TabProps {
  client: ClientRecord;
  checkIns: CheckInRecord[];
  phases: PhaseRecord[];
  workouts: WorkoutRecord[];
  full: FullResult;
  cfg: EngineConfig;
}

/** Trainingstag/Ruhetag für eine laufende Phase (Protein/Fett konstant, Training als KH) */
export function phaseDays(p: PhaseRecord, strengthKcalPerSession: number, sessions: number) {
  const t = Math.min(Math.max(sessions, 0), 7);
  const e = strengthKcalPerSession;
  if (!(t > 0 && t < 7 && e > 0)) return null;
  const td = p.kcal + (e * (7 - t)) / 7;
  const rd = p.kcal - (e * t) / 7;
  return {
    training: { kcal: td, carbsG: p.carbsG + (td - p.kcal) / 4 },
    rest: { kcal: rd, carbsG: Math.max(0, p.carbsG + (rd - p.kcal) / 4) },
  };
}
