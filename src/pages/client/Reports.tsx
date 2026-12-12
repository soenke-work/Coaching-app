import { useMemo, useState } from 'react';
import { db, saveClient, todayIso } from '../../data/db';
import { fmtDate } from '../../data/compute';
import { phaseConfig } from '../../lib/engine';
import { evaluateWeeks } from '../../lib/weeks';
import { stepTargetAt } from '../../lib/steps';
import { goalType, progressReport, quarterReport, quarters, reportPreview, type ReportCtx } from '../../lib/reports';
import { Card, Field, Segmented, Select, TextArea, Toggle } from '../../ui/kit';
import { PdfShareButton } from '../../ui/PdfShare';
import { useSettings } from '../../ui/hooks';
import type { TabProps } from './shared';

export type ReportMode = 'quartal' | 'zwischen' | 'abschluss';

const INFO: Record<ReportMode, string> = {
  quartal: 'Nur dieses Quartal (12 Wochen ab dem ersten Check-in gezählt): Körper jetzt und Veränderung, Wochenziele (X von 12 Wochen), Phasen mit geplant und erreicht, Kurven, auf Wunsch Training. Dein Kommentar steht unten.',
  zwischen: 'Motivationsbericht, alles seit Start: Es steht nur drin, was sich in Richtung Ziel bewegt hat (Körperwerte, Wochenziele mit Haken, Kurven, Übungen, die stärker geworden sind). Alles andere wird weggelassen, die gezeigten Zahlen sind echt und unverändert. Dein Kommentar steht unten.',
  abschluss: 'Wie der Zwischenbericht (alles seit Start, nach Ziel gewichtet), als Abschluss formuliert. Dein Kommentar steht unten.',
};

export function useReportCtx({ client, checkIns, phases, workouts, full, cfg }: Pick<TabProps, 'client' | 'checkIns' | 'phases' | 'workouts' | 'full' | 'cfg'>): ReportCtx {
  return useMemo(() => {
    const stepsAt = (d: string) => stepTargetAt(full.steps, d, cfg);
    return {
      client, checkIns, phases, workouts,
      weeks: evaluateWeeks(checkIns, phases, stepsAt, client.profile.strengthSessionsPerWeek, cfg, workouts),
      hasSteps: () => true,
      phaseLabel: p => p.planLabel ?? phaseConfig(p.phase, cfg).label,
    };
  }, [client, checkIns, phases, workouts, full.steps, cfg]);
}

