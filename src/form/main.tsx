/** Eigenständiges Klienten-Formular (eigener Build, ohne Coach-App). Daten kommen aus dem Link hinter dem #. */
import { StrictMode, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import './form.css';
import type { WeekSheetInput } from '../lib/checkinPdf';
import { decodePayload } from './link';
import WeekForm from './WeekForm';

type Loaded = { kind: 'w'; x: WeekSheetInput } | { kind: 'fehler' } | undefined;

/** Optionales Logo neben der Seite (logo.png), erscheint auch in der PDF */
async function loadLogo(): Promise<string | undefined> {
  try {
    const r = await fetch('./logo.png');
    if (!r.ok || !r.headers.get('content-type')?.startsWith('image/')) return undefined;
    const blob = await r.blob();
    return await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result as string); fr.readAsDataURL(blob); });
  } catch { return undefined; }
}

function Shell({ logo, coach, children }: { logo?: string; coach?: string; children: ReactNode }) {
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 pt-4">
      {(logo || coach) && (
        <div className="flex items-center justify-between gap-3 px-1">
          <span className="font-semibold text-teal-800">{coach}</span>
          {logo && <img src={logo} alt="" className="h-10 max-w-32 object-contain" />}
        </div>
      )}
      {children}
    </div>
  );
}

function App() {
  const [data, setData] = useState<Loaded>();
  const [logo, setLogo] = useState<string>();
  useEffect(() => {
    void loadLogo().then(setLogo);
    const m = location.hash.match(/^#(w)=(.+)$/);
    if (!m) { setData({ kind: 'fehler' }); return; }
    decodePayload<WeekSheetInput>(m[2]).then(x => setData({ kind: 'w', x }), () => setData({ kind: 'fehler' }));
  }, []);
  if (!data) return <Shell><p className="py-10 text-center text-slate-500">Lädt …</p></Shell>;
  if (data.kind === 'fehler') return (
    <Shell>
      <div className="rounded-2xl bg-white p-5 text-center shadow-sm ring-1 ring-slate-200">
        <p className="text-lg font-semibold">Dieser Link ist unvollständig.</p>
        <p className="mt-2 text-slate-600">Bitte öffne den Link noch einmal direkt aus der Nachricht oder frag deinen Coach nach einem neuen.</p>
      </div>
    </Shell>
  );
  return <Shell logo={logo} coach={data.x.coachName}><WeekForm x={data.x} logo={logo} /></Shell>;
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
