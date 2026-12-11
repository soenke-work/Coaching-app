// Beispielrechnungen für den Ziel-Planer: npm run goals
import { planGoal, monthsToWeeks, type GoalClient, type GoalInput } from '../src/lib/engine';
const show = (name: string, c: GoalClient, g: GoalInput) => {
  const p = planGoal(c, g);
  console.log(`\n== ${name} ==\n[${p.ampel}] ${p.headline}`);
  [...p.strategies].slice(0, 6).forEach(s => console.log(`  ${s.chosen ? '★' : ' '} ${s.name.padEnd(30)} ${String(s.weeks).padStart(3)} Wo  Muskel ${String(s.muscleKg).padStart(5)}  Fett+ ${String(s.fatGainedKg).padStart(4)}  KFA max ${s.maxBfPct} Ende ${s.endBfPct}${s.reached ? '' : ' ✗'}`));
  p.timeline.slice(0, 8).forEach(t => console.log(`   W${t.startWeek}-${t.startWeek + t.weeks} ${t.label}: ${t.startWeight}→${t.endWeight} kg, ${t.startBf}→${t.endBf} %, ${t.ratePct.toFixed(2)} %/Wo, ${Math.round(t.kcalDelta)} kcal | ${t.until}`));
  if (p.timeline.length > 8) console.log(`   … ${p.timeline.length - 8} weitere Phasen`);
  if (p.wishCost) console.log('   $', p.wishCost);
  p.alternatives.forEach(r => console.log('   ALT', r)); p.warnings.forEach(r => console.log('   WARN', r));
};
const fort: GoalClient = { sex: 'm', age: 25, heightCm: 180, weightKg: 80, bodyFatPct: 13, trainingYears: 2 };
const thin: GoalClient = { sex: 'm', age: 20, heightCm: 175, weightKg: 65, bodyFatPct: 11, trainingYears: 0 };
const big: GoalClient = { sex: 'm', age: 35, heightCm: 182, weightKg: 120, bodyFatPct: 35, trainingYears: 0.5 };
const frau: GoalClient = { sex: 'f', age: 28, heightCm: 168, weightKg: 62, bodyFatPct: 26, trainingYears: 1 };
show('Fortg. 80 kg 13 % – +10 kg Muskeln ASAP', fort, { muscle: { kg: 10 } });
show('Fortg. – +10 kg Muskeln ASAP, immer lean', fort, { muscle: { kg: 10 }, wishes: ['immer_lean'] });
show('Fortg. – Muskeln offen (12 Monate)', fort, { muscle: {} });
show('Dünner Anfänger – Zunehmen + Muskeln offen', thin, { muscle: {}, gain: {} });
show('Dünner Anfänger – +8 kg Muskeln ASAP', thin, { muscle: { kg: 8 } });
show('120 kg 35 % – Abnehmen offen ASAP', big, { loss: {} });
show('120 kg – −20 kg + Muskeln offen', big, { loss: { kg: 20 }, muscle: {} });
show('120 kg – −20 kg in 4 Monaten', big, { loss: { kg: 20 }, weeks: monthsToWeeks(4) });
show('Frau 26 % – Abnehmen auf 22 % + Muskeln offen', frau, { loss: { bfPct: 22 }, muscle: {} });
show('Frau 26 % – +3 kg Muskeln, nie diäten', frau, { muscle: { kg: 3 }, wishes: ['nie_diaeten'] });
show('Fortg. 13 % – auf 9 % in 3 Monaten', fort, { loss: { bfPct: 9 }, weeks: monthsToWeeks(3) });
