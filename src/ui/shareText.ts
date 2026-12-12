/** Text (z. B. mit Link) teilen: Teilen-Menü (WhatsApp & Co.), sonst in die Zwischenablage. Direkt im Klick aufrufen. */
export type TextShareResult = 'geteilt' | 'kopiert' | 'abgebrochen' | 'fehler';

export function shareText(text: string): Promise<TextShareResult> {
  if (navigator.share) {
    return navigator.share({ text }).then((): TextShareResult => 'geteilt', (e: Error): TextShareResult => (e.name === 'AbortError' ? 'abgebrochen' : 'fehler'));
  }
  return navigator.clipboard.writeText(text).then((): TextShareResult => 'kopiert', (): TextShareResult => 'fehler');
}
