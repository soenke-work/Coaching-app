import { useNavigate, Link } from 'react-router-dom';
import { deleteClientCompletely, exportClient, saveClient } from '../../data/db';
import { fmtDate } from '../../data/compute';
import { Button, Card, Field, Row, TextArea, TextInput } from '../../ui/kit';
import { deleteFrom } from '../../lib/coaching';
import { useSettings } from '../../ui/hooks';
import { todayIso } from '../../data/db';
import { cardioOptions } from '../ClientForm';
import type { TabProps } from './shared';
import { useState } from 'react';
import { ReportCard } from './Reports';

export function download(filename: string, data: string, type = 'application/json') {
  const blob = new Blob([data], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

const yn = (b?: boolean) => (b == null ? '–' : b ? 'Ja' : 'Nein');

export default function ProfileTab(props: TabProps) {
  const { client } = props;
  const [finalReport, setFinalReport] = useState(false);
  const nav = useNavigate();
  const p = client.profile;
  const [notes, setNotes] = useState(client.notes ?? '');
  const settings = useSettings();
  const [ending, setEnding] = useState(false);
  const [endDate, setEndDate] = useState(todayIso());
  const delFrom = client.endedAt ? deleteFrom(client.endedAt, settings?.retention) : undefined;
  const del = async () => {
    if (!window.confirm(`${client.name} mit ALLEN Check-ins und Phasen endgültig löschen?`)) return;
    if (window.prompt('Zur Bestätigung den Namen eintippen:') !== client.name) return alert('Name stimmt nicht, nichts gelöscht.');
    await deleteClientCompletely(client.id);
    nav('/', { replace: true });
  };
  const exp = async () => download(`${client.name.replace(/\W+/g, '_')}_export_${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await exportClient(client.id), null, 2));
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <Card info="Die Angaben aus Fragebogen bzw. Formular. Ändern über „Bearbeiten“. Gewicht und KFA kommen nach dem Start aus den Check-ins." title="Stammdaten" action={<Link to={`/klient/${client.id}/bearbeiten`}><Button small variant="secondary">Bearbeiten</Button></Link>}>
        <Row label="Geschlecht" value={p.sex === 'm' ? 'männlich' : 'weiblich'} />
        <Row label="Geburtsdatum" value={fmtDate(p.birthDate)} />
        <Row label="Größe / Startgewicht" value={`${p.heightCm} cm / ${p.weightKg} kg`} />
        <Row label="Aktivität" value={p.activityMode === 'pal' ? `PAL ${p.pal}` : `${(p.stepsPerDay ?? 0).toLocaleString('de-DE')} Schritte, ${p.strengthSessionsPerWeek}× ${p.strengthMinutes} min Kraft`} />
        {p.cardio?.length > 0 && <Row label="Cardio" value={p.cardio.map(c => `${cardioOptions.find(o => o.value === c.type)?.label} ${c.sessionsPerWeek}×${c.minutesPerSession}`).join(', ')} />}
        <Row label="Training" value={`${p.trainingYears} J · ${p.trainingDaysPossible ?? '–'} Tage · ${p.minutesPerSession ?? '–'} min · ${p.equipment ?? '–'}`} />
        {p.weakPoints && <Row label="Schwachstellen" value={p.weakPoints} />}
        {p.injuries && <Row label="Verletzungen" value={p.injuries} />}
        <Row label="Schlaf / Stress" value={`${p.sleepHours ?? '–'} h / ${p.stress ?? '–'}`} />
        <Row label="Ernährungsform" value={p.dietForm ?? '–'} />
        {p.allergies && <Row label="Allergien" value={p.allergies} />}
        {p.dislikes && <Row label="Abneigungen" value={p.dislikes} />}
        <Row label="Mahlzeiten" value={p.mealsPerDay ?? '–'} />
      </Card>
      <div className="space-y-4">
        <Card info="Gesundheitsdaten sind besonders geschützt (Art. 9 DSGVO). Hier stehen Einwilligung, Export der Daten für den Klienten und das Löschen." title="Gesundheit & Datenschutz">
          {p.sex === 'f' && <Row label="Schwanger/stillend" value={yn(p.pregnantOrBreastfeeding)} />}
          <Row label="Essstörung (Vorgeschichte)" value={yn(p.eatingDisorderHistory)} />
          <Row label="Vorerkrankungen" value={p.medicalConditions || '–'} />
          <Row label="Medikamente" value={p.weightAffectingMeds || '–'} />
          <Row label="Einwilligung vom" value={client.consentDate ? fmtDate(client.consentDate) : <span className="text-red-600">fehlt</span>} />
          <Row label="Coaching" value={client.endedAt ? `beendet am ${fmtDate(client.endedAt)}` : 'läuft'} />
          {delFrom && <p className={'mt-2 rounded-xl px-3 py-2 text-sm ' + (delFrom <= todayIso() ? 'bg-rose-50 text-rose-800' : 'bg-slate-50 text-slate-600')}>
            {delFrom <= todayIso() ? `🗑️ Löschfrist erreicht (seit ${fmtDate(delFrom)}): Daten exportieren, falls nötig, und Klient löschen.` : `Löschung vorgesehen ab ${fmtDate(delFrom)} (Einstellungen → Löschfrist).`}
          </p>}
          {ending && (
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <div className="w-44"><Field label="Coaching beendet am" info="Ab diesem Datum läuft die Löschfrist (Einstellungen). Danach erinnert die App ans Löschen."><TextInput type="date" value={endDate} onChange={setEndDate} /></Field></div>
              <Button small onClick={async () => { await saveClient({ ...client, endedAt: endDate }); setEnding(false); if (props.checkIns.length) setFinalReport(true); }}>Speichern</Button>
            </div>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            {client.endedAt
              ? <>
                  {props.checkIns.length > 0 && <Button small onClick={() => setFinalReport(r => !r)}>📄 Abschlussbericht</Button>}
                  <Button small variant="secondary" onClick={() => saveClient({ ...client, endedAt: undefined })}>Coaching wieder aufnehmen</Button>
                </>
              : <Button small variant="secondary" onClick={() => setEnding(e => !e)}>Coaching beenden</Button>}
            <Button small variant="secondary" onClick={exp}>Daten exportieren (JSON)</Button>
            <Button small variant="danger" onClick={del}>Klient komplett löschen</Button>
          </div>
        </Card>
        {finalReport && <ReportCard {...props} mode="abschluss" onClose={() => setFinalReport(false)} />}
        <Card info="Nur für dich. Notizen erscheinen in keinem PDF." title="Notizen">
          <TextArea rows={5} value={notes} onChange={setNotes} />
          <Button small className="mt-2" onClick={() => saveClient({ ...client, notes })} disabled={notes === (client.notes ?? '')}>Speichern</Button>
        </Card>
      </div>
    </div>
  );
}
