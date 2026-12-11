import type { Explained } from './types';

export const ex = (label: string, value: number, unit: string, why: string): Explained => ({ label, value, unit, why });

export const roundTo = (v: number, step: number) => Math.round(v / step) * step;
export const round1 = (v: number) => Math.round(v * 10) / 10;
const formatters = new Map<number, Intl.NumberFormat>();
/** Zahl deutsch formatieren (Formatierer zwischengespeichert: toLocaleString ist in Schleifen sehr langsam) */
export const fmt = (v: number, digits = 0) => {
  let f = formatters.get(digits);
  if (!f) { f = new Intl.NumberFormat('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }); formatters.set(digits, f); }
  return f.format(v);
};
export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Alter in vollen Jahren zum Stichtag */
export function ageAt(birthDate: string, today: Date): number {
  const b = new Date(birthDate + 'T00:00:00');
  let age = today.getFullYear() - b.getFullYear();
  const m = today.getMonth() - b.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < b.getDate())) age--;
  return age;
}

export function daysBetween(a: string, b: string): number {
  return (new Date(b + 'T00:00:00').getTime() - new Date(a + 'T00:00:00').getTime()) / 86400000;
}
