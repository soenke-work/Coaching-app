import { defaultConfig, type EngineConfig } from './config';
import { fatFreeMass } from './bodyComp';
import type { BfMethod, Explained, Sex } from './types';
import { ex, fmt } from './util';

/** Mifflin-St Jeor 1990 */
export function mifflin(sex: Sex, weightKg: number, heightCm: number, age: number) {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'm' ? 5 : -161);
}
/** Katch-McArdle (= Cunningham 1991): 370 + 21,6 × FFM */
export function katchMcArdle(ffmKg: number) {
  return 370 + 21.6 * ffmKg;
}
/** Cunningham 1980: 500 + 22 × FFM */
export function cunningham(ffmKg: number) {
  return 500 + 22 * ffmKg;
}
/** ten Haaf & Weijs 2014, Gewichts-Version (kcal/Tag), Größe in m, Geschlecht m=1, f=0 */
export function tenHaafWeight(sex: Sex, weightKg: number, heightCm: number, age: number) {
  return 11.936 * weightKg + 587.728 * (heightCm / 100) - 8.129 * age + 191.027 * (sex === 'm' ? 1 : 0) + 29.279;
}
/** ten Haaf & Weijs 2014, FFM-Version (kcal/Tag) */
export function tenHaafFfm(ffmKg: number) {
  return 22.771 * ffmKg + 484.264;
}

export interface BmrResult {
  main: Explained;
  formula: 'mifflin' | 'cunningham' | 'mittelwert';
  all: Explained[];
  spread: Explained;
}

export function calcBmr(
  p: { sex: Sex; weightKg: number; heightCm: number; age: number; bodyFatPct?: number; bodyFatMethod?: BfMethod },
  cfg: EngineConfig = defaultConfig,
): BmrResult {
  const all: Explained[] = [];
  const m = mifflin(p.sex, p.weightKg, p.heightCm, p.age);
  all.push(ex('Mifflin-St Jeor', m, 'kcal',
    `10 × ${fmt(p.weightKg, 1)} kg + 6,25 × ${p.heightCm} cm − 5 × ${p.age} J ${p.sex === 'm' ? '+ 5' : '− 161'} = ${fmt(m)} kcal. Standardformel ohne KFA.`));
  const th = tenHaafWeight(p.sex, p.weightKg, p.heightCm, p.age);
  all.push(ex('Ten Haaf (Gewicht)', th, 'kcal',
    `11,936 × ${fmt(p.weightKg, 1)} + 587,728 × ${fmt(p.heightCm / 100, 2)} m − 8,129 × ${p.age} ${p.sex === 'm' ? '+ 191,027' : ''} + 29,279 = ${fmt(th)} kcal. Für Sportler entwickelt.`));

  let main = all[0];
  let formula: BmrResult['formula'] = 'mifflin';
  let reason = 'Kein KFA vorhanden, deshalb Mifflin-St Jeor als Hauptwert.';

  if (p.bodyFatPct != null) {
    const ffm = fatFreeMass(p.weightKg, p.bodyFatPct);
    const c = cunningham(ffm);
    const k = katchMcArdle(ffm);
    const tf = tenHaafFfm(ffm);
    const cEx = ex('Cunningham', c, 'kcal', `500 + 22 × FFM ${fmt(ffm, 1)} kg = ${fmt(c)} kcal. Bei trainierten Personen meist am genauesten.`);
    all.push(cEx);
    all.push(ex('Katch-McArdle', k, 'kcal', `370 + 21,6 × FFM ${fmt(ffm, 1)} kg = ${fmt(k)} kcal.`));
    all.push(ex('Ten Haaf (FFM)', tf, 'kcal', `22,771 × FFM ${fmt(ffm, 1)} kg + 484,264 = ${fmt(tf)} kcal.`));
    const method = p.bodyFatMethod ?? 'visual';
    if (cfg.bfMethodsReliableForBmr.includes(method)) {
      main = cEx;
      formula = 'cunningham';
      reason = `KFA per ${cfg.bfMethodAccuracy[method].label} vorhanden, deshalb Cunningham als Hauptwert (fettfreie Masse bestimmt den Grundumsatz am stärksten).`;
    } else if (cfg.bfMethodsBlendForBmr.includes(method)) {
      const v = (c + m) / 2;
      main = ex('Mittelwert', v, 'kcal', `(Cunningham ${fmt(c)} + Mifflin ${fmt(m)}) ÷ 2 = ${fmt(v)} kcal.`);
      formula = 'mittelwert';
      reason = `KFA per ${cfg.bfMethodAccuracy[method].label} gemessen (Fehler ca. ±${cfg.bfMethodAccuracy[method].errorPct} %-Punkte), deshalb Mittelwert aus Cunningham (mit KFA) und Mifflin (ohne KFA).`;
    } else {
      reason = `KFA nur visuell geschätzt (zu ungenau), deshalb Mifflin-St Jeor als Hauptwert.`;
    }
  }
  const values = all.map(a => a.value);
  const min = Math.min(...values), max = Math.max(...values);
  return {
    main: ex('Grundumsatz (BMR)', main.value, 'kcal', `${reason} ${main.why}`),
    formula,
    all,
    spread: ex('Abweichung der Formeln', max - min, 'kcal',
      `Die Formeln liegen zwischen ${fmt(min)} und ${fmt(max)} kcal. Je größer die Spanne, desto wichtiger ist der adaptive TDEE aus den Check-ins.`),
  };
}
