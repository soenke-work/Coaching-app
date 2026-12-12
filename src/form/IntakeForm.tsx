/** Fragebogen für Neukunden im Browser: dieselben Fragen wie die PDF, sendet die ausgefüllte PDF. */
import { useMemo } from 'react';
import { consentText, generateIntakePdf, intakeSections } from '../lib/intakeForm';
import { fillPdf, type Section } from '../lib/pdfForm';
import { SectionView, type Values } from './FormView';
import { SendBar } from './SendBar';
import { defaults, useStored } from './WeekForm';

const today = () => new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });

/** Felder, die nur unter Bedingungen passen, ausblenden (die PDF enthält trotzdem alle) */
function visible(sections: Section[], v: Values): Section[] {
  const hide = new Set<string>();
  if (v.geschlecht === 'm') hide.add('schwanger').add('hormone');
  if (v.zeit !== 'monate') hide.add('monate');
  if (v.zeit !== 'datum') hide.add('datum');
  if (!v.zeit || v.zeit === 'asap') hide.add('anlass');
  return sections.map(s => ({
    ...s,
    rows: s.rows.map(r => r.filter(it => !('name' in it) || !hide.has(it.name))).filter(r => r.length),
  }));
}

export default function IntakeForm({ coachName, logo }: { coachName?: string; logo?: string }) {
  const all = useMemo<Section[]>(() => [...intakeSections(), { title: '9. Einwilligung', rows: [[{ kind: 'consent', name: 'einwilligung', text: consentText(coachName) }]] }], [coachName]);
  const [v, set] = useStored('fb', defaults(all));
  const missing = [!v.name?.trim() && 'deinen Namen (ganz oben)', v.einwilligung !== 'ja' && 'das Häkchen bei der Einwilligung', !v.einwilligung_name?.trim() && 'deinen Namen bei der Einwilligung'].filter(Boolean) as string[];
  const make = async () => {
    const vals = { ...v, einwilligung_datum: today() };
    const bytes = await fillPdf(await generateIntakePdf({ coachName, logo, online: true }), vals);
    const safe = v.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'Neukunde';
    return { bytes, fileName: `Fragebogen_${safe}.pdf`, title: 'Fragebogen' };
  };
  return (
    <>
      <header className="space-y-1 px-1">
        <p className="text-2xl font-bold text-slate-900">Fragebogen für dein Coaching</p>
        <p className="pt-1 text-sm text-slate-500">Dauert etwa 10 Minuten. Was du nicht weißt, lässt du einfach leer. Deine Angaben bleiben auf deinem Handy, bis du sie am Ende abschickst.</p>
      </header>
      {visible(all, v).map(s => <SectionView key={s.title} s={s} v={v} set={set} />)}
      <SendBar coachName={coachName} make={make} stamp={JSON.stringify(v)} missing={missing} />
    </>
  );
}
