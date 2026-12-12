import { RETENTION_OPTIONS } from '../lib/coaching';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { db, exportAll, mergeData, saveSettings } from '../data/db';
import { decrypt, encrypt, syncNow, testConnection, type EncFile } from '../data/sync';
import { defaultConfig, type PhaseConfig } from '../lib/engine';
import { useConfig, useSettings } from '../ui/hooks';
import { Button, Card, Field, NumInput, Segmented, Select, TextInput } from '../ui/kit';
import { useSyncState } from '../ui/SyncStatus';
import { useTheme, type ThemeMode } from '../ui/theme';
import { download } from './client/ProfileTab';

function SyncCard() {
  const local = useLiveQuery(() => db.local.get('sync'), []);
  const s = useSyncState();
  const [repo, setRepo] = useState('');
  const [token, setToken] = useState('');
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [msg, setMsg] = useState<string>();
  const [busy, setBusy] = useState(false);
  const configured = !!local?.githubToken;

  const connect = async () => {
    setMsg(undefined);
    if (!repo.includes('/')) return setMsg('Repository im Format „name/repo“ angeben.');
    if (!token.trim()) return setMsg('GitHub-Schlüssel fehlt.');
    if (pw.length < 8) return setMsg('Passwort mindestens 8 Zeichen.');
    setBusy(true);
    try {
      const r = await testConnection(token.trim(), repo.trim(), pw);
      if (!r.existing && pw !== pw2) { setBusy(false); return setMsg('Die Passwörter stimmen nicht überein.'); }
      await db.local.put({ ...(local ?? {}), id: 'sync', githubToken: token.trim(), repo: repo.trim(), password: pw });
      setMsg(r.existing ? 'Verbunden. Vorhandene Daten werden geladen…' : 'Verbunden. Daten werden zum ersten Mal hochgeladen…');
      await syncNow();
      setToken(''); setPw(''); setPw2('');
    } catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  };
  const disconnect = async () => {
    if (!window.confirm('Synchronisierung auf diesem Gerät trennen? Die Daten bleiben auf dem Gerät und bei GitHub erhalten.')) return;
    await db.local.put({ id: 'sync', lastBackupAt: local?.lastBackupAt });
    syncNow();
  };

  return (
    <Card info="Damit iPhone und Mac dieselben Daten haben. Die Daten werden auf dem Gerät verschlüsselt und erst dann in dein privates GitHub-Repository geladen. GitHub sieht nur verschlüsselte Daten, Token und Passwort bleiben auf dem Gerät." title="Synchronisierung (iPhone ↔ Mac)">
      {configured ? (
        <div className="space-y-3 text-sm">
          <p>Verbunden mit <b>{local!.repo}</b>. Daten werden verschlüsselt und automatisch abgeglichen.</p>
          <p>Status: <b>{{ aus: 'aus', laeuft: 'läuft…', ok: 'synchronisiert', fehler: 'Fehler', offline: 'offline' }[s.status]}</b>
            {local?.lastSyncAt && ` · zuletzt ${new Date(local.lastSyncAt).toLocaleString('de-DE')}`}</p>
          {s.status === 'fehler' && <p className="rounded-xl bg-red-50 p-2 text-red-700">{s.message}</p>}
          <div className="flex flex-wrap gap-2">
            <Button small onClick={() => syncNow()}>Jetzt synchronisieren</Button>
            <Button small variant="secondary" onClick={disconnect}>Trennen</Button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-slate-600">Einmal pro Gerät einrichten. Auf beiden Geräten <b>dasselbe Repository und dasselbe Passwort</b> verwenden.</p>
          <Field label="Privates Daten-Repository" info="Das private GitHub-Repository für die verschlüsselten Daten. Ohne dein Passwort ist dort nichts lesbar."><TextInput value={repo} onChange={setRepo} placeholder="benutzername/repository" /></Field>
          <Field label="GitHub-Zugangsschlüssel (Token)" info="Erlaubt der App, in dein privates Daten-Repository zu schreiben. Bleibt nur auf diesem Gerät gespeichert." hint="Fine-grained Token, nur für das Daten-Repository, Recht „Contents: Read and write“. Anleitung in der README.">
            <TextInput type="password" value={token} onChange={setToken} placeholder="github_pat_…" />
          </Field>
          <Field label="Verschlüsselungs-Passwort" info="Verschlüsselt alle Daten vor dem Hochladen. Auf allen Geräten dasselbe. Geht es verloren, sind die Sync-Daten nicht wiederherstellbar." hint="Gut merken! Ohne dieses Passwort sind die Daten nicht wiederherstellbar."><TextInput type="password" value={pw} onChange={setPw} /></Field>
          <Field label="Passwort wiederholen" hint="Nur beim allerersten Gerät nötig."><TextInput type="password" value={pw2} onChange={setPw2} /></Field>
          {msg && <p className="rounded-xl bg-slate-100 p-2 text-sm">{msg}</p>}
          <Button onClick={connect} disabled={busy}>{busy ? 'Verbinde…' : 'Verbinden'}</Button>
        </div>
      )}
    </Card>
  );
}

