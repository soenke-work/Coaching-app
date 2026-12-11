import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { buildStartPlan, type StartPlanInput } from '../startPlan';
import { generateStartPlanPdf } from '../startPlanPdf';
import type { GoalPlan } from '../engine';

const plan = {
  totalWeeks: 26,
  timeline: [
    { phase: 'normaler_cut', role: 'cut', label: 'Cut', startWeek: 0, weeks: 10, startWeight: 82, endWeight: 77, startBf: 25, endBf: 21, ratePct: -0.6, kcalDelta: -500, until: '' },
    { phase: 'diet_break', role: 'diet_break', label: 'Diet Break', startWeek: 10, weeks: 2, startWeight: 77, endWeight: 77, startBf: 21, endBf: 21, ratePct: 0, kcalDelta: 0, until: '' },
    { phase: 'normaler_cut', role: 'cut', label: 'Cut', startWeek: 12, weeks: 14, startWeight: 77, endWeight: 72, startBf: 21, endBf: 17, ratePct: -0.5, kcalDelta: -450, until: '' },
  ],
} as unknown as GoalPlan;

const input: StartPlanInput = {
  clientName: 'Max Muster', goalText: '−10 kg · in 6 Monaten', plan, today: '2026-12-11',
  first: { role: 'cut', label: 'Cut', kcal: 2134, proteinG: 165, fatG: 70, carbsG: 210, ratePct: -0.6, weightKg: 82, fiberG: 30, waterL: [2.6, 3.1], meals: 4 },
  steps: { first: 6000, goal: 10000 }, sessions: 3, checkInDate: '2026-12-18', hevy: true, cycle: false, note: 'Willkommen!',
};

describe('Start-Fahrplan', () => {
  it('Inhalt: Phasen in Klienten-Sprache, Ziele, kein Umsatz', () => {
    const c = buildStartPlan(input);
    expect(c.phases.map(p => p.name)).toEqual(['Abnehmphase', 'Diätpause', 'Abnehmphase']);
    expect(c.phases[1].from).toBe('2027-02-19');
    expect(c.howTo[0].text).toContain('Freitag');
    expect(c.howTo.find(h => h.title === 'Training')!.text).toContain('Hevy');
    const t = Object.fromEntries(c.targets.map(r => [r.label, r]));
    expect(t.Kalorien.value).toBe('2.130 kcal pro Tag');
    expect(t.Schritte.sub).toContain('bis 10.000');
    expect(t.Gewicht.value).toBe('ca. −0,5 kg pro Woche');
    expect(t.Protein.sub).toContain('je ca. 41 g');
    expect(JSON.stringify(c)).not.toMatch(/Erhaltung|Grundumsatz|TDEE|Gesamtumsatz/);
  });
  it('ohne Plan: keine Phasen; ohne Steigerung kein Hinweis', () => {
    const c = buildStartPlan({ ...input, plan: undefined, steps: { first: 10000, goal: 10000 }, hevy: false });
    expect(c.phases).toEqual([]);
    expect(c.targets.find(r => r.label === 'Schritte')!.sub).toBeUndefined();
  });
  it('PDF lässt sich erzeugen und lesen', async () => {
    const bytes = await generateStartPlanPdf(buildStartPlan(input), { coachName: 'Coach Test', today: '2026-12-11' });
    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(1);
    expect(doc.getTitle()).toBe('Start-Fahrplan Max Muster');
  });
});
