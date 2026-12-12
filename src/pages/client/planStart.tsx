import { Link } from 'react-router-dom';
import { newId, saveClient, savePhase, todayIso } from '../../data/db';
import { normalizeGoal, type FullResult } from '../../data/compute';
import { phaseConfig, type EngineConfig, type PlanSegment, type SegmentNutrition } from '../../lib/engine';
import type { ClientRecord, PhaseRecord } from '../../data/types';
import { Button, kcal, n0 } from '../../ui/kit';

/** Fettanteil der geplanten Gewichtsänderung (nur bei nennenswerter Änderung sinnvoll) */
function fatFraction(seg: PlanSegment): number | undefined {
  const dw = seg.endWeight - seg.startWeight;
  if (Math.abs(dw) < 1) return undefined;
  const df = (seg.endWeight * seg.endBf - seg.startWeight * seg.startBf) / 100;
  return Math.min(1.5, Math.max(0, df / dw));
}

/**
 * Startet einen Abschnitt des Ziel-Plans als laufende Phase.
 * Beendet die laufende Phase, legt den gewählten Weg fest und merkt sich den Planstart.
 */
export async function startPlanSegment(opts: {
  client: ClientRecord; full: FullResult; seg: PlanSegment; nut: SegmentNutrition; strategy?: string; cfg: EngineConfig; confirm?: boolean;
  /** false: normale Phase ohne Plan-Bezug (z. B. Erhalt nach Zielerreichung) */
  planned?: boolean;
}) {
  const { client, full, seg, nut, strategy, cfg } = opts;
  const { activePhase, cur } = full;
  if (opts.confirm !== false) {
    const msg = `„${seg.label}“ mit ${kcal(nut.kcal)} kcal starten?${activePhase ? ` Die laufende Phase „${activePhase.planLabel ?? phaseConfig(activePhase.phase, cfg).label}“ wird beendet.` : ''}`;
    if (!window.confirm(msg)) return false;
  }
  const today = todayIso();
  if (activePhase) await savePhase({ ...activePhase, endDate: today, endWeightKg: cur.weightKg, endBfPct: cur.bodyFatPct });
  const m = nut.macros;
  const rec: PhaseRecord = {
    id: newId(), clientId: client.id, phase: nut.phaseId, startDate: today, updatedAt: 0,
    startWeightKg: cur.weightKg, startBfPct: full.planBf?.value ?? cur.bodyFatPct,
    kcal: nut.kcal, proteinG: Math.round(m.protein.value), fatG: Math.round(m.fat.value),
    carbsG: 0, targetRatePct: Math.round(seg.ratePct * 100) / 100, adjustments: [],
    ...(opts.planned === false ? {} : { planRole: seg.role, planLabel: seg.label, planFatFrac: fatFraction(seg) }),
  };
  rec.carbsG = Math.max(0, Math.round((rec.kcal - rec.proteinG * 4 - rec.fatG * 9) / 4));
  await savePhase(rec);
  if (client.goal && opts.planned !== false) {
    const g = normalizeGoal(client.goal, client.goal.startWeightKg ?? cur.weightKg);
    const first = !g.startedAt;
    await saveClient({ ...client, goal: {
      ...g, strategy: strategy ?? g.strategy ?? full.goal?.chosen,
      startedAt: g.startedAt ?? today,
      startWeightKg: first ? cur.weightKg : g.startWeightKg,
      startBfPct: first ? full.planBf?.value ?? cur.bodyFatPct : g.startBfPct,
      // Plan beim Start merken: Soll/Ist bei den Check-ins (nur bei Ziel mit Zielwert)
      ...(first && full.goal && !full.goal.horizon ? {
        startSeries: full.goal.series.map(pt => [pt.week, pt.weightKg] as [number, number]), startTotalWeeks: full.goal.totalWeeks,
      } : {}),
    } });
  }
  return true;
}

/** Hinweis „Nächster Schritt laut Plan fällig“ mit Wechsel-Knopf */
export function PhaseDueBanner({ client, full, cfg, showLink }: { client: ClientRecord; full: FullResult; cfg: EngineConfig; showLink?: boolean }) {
  const due = full.phaseDue;
  if (!due) return null;
  const startErhalt = async () => {
    const pr = full.result.phases.erhalt;
    const seg: PlanSegment = {
      phase: 'erhalt', role: 'diet_break', label: 'Erhalt', startWeek: 0, weeks: 1, startWeight: full.cur.weightKg, endWeight: full.cur.weightKg,
      startBf: full.planBf?.value ?? full.cur.bodyFatPct ?? 0, endBf: full.planBf?.value ?? full.cur.bodyFatPct ?? 0, ratePct: 0, kcalDelta: 0, until: '',
    };
    await startPlanSegment({ client, full, seg, cfg, planned: false, nut: { tdee: full.result.tdee.value, kcal: Math.round(pr.target.kcal.value / 10) * 10, macros: pr.macros, phaseId: 'erhalt', why: '' } });
  };
  return (
    <div className="rounded-2xl bg-sky-50 px-4 py-3 ring-1 ring-sky-200">
      {due.seg && due.nut ? (
        <>
          <div className="text-sm text-sky-900">
            <b>Nächster Schritt laut Plan: {due.seg.label}</b> · {kcal(due.nut.kcal)} kcal · P {n0(due.nut.macros.protein.value)} / F {n0(due.nut.macros.fat.value)} / KH {n0(due.nut.macros.carbs.value)} g
          </div>
          <div className="mt-0.5 text-xs text-sky-800">Grund: {due.reason}.{full.planBf?.estimated && ' KFA ohne neue Messung aus dem Gewichtsverlauf geschätzt: am besten kurz messen.'}</div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button small onClick={() => startPlanSegment({ client, full, seg: due.seg!, nut: due.nut!, cfg })}>Jetzt wechseln</Button>
            {showLink && <Link to={`/klient/${client.id}/ziel`} className="text-sm font-medium text-sky-800">Fahrplan ansehen →</Link>}
          </div>
        </>
      ) : (
        <>
          <div className="text-sm text-sky-900"><b>🎉 {due.reason}</b></div>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <Button small onClick={startErhalt}>Erhalt starten</Button>
            <Link to={`/klient/${client.id}/ziel`} className="text-sm font-medium text-sky-800">Neues Ziel setzen →</Link>
          </div>
        </>
      )}
    </div>
  );
}