function BackupCard() {
  const local = useLiveQuery(() => db.local.get('sync'), []);
  const [msg, setMsg] = useState<string>();
  const backup = async () => {
    const pw = local?.password ?? window.prompt('Passwort für die Backup-Datei (mind. 8 Zeichen):') ?? '';
    if (pw.length < 8) return setMsg('Abgebrochen: Passwort zu kurz.');
    const file = await encrypt(await exportAll(), pw);
    download(`coaching-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(file));
    await db.local.put({ ...(local ?? { id: 'sync' }), id: 'sync', lastBackupAt: Date.now() });
    setMsg('Backup gespeichert (verschlüsselt).');
  };
  const restore = async (f: File) => {
    try {
      const enc = JSON.parse(await f.text()) as EncFile;
      const pw = window.prompt('Passwort der Backup-Datei:') ?? '';
      const data = await decrypt<Parameters<typeof mergeData>[0]>(enc, pw);
      const n = await mergeData(data);
      setMsg(`${n} Datensätze übernommen (neuere Stände gewinnen, nichts wird überschrieben, was hier neuer ist).`);
    } catch (e) { setMsg((e as Error).message); }
  };
  return (
    <Card info="Zusätzliche Sicherung als Datei. Sie enthält Gesundheitsdaten, also sicher ablegen (z. B. verschlüsselter Ordner) und nicht per Mail verschicken." title="Backup-Datei (zusätzlich)">
      <p className="mb-3 text-sm text-slate-600">Mit aktiver Synchronisierung nicht nötig, aber als zusätzliche Sicherheit möglich. Die Datei ist verschlüsselt.</p>
      <div className="flex flex-wrap gap-2">
        <Button small variant="secondary" onClick={backup}>Backup herunterladen</Button>
        <label className="inline-flex cursor-pointer items-center rounded-xl px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">
          Backup laden<input type="file" accept=".json,application/json" className="hidden" onChange={e => e.target.files?.[0] && restore(e.target.files[0])} />
        </label>
      </div>
      {msg && <p className="mt-2 text-sm">{msg}</p>}
    </Card>
  );
}

function RetentionCard() {
  const s = useSettings();
  return (
    <Card info="Wie lange Daten nach dem Ende eines Coachings bleiben. Danach erinnert die App ans Löschen. DSGVO: Daten nicht länger als nötig aufbewahren." title="Löschfrist nach Coaching-Ende">
      <div className="space-y-2 text-sm">
        <Select value={String(s?.retention ?? 'verjaehrung')} onChange={v => saveSettings({ retention: (/^\d+$/.test(v) ? Number(v) : v) as never })}
          options={RETENTION_OPTIONS.map(o => ({ value: String(o.value), label: o.label }))} />
        <p className="text-slate-600">Ist ein Coaching beendet (Profil → „Coaching beenden“), zeigt die App ab diesem Zeitpunkt einen Hinweis zum Löschen. Gelöscht wird nie automatisch.</p>
        <p className="text-xs text-slate-500">Hintergrund: Nach Ende des Zwecks sind Daten zu löschen (Art. 5, 17 DSGVO). Behalten darf man sie, solange sie zur Abwehr von Ansprüchen nötig sind (Art. 17 Abs. 3 lit. e); die regelmäßige Verjährung ist 3 Jahre ab Jahresende (§§ 195, 199 BGB). Rechnungen (8 Jahre, § 147 AO) gehören nicht in diese App. Widerruft jemand die Einwilligung, sofort löschen. Keine Rechtsberatung: im Zweifel Datenschutz-Fachperson fragen.</p>
      </div>
    </Card>
  );
}

function CoachCard() {
  const s = useSettings();
  const [name, setName] = useState('');
  useEffect(() => setName(s?.coachName ?? ''), [s?.coachName]);
  const [formUrl, setFormUrl] = useState('');
  useEffect(() => setFormUrl(s?.formUrl ?? ''), [s?.formUrl]);
  const onLogo = (f: File) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 400 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = img.width * scale; c.height = img.height * scale;
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      saveSettings({ logoDataUrl: c.toDataURL('image/png') });
    };
    img.src = URL.createObjectURL(f);
  };
  return (
    <Card info="Name und Logo stehen auf allen PDFs: Fragebogen, Wochen-Bögen, Fahrplan und Berichte." title="Coach (für PDF)">
      <div className="space-y-3">
        <Field label="Name / Firma" info="Steht auf allen PDFs."><div className="flex gap-2"><TextInput value={name} onChange={setName} /><Button variant="secondary" onClick={() => saveSettings({ coachName: name })} disabled={name === (s?.coachName ?? '')}>Speichern</Button></div></Field>
        <Field label="Logo" info="Erscheint oben rechts auf allen PDFs." group>
          <div className="flex items-center gap-3">
            {s?.logoDataUrl && <img src={s.logoDataUrl} className="h-12 max-w-32 object-contain" alt="Logo" />}
            <label className="inline-flex cursor-pointer items-center rounded-xl px-3 py-1.5 text-sm font-medium ring-1 ring-slate-300 hover:bg-slate-50">
              Bild wählen<input type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && onLogo(e.target.files[0])} />
            </label>
            {s?.logoDataUrl && <Button small variant="ghost" onClick={() => saveSettings({ logoDataUrl: undefined })}>Entfernen</Button>}
          </div>
        </Field>
        <Field label="Formular-Adresse (für Links an Klienten)" info="Adresse der eigenen Formular-Seite (ohne Bezug zu dieser App). Ist sie eingetragen, gibt es beim Fragebogen und beim Wochen-Bogen zusätzlich „Link senden“. Die Daten stehen im Link hinter dem #, sie gehen an keinen Server.">
          <div className="flex gap-2"><TextInput value={formUrl} onChange={setFormUrl} placeholder="https://…" /><Button variant="secondary" onClick={() => saveSettings({ formUrl: formUrl.trim() || undefined })} disabled={formUrl.trim() === (s?.formUrl ?? '')}>Speichern</Button></div>
        </Field>
      </div>
    </Card>
  );
}

type Path = (string | number)[];
const getAt = (o: unknown, p: Path) => p.reduce<unknown>((a, k) => (a as Record<string, unknown>)?.[k as string], o);
const setAt = (o: Record<string, unknown>, p: Path, v: unknown): Record<string, unknown> => {
  const [k, ...rest] = p;
  const cur = (o?.[k as string] ?? {}) as Record<string, unknown>;
  return { ...o, [k as string]: rest.length ? setAt(cur, rest, v) : v };
};

const FIELDS: { label: string; path: Path; unit?: string; pct?: boolean; hint?: string }[] = [
  { label: 'kcal pro kg Gewichtsänderung', path: ['kcalPerKg'], unit: 'kcal' },
  { label: 'Verdauung (TEF)', path: ['tef'], pct: true, unit: '%' },
  { label: 'Alltagsbewegung ohne Schritte', path: ['dailyLifeNeatFactor'], pct: true, unit: '% BMR' },
  { label: 'Fett-Untergrenze Männer', path: ['fat', 'minPerKg', 'm'], unit: 'g/kg' },
  { label: 'Fett-Untergrenze Frauen', path: ['fat', 'minPerKg', 'f'], unit: 'g/kg' },
  { label: 'Protein Erhalt', path: ['protein', 'perKgBw', 'erhalt'], unit: 'g/kg' },
  { label: 'Protein Rekomp', path: ['protein', 'perKgBw', 'rekomp'], unit: 'g/kg' },
  { label: 'Protein Lean Bulk', path: ['protein', 'perKgBw', 'lean_bulk'], unit: 'g/kg' },
  { label: 'Protein Bulk', path: ['protein', 'perKgBw', 'bulk'], unit: 'g/kg' },
  { label: 'Protein harter Cut', path: ['protein', 'cutPerKgFfm', 'harter_cut'], unit: 'g/kg FFM' },
  { label: 'Protein normaler Cut', path: ['protein', 'cutPerKgFfm', 'normaler_cut'], unit: 'g/kg FFM' },
  { label: 'Protein leichter Cut', path: ['protein', 'cutPerKgFfm', 'leichter_cut'], unit: 'g/kg FFM' },
  { label: 'Ballaststoffe pro 1000 kcal', path: ['fiber', 'perThousandKcal'], unit: 'g' },
  { label: 'Trinken pro kg', path: ['water', 'mlPerKg'], unit: 'ml' },
  { label: 'FFMI-Limit Männer', path: ['ffmi', 'limit', 'm'] },
  { label: 'FFMI-Limit Frauen', path: ['ffmi', 'limit', 'f'] },
  { label: 'Muskelaufbau-Faktor Frauen', path: ['femaleMuscleFactor'] },
  { label: 'Lean Bulk: Mini-Cut ab KFA Männer', path: ['plan', 'corridor', 'lean', 'ceiling', 'm'], unit: '%' },
  { label: 'Lean Bulk: Mini-Cut ab KFA Frauen', path: ['plan', 'corridor', 'lean', 'ceiling', 'f'], unit: '%' },
  { label: 'Lean Bulk: Mini-Cut bis KFA Männer', path: ['plan', 'corridor', 'lean', 'floor', 'm'], unit: '%' },
  { label: 'Lean Bulk: Mini-Cut bis KFA Frauen', path: ['plan', 'corridor', 'lean', 'floor', 'f'], unit: '%' },
  { label: 'Bulk: Mini-Cut ab KFA Männer', path: ['plan', 'corridor', 'bulk', 'ceiling', 'm'], unit: '%' },
  { label: 'Bulk: Mini-Cut ab KFA Frauen', path: ['plan', 'corridor', 'bulk', 'ceiling', 'f'], unit: '%' },
  { label: '„Athletisch“ Ziel-KFA Männer', path: ['plan', 'athleticBf', 'm'], unit: '%' },
  { label: '„Athletisch“ Ziel-KFA Frauen', path: ['plan', 'athleticBf', 'f'], unit: '%' },
  { label: 'Diet Break (Wunsch) nach', path: ['plan', 'dietBreak', 'afterWeeks'], unit: 'Wochen' },
  { label: 'Max. Anpassung pro Schritt', path: ['adjust', 'maxStepKcal'], unit: 'kcal' },
];

function ConfigCard() {
  const s = useSettings();
  const cfg = useConfig();
  const ov = (s?.configOverrides ?? {}) as Record<string, unknown>;
  const setVal = (p: Path, v: number | undefined) => saveSettings({ configOverrides: setAt(ov, p, v) });
  const phases = cfg.phases;
  const setPhase = (i: number, patch: Partial<PhaseConfig>) => {
    const next = phases.map((p, j) => (j === i ? { ...p, ...patch } : p));
    saveSettings({ configOverrides: { ...ov, phases: next } });
  };
  const changed = Object.keys(ov).length > 0;
  return (
    <Card info="Die Stellschrauben der Berechnungen. Die Standardwerte stammen aus Studien oder Praxis-Erfahrung und sind auf der Methodik-Seite erklärt. Nur ändern, wenn du einen Grund hast. Gilt für alle Klienten." title="Berechnungs-Werte" action={changed && <Button small variant="ghost" onClick={() => window.confirm('Alle Werte auf Standard zurücksetzen?') && saveSettings({ configOverrides: {} })}>Auf Standard</Button>}>
      <p className="mb-3 text-sm text-slate-600">Änderungen wirken sofort auf alle Klienten. Standardwert jeweils grau darunter.</p>
      <div className="mb-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-500"><th>Phase</th><th>Rate %/Woche</th><th>Überschuss Anf./Fortg./Erf. (%)</th><th>Fett % kcal</th></tr></thead>
          <tbody>
            {phases.map((p, i) => (
              <tr key={p.id} className="border-t border-slate-100">
                <td className="py-1 pr-2">{p.label}</td>
                <td className="w-24 pr-2">{p.id.endsWith('_cut') ? <NumInput value={p.ratePctPerWeek} onChange={v => v != null && setPhase(i, { ratePctPerWeek: v })} /> : '–'}</td>
                <td className="pr-2">{p.surplusPct ? (
                  <div className="flex gap-1">
                    {(['anfaenger', 'fortgeschritten', 'erfahren'] as const).map(l => (
                      <NumInput key={l} value={Math.round(p.surplusPct![l] * 1000) / 10} onChange={v => v != null && setPhase(i, { surplusPct: { ...p.surplusPct!, [l]: v / 100 } })} />
                    ))}
                  </div>) : '–'}</td>
                <td className="w-20"><NumInput value={Math.round(p.fatPctOfKcal * 100)} onChange={v => v != null && setPhase(i, { fatPctOfKcal: v / 100 })} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map(f => {
          const cur = getAt(cfg, f.path) as number;
          const def = getAt(defaultConfig, f.path) as number;
          const shown = f.pct ? Math.round(cur * 1000) / 10 : cur;
          return (
            <Field key={f.path.join('.')} label={f.label} hint={`Standard: ${(f.pct ? def * 100 : def).toLocaleString('de-DE')}${f.unit ? ' ' + f.unit : ''}`}>
              <NumInput value={shown} unit={f.unit} onChange={v => v != null && setVal(f.path, f.pct ? v / 100 : v)} />
            </Field>
          );
        })}
      </div>
    </Card>
  );
}

function ThemeCard() {
  const { mode, setMode } = useTheme();
  return (
    <Card title="Darstellung">
      <Segmented<ThemeMode> value={mode} onChange={setMode} options={[
        { value: 'system', label: '📱 Nach Gerät' }, { value: 'dark', label: '🌙 Dunkel' }, { value: 'light', label: '☀️ Hell' },
      ]} />
      <p className="mt-2 text-xs text-slate-500">„Nach Gerät“ folgt automatisch dem Hell/Dunkel-Modus von iPhone bzw. Mac. Die PDF bleibt immer hell. Gilt nur für dieses Gerät.</p>
    </Card>
  );
}

export default function Settings() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Einstellungen</h1>
      <SyncCard />
      <div className="grid gap-4 md:grid-cols-2">
        <ThemeCard />
        <CoachCard />
      <RetentionCard />
        <BackupCard />
      </div>
      <ConfigCard />
    </div>
  );
}
