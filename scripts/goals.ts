import { planGoal, monthsToWeeks, type GoalClient, type GoalInput } from '../src/lib/engine';
const show = (name: string, c: GoalClient, g: GoalInput) => {
  const p = planGoal(c, g);
  console.log(`\n== ${name} ==\n[${p.ampel}] ${p.headline}`);
  p.strategies?.forEach(s => console.log(`  ${s.chosen ? '★' : ' '} ${s.name.padEnd(28)} ${String(s.weeks).padStart(3)} Wo  Muskel ${s.muscleKg}  End-KFA ${s.endBfPct}  Fett ${s.fatChangeKg}${s.reached ? '' : ' (nicht erreicht)'}`));
  p.timeline.forEach(t => console.log(`   W${t.startWeek}-${t.startWeek + t.weeks} ${t.label}: ${t.startWeight}→${t.endWeight} kg, ${t.startBf}→${t.endBf} %`));
  p.reasons.forEach(r => console.log('   -', r)); p.alternatives.forEach(r => console.log('   ALT', r)); p.warnings.forEach(r => console.log('   WARN', r));
};
const m25 = { sex: 'm' as const, age: 25, heightCm: 180, weightKg: 85, bodyFatPct: 18, trainingYears: 3 };
show('Mann 25, 18 %, 3 J – 5 kg Muskeln ASAP', m25, { type: 'muskel', amountKg: 5 });
show('Mann 25, 18 %, 3 J – 10 kg in 12 Mon', m25, { type: 'muskel', amountKg: 10, weeks: monthsToWeeks(12) });
show('Dünner Anfänger 20 J, 65 kg, 175 cm, 11 % – 8 kg Muskeln ASAP', { sex: 'm', age: 20, heightCm: 175, weightKg: 65, bodyFatPct: 11, trainingYears: 0 }, { type: 'muskel', amountKg: 8 });
show('Mann 40, 105 kg, 30 %, 1 J – 10 kg Muskeln ASAP', { sex: 'm', age: 40, heightCm: 182, weightKg: 105, bodyFatPct: 30, trainingYears: 1 }, { type: 'muskel', amountKg: 10 });
show('Frau 32, 68 kg, 28 %, Anfängerin – 4 kg Muskeln ASAP', { sex: 'f', age: 32, heightCm: 168, weightKg: 68, bodyFatPct: 28, trainingYears: 0.5 }, { type: 'muskel', amountKg: 4 });
show('Frau 32 – 6 kg ab ASAP', { sex: 'f', age: 32, heightCm: 168, weightKg: 68, bodyFatPct: 28, trainingYears: 0.5 }, { type: 'gewicht_ab', amountKg: 6 });
show('Mann 40 – 12 % KFA ASAP', { sex: 'm', age: 40, heightCm: 182, weightKg: 105, bodyFatPct: 30, trainingYears: 1 }, { type: 'kfa', targetBfPct: 12 });
