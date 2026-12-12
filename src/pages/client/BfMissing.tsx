import { useState } from 'react';
import { saveClient, todayIso } from '../../data/db';
import type { ClientRecord } from '../../data/types';
import { ageAt, deurenbergBf, navyBodyFat, type BfMethod } from '../../lib/engine';
import { Button, Card, Field, NumInput, Select, n1 } from '../../ui/kit';
import { bfMethodOptions } from '../ClientForm';

/** Navy-KFA aus den Profil-Umfängen (Männer: Größe, Hals, Bauch; Frauen zusätzlich Hüfte) */
export function navyFromProfile(p: ClientRecord['profile']): number | undefined {
  try {
    if (p.sex && p.heightCm && p.neckCm && p.waistCm && (p.sex === 'm' || p.hipCm)) return navyBodyFat(p.sex, p.heightCm, p.neckCm, p.waistCm, p.hipCm);
  } catch { /* ungültig */ }
  return undefined;
}

/** Kein KFA: nicht still aus dem BMI schätzen, sondern nachfragen */
export function BfMissingCard({ client }: { client: ClientRecord }) {
  const p = client.profile;
  const navy = navyFromProfile(p);
  const [bf, setBf] = useState<number | undefined>(navy != null ? Math.round(navy * 10) / 10 : undefined);
  const [method, setMethod] = useState<BfMethod | undefined>(navy != null ? 'navy' : undefined);
  const est = p.heightCm && p.weightKg && p.birthDate ? deurenbergBf(p.sex, p.weightKg / (p.heightCm / 100) ** 2, ageAt(p.birthDate, new Date())) : undefined;
  const save = () => bf != null && saveClient({ ...client, profile: { ...p, bodyFatPct: bf, bodyFatMethod: method, bodyFatSetAt: todayIso() } });
  return (
    <Card title="⚠️ KFA fehlt" info="Der Ziel-Planer braucht den Körperfettanteil: Abnehm-Tempo, Muskelaufbau, Protein und KFA-Grenzen hängen davon ab.">
      <p className="text-sm text-slate-600">Ohne Körperfettanteil plant die App nicht. Bitte messen (Caliper, Navy-Umfänge, DEXA, Körperfettwaage) und hier eintragen.</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <Field label="Körperfett (KFA)"><NumInput value={bf} onChange={setBf} unit="%" /></Field>
        <Field label="Messmethode"><Select value={method} onChange={setMethod} options={bfMethodOptions} /></Field>
      </div>
      {navy != null && <p className="mt-2 text-xs text-slate-500">Aus den Umfängen im Profil (Navy): {n1(navy)} %.{p.sex === 'm' && navy < 10 && ' Navy unterschätzt schlanke, trainierte Männer oft um einige Prozentpunkte: lieber gegenprüfen.'}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button small disabled={bf == null} onClick={save}>KFA speichern</Button>
        {est != null && (
          <Button small variant="ghost" onClick={() => saveClient({ ...client, profile: { ...p, allowBfEstimate: true } })}>
            Mit BMI-Schätzung planen (ca. {n1(est)} %)
          </Button>
        )}
      </div>
      {est != null && <p className="mt-2 text-xs text-slate-500">Die BMI-Schätzung (Deurenberg 1991) ist bei trainierten oder muskulösen Menschen deutlich zu hoch und nur eine Notlösung [Studie].</p>}
    </Card>
  );
}