export function ReportCard(props: Pick<TabProps, 'client' | 'checkIns' | 'phases' | 'workouts' | 'full' | 'cfg'> & { mode?: ReportMode; onClose: () => void }) {
  const { client, checkIns, onClose } = props;
  const settings = useSettings();
  const ctx = useReportCtx(props);
  const [mode, setMode] = useState<ReportMode>(props.mode ?? 'quartal');
  const qs = useMemo(() => quarters(checkIns[0]?.date, todayIso()), [checkIns]);
  const defaultQ = [...qs].reverse().find(q => q.complete) ?? qs[qs.length - 1];
  const [qn, setQn] = useState(String(defaultQ?.n ?? 1));
  const q = qs.find(x => String(x.n) === qn) ?? defaultQ;
  const [note, setNote] = useState('');
  const [withTraining, setWithTraining] = useState(goalType(client.goal) === 'muskel' || client.goal?.main === 'formen');
  const preview = useMemo(() => {
    if (!checkIns.length || (mode === 'quartal' && !q)) return undefined;
    if (mode === 'quartal') return reportPreview(quarterReport(ctx, q!, withTraining));
    const c = progressReport(ctx, mode, withTraining);
    return reportPreview(c, mode === 'zwischen' ? progressReport(ctx, 'abschluss', withTraining) : undefined);
  }, [ctx, mode, q, withTraining, checkIns.length]);
  const title = mode === 'quartal' ? 'Quartalsbericht' : mode === 'zwischen' ? 'Zwischenbericht' : 'Abschlussbericht';

  const make = async () => {
    const { generateReportPdf } = await import('../../lib/reportPdf');
    const content = mode === 'quartal' ? quarterReport(ctx, q!, withTraining) : progressReport(ctx, mode, withTraining);
    const bytes = await generateReportPdf(content, { coachName: settings?.coachName, clientName: client.name, note, logo: settings?.logoDataUrl });
    const safe = client.name.trim().replace(/[^\p{L}\p{N}]+/gu, '-') || 'Klient';
    const suffix = mode === 'quartal' ? `Q${q!.n}` : content.to;
    return { bytes, fileName: `${title}_${safe}_${suffix}.pdf`, title };
  };
  const onShared = async () => {
    if (mode === 'quartal' && q?.complete) {
      const fresh = await db.clients.get(client.id);
      if (fresh && (fresh.reportSentFor ?? '') < q.to) await saveClient({ ...fresh, reportSentFor: q.to });
    }
    onClose();
  };

  return (
    <Card title={`📊 ${title}`} action={<button className="px-1 text-slate-500" onClick={onClose} aria-label="Schließen">✕</button>}>
      <div className="space-y-3">
        {props.mode !== 'abschluss' && (
          <Segmented value={mode} onChange={setMode} options={[{ value: 'quartal', label: 'Quartalsbericht' }, { value: 'zwischen', label: 'Zwischenbericht' }]} />
        )}
        <p className="text-sm text-slate-600">{INFO[mode]}</p>
        {mode === 'quartal' && (qs.length
          ? <Field label="Quartal" info="Ein Quartal = 12 Wochen ab dem ersten Check-in. Vorgewählt ist das letzte abgeschlossene Quartal.">
              <Select value={qn} onChange={setQn} options={qs.map(x => ({ value: String(x.n), label: `Quartal ${x.n}: ${fmtDate(x.from)} bis ${fmtDate(x.to)}${x.complete ? '' : ' (läuft noch)'}${client.reportSentFor && client.reportSentFor >= x.to ? ' ✓ gesendet' : ''}` }))} />
            </Field>
          : <p className="text-sm text-slate-500">Noch kein Check-in, daher noch kein Quartal.</p>)}
        <div className="rounded-xl bg-slate-50 px-3 py-1"><Toggle checked={withTraining} onChange={setWithTraining} label="Training mit aufnehmen (stärker bei X von Y Übungen, stärkster Satz vorher und jetzt)" /></div>
        {preview && (
          <div className="rounded-xl border border-slate-200 px-3 py-2 text-sm">
            <div className="mb-1 font-semibold">Vorschau: das steht im Bericht</div>
            {preview.parts.length
              ? <ul className="space-y-0.5">{preview.parts.map(p => <li key={p.label}><span className="text-slate-500">{p.label}:</span> {p.value}</li>)}</ul>
              : <p className="text-slate-500">Noch keine Werte für den Bericht.</p>}
            {preview.omitted.length > 0 && <p className="mt-2 text-slate-500"><span className="font-medium">Weggelassen, weil nicht positiv:</span> {preview.omitted.join(', ')}</p>}
            {preview.thin && <p className="mt-2 rounded-lg bg-amber-50 px-2 py-1 text-amber-900">Diesmal steht wenig drin. Dein Kommentar ist hier besonders wichtig.</p>}
          </div>
        )}
                <Field label="Dein Kommentar (steht unten im Bericht)" info="Persönliche Worte von dir. Stehen ganz unten unter „Von mir für dich“, mit deinem Namen."><TextArea rows={4} value={note} onChange={setNote} placeholder="z. B. Starkes Quartal: Taille −6 cm, obwohl die Waage im November stand. Nächster Fokus: …" /></Field>
        <PdfShareButton key={JSON.stringify([mode, qn, withTraining, note])} disabled={!checkIns.length || (mode === 'quartal' && !q)} label="📄 PDF erstellen" make={make} onShared={onShared} />
      </div>
    </Card>
  );
}

