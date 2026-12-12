import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from './kit';
import { useSettings } from './hooks';
import { db } from '../data/db';
import { PdfShareButton } from './PdfShare';
import { errorText } from './staleChunk';
import { shareText } from './shareText';

export const NOT_FILLED = 'In dieser PDF sind (fast) keine Felder ausgefüllt. Wurde sie digital ausgefüllt und gespeichert? Handschriftlich ausgefüllte oder eingescannte Bögen kann die App nicht lesen.';

export function IntakeButtons() {
  const settings = useSettings();
  const nav = useNavigate();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [linkMsg, setLinkMsg] = useState<string>();
  const sendLink = () => {
    const url = settings!.formUrl!.trim().replace(/#.*$/, '');
    void shareText(`Hier ist der Fragebogen für dein Coaching. Dauert etwa 10 Minuten, am Ende einfach auf „Senden“ tippen:\n${url}`).then(r => setLinkMsg(
      r === 'kopiert' ? 'Text mit Link kopiert. Jetzt in WhatsApp einfügen.' : r === 'fehler' ? 'Teilen ging nicht. Bitte nochmal versuchen.' : undefined));
  };

  /** Wochen-Check-in-PDF und Hevy-Datei gern zusammen: die Hevy-Datei gehört dann zum Klienten aus der PDF */
  const onFiles = async (list: FileList | null) => {
    const files = [...(list ?? [])];
    const isCsv = (f: File) => /\.csv$/i.test(f.name) || f.type.includes('csv');
    const csv = files.filter(isCsv), pdf = files.find(f => !isCsv(f));
    if (!pdf) { setError('Eine Hevy-Datei allein bitte beim Klienten unter „Check-ins“ einlesen, oder zusammen mit seinem Wochen-Bogen auswählen.'); if (input.current) input.current.value = ''; return; }
    await onFile(pdf, csv);
  };
  const onFile = async (f?: File, csv: File[] = []) => {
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
        else {
          if (csv.length) {
            const [{ parseHevyCsv }, { saveWorkouts }] = await Promise.all([import('../lib/hevy'), import('../data/db')]);
            for (const c of csv) await saveWorkouts(parseHevyCsv(await c.text(), client.id).workouts.map(w => ({ ...w, updatedAt: 0 })));
          }
          nav(`/klient/${client.id}/checkins`, { state: { checkinImport: r } });
        }
        return;
      }
      const r = intakeFromFields(fields);
      if (r.filled < 3) setError(kind === 'unbekannt' ? 'Diese PDF ist kein Fragebogen oder Wochen-Check-in aus dieser App.' : NOT_FILLED);
      else nav('/klient/neu', { state: { intake: r } });
    } catch (e) {
      setError(errorText(e, 'Die Datei konnte nicht gelesen werden. Ist es ein Fragebogen oder Wochen-Check-in aus dieser App (PDF)?'));
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      <PdfShareButton key={settings?.coachName ?? ''} auto small variant="secondary" className="inline-flex flex-col gap-2" label="📄 Fragebogen senden"
        make={async () => {
          const { generateIntakePdf } = await import('../lib/intake');
          return { bytes: await generateIntakePdf({ coachName: settings?.coachName, logo: settings?.logoDataUrl }), fileName: 'Fragebogen.pdf', title: 'Fragebogen' };
        }} />
      {settings?.formUrl && <Button variant="secondary" small onClick={sendLink}>🔗 Fragebogen-Link senden</Button>}
      <Button variant="secondary" small disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Liest …' : '📥 Ausgefüllte PDF einlesen'}</Button>
      <input ref={input} type="file" multiple accept="application/pdf,.pdf,.csv,text/csv,text/comma-separated-values" className="hidden" onChange={e => void onFiles(e.target.files)} />
      {linkMsg && <p className="w-full text-xs text-slate-500">{linkMsg}</p>}
      {error && <p className="w-full rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
    </div>
  );
}
