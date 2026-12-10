import type { Explained } from './types';

export const ex = (label: string, value: number, unit: string, why: string): Explained => ({ label, value, unit, why });

export const roundTo = (v: number, step: number) => Math.round(v / step) * step;
export const round1 = (v: number) => Math.round(v * 10) / 10;
export const fmt = (v: number, digits = 0) =>
  v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits });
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
