import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './kit';
import { useSettings } from './hooks';

/** Fragebogen-PDF teilen (iPhone: Teilen-Menü, z. B. WhatsApp) oder herunterladen */
export async function shareIntakePdf(coachName?: string) {
  const { generateIntakePdf } = await import('../lib/intake');
  const bytes = await generateIntakePdf({ coachName });
  const file = new File([bytes as BlobPart], 'Fragebogen.pdf', { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Fragebogen' }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = 'Fragebogen.pdf'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export function IntakeButtons() {
  const settings = useSettings();
  const nav = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  const onFile = async (f?: File) => {
    if (!f) return;
    setBusy(true); setError(undefined);
    try {
      const { parseIntakePdf } = await import('../lib/intake');
      const r = await parseIntakePdf(await f.arrayBuffer());
      if (r.filled < 3) setError('In dieser PDF sind (fast) keine Felder ausgefüllt. Wurde sie digital ausgefüllt und gespeichert? Handschriftlich ausgefüllte oder eingescannte Bögen kann die App nicht lesen.');
      else nav('/klient/neu', { state: { intake: r } });
    } catch {
      setError('Die Datei konnte nicht gelesen werden. Ist es der Fragebogen aus dieser App (PDF)?');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" small onClick={() => shareIntakePdf(settings?.coachName)}>📄 Fragebogen senden</Button>
      <Button variant="secondary" small disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Liest …' : '📥 Aus Fragebogen anlegen'}</Button>
      <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      {error && <p className="w-full rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
