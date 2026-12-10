import { calculateClient, planGoal, monthsToWeeks, fmt, ALL_PHASES, type ClientInput } from '../src/lib/engine';
const today = new Date('2026-12-10T00:00:00');
const r10 = (v: number) => Math.round(v / 10) * 10;
function show(name: string, c: ClientInput, goal?: Parameters<typeof planGoal>[1]) {
  const r = calculateClient(c, today);
  console.log(`\n===== ${name} =====`);
  console.log(`Alter ${r.age}, Stufe ${r.experience}, FFM ${r.ffm ? fmt(r.ffm.value,1) : '-'} kg, Referenzgewicht ${fmt(r.referenceWeight.value,1)}`);
  console.log('BMR:', r.bmr.all.map(b => `${b.label} ${fmt(b.value)}`).join(' | '), '→ Haupt', fmt(r.bmr.main.value));
  console.log('TDEE-Komponenten:', r.tdeeDetail.components.map(b => `${b.label} ${fmt(b.value)}`).join(' | '));
  console.log('TDEE', fmt(r.tdee.value), 'PAL', fmt(r.tdeeDetail.impliedPal, 2), '|', r.tdee.why);
  for (const id of ALL_PHASES) {
    const p = r.phases[id]; const m = p.macros;
    console.log(`${p.target.label.padEnd(14)} ${String(r10(p.target.kcal.value)).padStart(5)} kcal | P ${Math.round(m.protein.value)} F ${Math.round(m.fat.value)} KH ${Math.round(m.carbs.value)} Bal ${Math.round(m.fiber.value)} | TT ${r10(m.trainingDay.kcal)} / RT ${r10(m.restDay.kcal)} | Rate ${fmt(p.target.ratePctPerWeek,2)}%/W ${fmt(p.target.rateKgPerWeek,2)} kg` + (p.warnings.length ? ' ⚠ ' + p.warnings.map(w => w.text).join(' / ') : ''));
  }
  if (r.warnings.length) console.log('Warnungen:', r.warnings.map(w => w.text).join(' / '));
  const s = r.phases.normaler_cut.split; console.log('Split:', s.name, '|', s.setsPerMuscleWeek, '| Schritte', s.steps);
  if (goal) {
    const g = planGoal({ sex: c.sex, age: r.age, heightCm: c.heightCm, weightKg: c.weightKg, bodyFatPct: c.bodyFatPct, trainingYears: c.trainingYears }, goal);
    console.log(`ZIEL [${g.ampel}] ${g.headline}`); g.reasons.forEach(x => console.log('  -', x));
    g.timeline.forEach(t => console.log(`  W${t.startWeek}-${t.startWeek + t.weeks}: ${t.label} ${t.weeks} Wo, ${t.startWeight}→${t.endWeight} kg, KFA ${t.startBf}→${t.endBf} %`));
    console.log('  Ende:', g.end); g.alternatives.forEach(x => console.log('  ALT', x)); g.warnings.forEach(x => console.log('  WARN', x));
  }
}
show('Mann 25 J, 85 kg, 180 cm, 18 % (Caliper), 3 J Training', {
  sex: 'm', birthDate: '2001-06-01', heightCm: 180, weightKg: 85, bodyFatPct: 18, bodyFatMethod: 'caliper', trainingYears: 3,
  activity: { mode: 'detailliert', job: 'sitzend', stepsPerDay: 8000, strength: { sessionsPerWeek: 4, minutesPerSession: 75, intensity: 'hart' }, cardio: [] },
  trainingDaysPossible: 4, mealsPerDay: 4,
}, { type: 'muskel', amountKg: 10, weeks: monthsToWeeks(12) });
show('Frau 32 J, 68 kg, 168 cm, 28 % (BIA), Anfängerin, -6 kg in 4 Monaten', {
  sex: 'f', birthDate: '1994-03-15', heightCm: 168, weightKg: 68, bodyFatPct: 28, bodyFatMethod: 'bia', trainingYears: 0.5,
  activity: { mode: 'detailliert', job: 'teils_stehend', stepsPerDay: 7000, strength: { sessionsPerWeek: 3, minutesPerSession: 60, intensity: 'mittel' }, cardio: [{ type: 'radfahren', minutesPerSession: 30, sessionsPerWeek: 1 }] },
  trainingDaysPossible: 3, mealsPerDay: 3,
}, { type: 'gewicht_ab', amountKg: 6, weeks: monthsToWeeks(4) });
show('Mann 40 J, 105 kg, 182 cm, 30 % (Navy), 1 J Training, 10 kg Muskeln in 12 Monaten', {
  sex: 'm', birthDate: '1986-09-01', heightCm: 182, weightKg: 105, bodyFatPct: 30, bodyFatMethod: 'navy', trainingYears: 1,
  activity: { mode: 'detailliert', job: 'sitzend', stepsPerDay: 5000, strength: { sessionsPerWeek: 3, minutesPerSession: 60, intensity: 'mittel' }, cardio: [] },
  trainingDaysPossible: 3, mealsPerDay: 3,
}, { type: 'muskel', amountKg: 10, weeks: monthsToWeeks(12) });
