import { useRef, useState } from 'react';
import { saveWorkouts } from '../../data/db';
import { errorText, isStaleChunk } from '../../ui/staleChunk';

const dateOf = (start: string) => { const [y, m, d] = start.slice(0, 10).split('-'); return `${d}.${m}.${y}`; };

/** Hevy-Export (CSV) einlesen: Knopf-Auslöser, verstecktes Dateifeld und Meldung */
export function useHevyImport(clientId: string) {
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const ref = useRef<HTMLInputElement>(null);
  const onFile = async (f?: File) => {
    if (!f) return;
    setMsg(undefined);
    try {
      const { parseHevyCsv } = await import('../../lib/hevy');
      const r = parseHevyCsv(await f.text(), clientId);
      const added = await saveWorkouts(r.workouts.map(w => ({ ...w, updatedAt: 0 })));
      const last = r.workouts[r.workouts.length - 1];
      setMsg({ ok: true, text: `Hevy: ${added} neue Training${added === 1 ? '' : 's'} übernommen, ${r.workouts.length - added} waren schon da${last ? ` (neuestes: ${dateOf(last.start)})` : ''}.${r.warnings.length ? ' ' + r.warnings.join(' ') : ''}` });
    } catch (e) {
      setMsg({ ok: false, text: isStaleChunk(e) ? errorText(e, '') : (e as Error).message || 'Die Datei konnte nicht gelesen werden.' });
    } finally {
      if (ref.current) ref.current.value = '';
    }
  };
  const input = <input ref={ref} type="file" accept=".csv,text/csv,text/comma-separated-values" className="hidden" onChange={e => onFile(e.target.files?.[0])} />;
  return { open: () => ref.current?.click(), input, msg, importFile: onFile };
}
