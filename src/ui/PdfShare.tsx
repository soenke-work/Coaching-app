import { useEffect, useState } from 'react';
import { Button } from './kit';
import { errorText } from './staleChunk';

/**
 * PDF teilen in zwei Schritten: erst erstellen, dann teilen.
 * Das Teilen-Menü (iPhone/Android) öffnet sich nur direkt nach einem Tippen. Dauert das Erstellen
 * zu lange, blockiert der Browser es. Deshalb wird beim Tippen auf „Jetzt teilen“ ohne Wartezeit geteilt.
 */
export interface PreparedPdf { file: File; url: string; title: string }
export type ShareResult = 'geteilt' | 'heruntergeladen' | 'abgebrochen' | 'fehler';

export function preparePdf(bytes: Uint8Array, fileName: string, title: string): PreparedPdf {
  const file = new File([bytes as BlobPart], fileName, { type: 'application/pdf' });
  return { file, url: URL.createObjectURL(file), title };
}

/** Direkt im Klick aufrufen, ohne await davor */
export function sharePrepared(p: PreparedPdf): Promise<ShareResult> {
  if (navigator.canShare?.({ files: [p.file] })) {
    return navigator.share({ files: [p.file], title: p.title })
      .then((): ShareResult => 'geteilt')
      .catch((e: Error): ShareResult => (e.name === 'AbortError' ? 'abgebrochen' : 'fehler'));
  }
  const a = document.createElement('a');
  a.href = p.url; a.download = p.file.name; a.click();
  return Promise.resolve('heruntergeladen');
}

/**
 * Knopf zum Erstellen und Teilen einer PDF.
 * auto: PDF gleich beim Anzeigen vorbereiten, dann reicht ein Tippen (z. B. Fragebogen).
 * Ändern sich die Eingaben, den Knopf über `key` neu anlegen.
 */
export function PdfShareButton({ label, make, onShared, disabled, auto, small, variant, className = 'flex flex-col items-end gap-2' }: {
  label: string;
  make: () => Promise<{ bytes: Uint8Array; fileName: string; title: string }>;
  onShared?: () => void;
  disabled?: boolean;
  auto?: boolean;
  small?: boolean;
  variant?: 'primary' | 'secondary';
  className?: string;
}) {
  const [pdf, setPdf] = useState<PreparedPdf>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string>();

  const prepare = async () => {
    setBusy(true); setError(undefined);
    try {
      const r = await make();
      setPdf(preparePdf(r.bytes, r.fileName, r.title));
    } catch (e) {
      setError(errorText(e, 'Die PDF konnte nicht erstellt werden.'));
    } finally { setBusy(false); }
  };
  useEffect(() => {
    // beim Anzeigen vorbereiten (nach dem ersten Rendern)
    if (auto) void Promise.resolve().then(prepare);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto]);
  useEffect(() => () => { if (pdf) URL.revokeObjectURL(pdf.url); }, [pdf]);

  const share = () => {
    if (!pdf) return;
    void sharePrepared(pdf).then(r => {
      if (r === 'geteilt' || r === 'heruntergeladen') onShared?.();
      else if (r === 'fehler') setFailed(true);
    });
  };

  return (
    <div className={className}>
      {pdf
        ? <Button small={small} variant={variant} disabled={disabled} onClick={share}>{auto ? label : '📤 Jetzt teilen'}</Button>
        : <Button small={small} variant={variant} disabled={disabled || busy} onClick={prepare}>{busy ? (auto ? 'Bereitet vor …' : 'Erstellt …') : label}</Button>}
      {!auto && pdf && !failed && <p className="text-right text-xs text-slate-500">PDF ist fertig. Tippe auf „Jetzt teilen“.</p>}
      {failed && pdf && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Das Teilen-Menü ließ sich nicht öffnen.{' '}
          <a className="font-semibold underline" href={pdf.url} target="_blank" rel="noopener" onClick={() => setTimeout(() => onShared?.(), 500)}>PDF öffnen</a>
          {' '}und von dort über das Teilen-Symbol senden, oder{' '}
          <a className="font-semibold underline" href={pdf.url} download={pdf.file.name} onClick={() => setTimeout(() => onShared?.(), 500)}>herunterladen</a>.
        </p>
      )}
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
