/**
 * Abschicken in zwei Schritten: erst PDF erstellen, dann teilen (das Teilen-Menü öffnet sich nur direkt nach einem Tippen).
 * Klappt Teilen nicht, wird die PDF heruntergeladen.
 */
import { useEffect, useState } from 'react';

type Made = { bytes: Uint8Array; fileName: string; title: string };

export function SendBar({ coachName, make, stamp, missing = [] }: { coachName?: string; make: () => Promise<Made>; stamp: string; missing?: string[] }) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [tried, setTried] = useState(false);
  const [state, setState] = useState<'' | 'gesendet' | 'geladen' | 'fehler'>('');
  // Eingaben geändert: alte PDF verwerfen
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setFile(undefined); setState(''); }, [stamp]);
  const who = coachName?.trim() || 'deinen Coach';
  const prepare = async () => {
    setBusy(true); setState('');
    try {
      const r = await make();
      setFile(new File([r.bytes as BlobPart], r.fileName, { type: 'application/pdf' }));
    } catch { setState('fehler'); } finally { setBusy(false); }
  };
  const download = (f: File) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(f); a.download = f.name; a.click();
    setState('geladen');
  };
  const share = () => {
    if (!file) return;
    if (navigator.canShare?.({ files: [file] })) {
      navigator.share({ files: [file], title: file.name })
        .then(() => setState('gesendet'))
        .catch((e: Error) => { if (e.name !== 'AbortError') download(file); });
    } else download(file);
  };
  return (
    <div className="sticky bottom-0 -mx-4 space-y-2 border-t border-slate-200 bg-white/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
      {!file && tried && missing.length > 0 && <p className="rounded-xl bg-amber-50 px-3 py-2 text-center text-sm text-amber-900">Zum Absenden fehlt noch: {missing.join(', ')}.</p>}
      {!file
        ? <button type="button" disabled={busy} onClick={() => { setTried(true); if (!missing.length) void prepare(); }} className="w-full rounded-2xl bg-teal-700 py-3.5 text-base font-semibold text-white disabled:opacity-60">{busy ? 'Wird erstellt …' : '✅ Fertig, Bogen erstellen'}</button>
        : <button type="button" onClick={share} className="w-full rounded-2xl bg-teal-700 py-3.5 text-base font-semibold text-white">📤 An {who} senden</button>}
      {file && !state && <p className="text-center text-sm text-slate-500">Tippe auf „Senden“ und wähle WhatsApp (oder wie ihr sonst schreibt).</p>}
      {state === 'gesendet' && <p className="rounded-xl bg-teal-50 px-3 py-2 text-center text-sm text-teal-900">Danke! Deine Angaben bleiben hier gespeichert, falls du noch etwas ändern willst.</p>}
      {state === 'geladen' && <p className="rounded-xl bg-amber-50 px-3 py-2 text-center text-sm text-amber-900">Die Datei wurde heruntergeladen ({file?.name}). Schick sie bitte aus deinen Downloads an {who}.</p>}
      {state === 'fehler' && <p className="rounded-xl bg-red-50 px-3 py-2 text-center text-sm text-red-700">Das hat nicht geklappt. Bitte versuch es noch einmal.</p>}
      {file && <button type="button" onClick={() => { setFile(undefined); setState(''); }} className="w-full text-sm text-slate-500">Noch etwas ändern</button>}
    </div>
  );
}
