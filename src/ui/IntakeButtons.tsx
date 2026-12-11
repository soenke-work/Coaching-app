import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './kit';
import { useSettings } from './hooks';
import { db } from '../data/db';

/** PDF teilen (iPhone: Teilen-Menü, z. B. WhatsApp) oder herunterladen */
export async function sharePdf(bytes: Uint8Array, fileName: string, title: string): Promise<boolean> {
  const file = new File([bytes as BlobPart], fileName, { type: 'application/pdf' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title }); return true; } catch (e) { if ((e as Error).name === 'AbortError') return false; }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url; a.download = fileName; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  return true;
}

export async function shareIntakePdf(coachName?: string) {
  const { generateIntakePdf } = await import('../lib/intake');
  await sharePdf(await generateIntakePdf({ coachName }), 'Fragebogen.pdf', 'Fragebogen');
}

export const NOT_FILLED = 'In dieser PDF sind (fast) keine Felder ausgefüllt. Wurde sie digital ausgefüllt und gespeichert? Handschriftlich ausgefüllte oder eingescannte Bögen kann die App nicht lesen.';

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
      const [{ readPdf }, { intakeFromFields }, { checkInFromFields, pdfKind }] = await Promise.all([import('../lib/pdfForm'), import('../lib/intake'), import('../lib/checkinPdf')]);
      const { fields, keywords } = await readPdf(await f.arrayBuffer());
      const kind = pdfKind(keywords);
      if (kind === 'checkin') {
        const r = checkInFromFields(fields, keywords);
        const client = r.clientId ? await db.clients.get(r.clientId) : undefined;
        if (!client || client.deletedAt) setError('Wochen-Check-in erkannt, aber der Klient dazu ist hier nicht (mehr) gespeichert. Öffne den Klienten und lies die PDF dort unter „Check-ins“ ein.');
        else if (r.filled < 2) setError(NOT_FILLED);
        else nav(`/klient/${client.id}/checkins`, { state: { checkinImport: r } });
        return;
      }
      const r = intakeFromFields(fields);
      if (r.filled < 3) setError(kind === 'unbekannt' ? 'Diese PDF ist kein Fragebogen oder Wochen-Check-in aus dieser App.' : NOT_FILLED);
      else nav('/klient/neu', { state: { intake: r } });
    } catch {
      setError('Die Datei konnte nicht gelesen werden. Ist es ein Fragebogen oder Wochen-Check-in aus dieser App (PDF)?');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="secondary" small onClick={() => shareIntakePdf(settings?.coachName)}>📄 Fragebogen senden</Button>
      <Button variant="secondary" small disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Liest …' : '📥 Ausgefüllte PDF einlesen'}</Button>
      <input ref={input} type="file" accept="application/pdf,.pdf" className="hidden" onChange={e => onFile(e.target.files?.[0])} />
      {error && <p className="w-full rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
