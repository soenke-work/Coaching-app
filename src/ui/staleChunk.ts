/**
 * Erkennen, wenn die laufende App nach einem Update Programmteile nachladen will, die es nicht mehr gibt.
 * Dann hilft nur neu laden; die Meldung soll das sagen statt „Datei nicht lesbar“.
 */
export const STALE_MSG = 'Die App wurde gerade aktualisiert. Bitte einmal neu laden (Knopf unten), dann klappt es. Deine Daten bleiben erhalten.';

export function isStaleChunk(e: unknown): boolean {
  const m = String((e as Error)?.message ?? e);
  return /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to load module script|MIME type/i.test(m);
}

/** Banner „Neu laden“ anzeigen (UpdateBanner hört darauf) */
export function reportStale() {
  window.dispatchEvent(new Event('app:stale'));
}

/** Fehlertext für eine Fehlermeldung: veraltete App erkennen, sonst den üblichen Text */
export function errorText(e: unknown, fallback: string): string {
  if (isStaleChunk(e)) { reportStale(); return STALE_MSG; }
  console.error(e);
  return fallback;
}
