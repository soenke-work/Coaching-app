/** Wochen-Bogen im Browser: dieselben Felder wie die PDF, Zwischenstand bleibt auf dem Handy gespeichert. */
import { useEffect, useMemo, useState } from 'react';
import { checkInFileName, de, generateCheckInPdf, sheetSections, weekDays, type WeekSheetInput } from '../lib/checkinPdf';
import { fillPdf, type Section } from '../lib/pdfForm';
import { SectionView, type Values } from './FormView';
import { SendBar } from './SendBar';

const todayIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Vorbelegte Werte aus der Formular-Definition (z. B. Check-in-Datum) */
export function defaults(sections: Section[]): Values {
  const v: Values = {};
  for (const s of sections) for (const row of s.rows) for (const it of row) if (it.kind === 'text' && it.value) v[it.name] = it.value;
  return v;
}

export function useStored(key: string, initial: Values): [Values, (name: string, val: string) => void] {
  const [v, setV] = useState<Values>(() => {
    try { return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return initial; }
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* privater Modus: dann eben ohne Zwischenspeichern */ } }, [key, v]);
  return [v, (name, val) => setV(p => ({ ...p, [name]: val }))];
}

export default function WeekForm({ x, logo }: { x: WeekSheetInput; logo?: string }) {
  const sections = useMemo(() => sheetSections(x), [x]);
  const [v, set] = useStored(`wb:${x.clientId}:${x.checkInDate}`, defaults(sections));
  const days = weekDays(x.checkInDate);
  const today = todayIso();
  const defaultRow = today < days[0] ? 0 : today > days[6] ? 6 : days.indexOf(today);
  const make = async () => {
    const bytes = await generateCheckInPdf({ ...x, logo, online: true });
    return { bytes: await fillPdf(bytes, v), fileName: checkInFileName(x.clientName, x.checkInDate), title: 'Wochen-Check-in' };
  };
  return (
    <>
      <header className="space-y-1 px-1">
        <p className="text-2xl font-bold text-slate-900">Wochen-Check-in</p>
        <p className="text-slate-600">Woche {de(days[0])} bis {de(x.checkInDate)}{x.clientName ? ` · ${x.clientName}` : ''}</p>
        <p className="pt-1 text-sm text-slate-500">Am besten jeden Tag kurz eintragen. Deine Angaben bleiben auf diesem Handy gespeichert, bis du sie abschickst. Öffne den Link deshalb immer auf demselben Handy. Leere Felder sind okay.</p>
      </header>
      {sections.map(s => <SectionView key={s.title} s={s} v={v} set={set} defaultRow={defaultRow} />)}
      <SendBar coachName={x.coachName} make={make} stamp={JSON.stringify(v)} />
    </>
  );
}
