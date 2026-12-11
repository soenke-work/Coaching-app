/**
 * Coaching-Alltag: Check-in-Rhythmus, Warnsignale aus den Check-ins und Löschfrist.
 * Reine Funktionen (ohne Datenbank), Datumsangaben als JJJJ-MM-TT.
 */
import type { CheckInRecord, ClientRecord, PhaseRecord, SettingsRecord } from '../data/types';
import { defaultConfig, lowEnergyWarning, weekWeight } from './engine';

const DAY = 864e5;
export const addDays = (iso: string, d: number) => new Date(Date.parse(iso) + d * DAY).toISOString().slice(0, 10);
const diffDays = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

// ---------------------------------------------------------------------------
// Rhythmus

export type ScheduleStatus = 'start' | 'erledigt' | 'bald' | 'heute' | 'ueberfaellig';
export interface Schedule {
  /** nächster Check-in-Termin */
  nextDue: string;
  /** letzter Termin, der schon war (oder heute) */
  lastDue?: string;
  status: ScheduleStatus;
  overdueDays: number;
  /** Wochen-Bogen für den nächsten Termin noch nicht gesendet */
  sheetMissing: boolean;
}

/** Ein Check-in zählt für einen Termin, wenn er bis zu 3 Tage davor oder danach liegt */
const EARLY = 3;

export function anchorOf(c: Pick<ClientRecord, 'checkInAnchor' | 'createdAt'>) {
  return c.checkInAnchor ?? new Date(c.createdAt || Date.now()).toISOString().slice(0, 10);
}

export function checkInSchedule(client: Pick<ClientRecord, 'checkInAnchor' | 'createdAt' | 'sheetSentFor'>, checkIns: Pick<CheckInRecord, 'date'>[], today: string): Schedule {
  const anchor = anchorOf(client);
  const dates = checkIns.map(c => c.date);
  const doneFor = (due: string) => dates.some(d => d >= addDays(due, -EARLY) && d <= addDays(due, EARLY) && d <= today);
  const since = diffDays(anchor, today);
  let lastDue: string | undefined, nextDue: string;
  let status: ScheduleStatus, overdue = 0;
  if (since < 7) {
    nextDue = addDays(anchor, 7);
    status = doneFor(nextDue) ? 'erledigt' : diffDays(today, nextDue) <= 1 ? 'bald' : 'start';
    if (status === 'erledigt') nextDue = addDays(nextDue, 7);
  } else {
    lastDue = addDays(anchor, Math.floor(since / 7) * 7);
    nextDue = addDays(lastDue, 7);
    // erledigt, wenn um den Termin herum oder danach (verspätet) eingecheckt wurde
    if (doneFor(lastDue) || dates.some(d => d > lastDue! && d <= today)) {
      // schon (früh) für den nächsten Termin eingecheckt?
      if (doneFor(nextDue)) nextDue = addDays(nextDue, 7);
      status = diffDays(today, nextDue) <= 1 ? 'bald' : 'erledigt';
    } else if (lastDue === today) { status = 'heute'; nextDue = today; }
    else {
      // Termin verpasst: offen bleibt der letzte Termin
      overdue = diffDays(lastDue, today);
      status = 'ueberfaellig'; nextDue = lastDue;
    }
  }
  const sheetMissing = (status === 'erledigt' || status === 'start' || status === 'bald') && (!client.sheetSentFor || client.sheetSentFor < nextDue);
  return { nextDue, lastDue, status, overdueDays: overdue, sheetMissing };
}

// ---------------------------------------------------------------------------
// Warnsignale

export interface Signal {
  id: 'periode' | 'energie' | 'schlaf' | 'hunger' | 'tempo' | 'kcal' | 'leistung';
  level: 'achtung' | 'hinweis';
  title: string;
  text: string;
}

const isCutPhase = (p?: PhaseRecord) => !!p && p.targetRatePct < -0.1;
const phaseAt = (phases: PhaseRecord[], date: string) =>
  phases.filter(p => p.startDate < date && (!p.endDate || p.endDate >= date)).sort((a, b) => b.startDate.localeCompare(a.startDate))[0];
const fmt1 = (v: number) => v.toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/**
 * Warnsignale aus den letzten Check-ins (Hinweise für den Coach, keine Diagnose).
 * Grenzen [Praxis], Hintergründe in der Methodik.
 */
export function checkInSignals(opts: {
  checkIns: CheckInRecord[]; phases: PhaseRecord[]; sex?: 'm' | 'f'; cycleTracking?: boolean; today: string;
  /** für die Energieverfügbarkeit: fettfreie Masse und Trainingsverbrauch pro Tag */
  ffmKg?: number; exerciseKcalPerDay?: number;
}): Signal[] {
  const cis = [...opts.checkIns].sort((a, b) => a.date.localeCompare(b.date));
  const out: Signal[] = [];
  if (!cis.length) return out;
  const last = cis[cis.length - 1];
  // nur aktuelle Daten: letzter Check-in höchstens 21 Tage alt
  if (diffDays(last.date, opts.today) > 21) return out;
  const lastN = (n: number) => cis.slice(-n);
  const cut = isCutPhase(phaseAt(opts.phases, last.date));

  // Periode
  if (opts.sex === 'f' && opts.cycleTracking) {
    const answered = cis.filter(c => c.period != null);
    const lastPeriod = [...answered].reverse().find(c => c.period)?.date;
    const firstAnswer = answered[0]?.date;
    const ref = lastPeriod ?? firstAnswer;
    if (ref && answered.length >= 5) {
      const days = diffDays(ref, last.date);
      if (days >= 42) {
        const months = days >= 90;
        out.push({
          id: 'periode', level: months ? 'achtung' : 'hinweis',
          title: months ? 'Seit über 3 Monaten keine Periode' : `Seit ${Math.floor(days / 7)} Wochen keine Periode`,
          text: `${lastPeriod ? `Letzte Periode eingetragen am ${fmtD(lastPeriod)}.` : 'Seit Beginn der Eintragungen keine Periode.'} Ausbleibende Periode kann ein Zeichen für zu wenig Energie sein (RED-S), vor allem im Defizit mit viel Training. Normal bei Hormonspirale oder Pille im Langzyklus; Schwangerschaft ausschließen. ${months ? 'Ab 3 Monaten ärztlich abklären lassen und das Defizit verringern.' : 'Ansprechen; hält es an, ärztlich abklären lassen.'}`,
        });
      }
    }
  }

  // Energie dauerhaft niedrig
  const e3 = lastN(3);
  if (e3.length === 3 && e3.every(c => c.energy != null && c.energy <= 2)) {
    out.push({ id: 'energie', level: 'hinweis', title: 'Energie seit 3 Wochen niedrig', text: `Energie ${e3.map(c => c.energy).join(', ')} von 5.${cut ? ' Im Defizit: Tempo, Diet Break oder mehr Kohlenhydrate rund ums Training prüfen.' : ''} Auch Schlaf, Stress oder Krankheit möglich.` });
  }
  // Schlaf
  const s2 = lastN(2);
  if (s2.length === 2 && s2.every(c => c.sleepHours != null && c.sleepHours < 6)) {
    out.push({ id: 'schlaf', level: 'hinweis', title: 'Schlaf unter 6 Stunden', text: `Ø ${s2.map(c => fmt1(c.sleepHours!)).join(' und ')} Std. in den letzten 2 Wochen. Wenig Schlaf erhöht Hunger und verschlechtert im Defizit das Verhältnis von Fett- zu Muskelverlust.` });
  }
  // Hunger im Cut
  if (cut && s2.length === 2 && s2.every(c => c.hunger === 5)) {
    out.push({ id: 'hunger', level: 'hinweis', title: 'Starker Hunger seit 2 Wochen', text: 'Hunger 5 von 5 im Defizit. Ballaststoffe, Protein und Volumen prüfen; hält es an, Tempo senken oder Diet Break einplanen.' });
  }
  // Abnahme zu schnell (nicht in den ersten 2 Wochen einer Phase: Wasser)
  const ph = phaseAt(opts.phases, last.date);
  if (ph && cis.length >= 3) {
    const [a, b, c] = cis.slice(-3);
    const rate = (x: CheckInRecord, y: CheckInRecord) => {
      const wx = weekWeight(x), wy = weekWeight(y), d = diffDays(x.date, y.date);
      return wx && wy && d >= 4 ? ((wy - wx) / wx / (d / 7)) * 100 : undefined;
    };
    const r1 = rate(a, b), r2 = rate(b, c);
    const limit = Math.min(ph.targetRatePct - 0.5, -1.0);
    if (r1 != null && r2 != null && a.date >= addDays(ph.startDate, 14) && r1 < limit && r2 < limit) {
      out.push({ id: 'tempo', level: r1 < -1.5 && r2 < -1.5 ? 'achtung' : 'hinweis', title: 'Abnahme schneller als geplant', text: `${fmt1(r1)} und ${fmt1(r2)} % pro Woche, geplant ${fmt1(ph.targetRatePct)} %. Isst die Person genug? Zu schnelles Abnehmen kostet bei Schlanken eher Muskeln; Kalorien eher anheben.` });
    }
  }
  // 2 Wochen sehr wenig gegessen: Energieverfügbarkeit (mit KFA) bzw. absolute Untergrenze [Praxis]
  if (opts.sex && s2.length === 2 && s2.every(c => c.avgKcal != null)) {
    const warn = s2.map(c => lowEnergyWarning({ kcal: c.avgKcal!, sex: opts.sex!, exerciseKcalPerDay: opts.exerciseKcalPerDay ?? 0, ffmKg: opts.ffmKg }));
    if (warn.every(Boolean)) {
      const kcalTxt = s2.map(c => Math.round(c.avgKcal! / 10) * 10).join(' und ');
      out.push(opts.ffmKg
        ? { id: 'kcal', level: 'hinweis', title: 'Energieverfügbarkeit niedrig', text: `Ø ${kcalTxt} kcal gegessen: nach Abzug des Trainings bleiben unter 30 kcal pro kg fettfreie Masse. Das erhöht auf Dauer das Risiko für RED-S (Hormone, Periode, Knochen, Leistung). Entweder wird zu wenig gegessen oder unvollständig getrackt; beides ansprechen.` }
        : { id: 'kcal', level: 'hinweis', title: 'Sehr wenig gegessen', text: `Ø ${kcalTxt} kcal, unter ${defaultConfig.minKcal[opts.sex].toLocaleString('de-DE')} kcal. Entweder wird zu wenig gegessen oder unvollständig getrackt; beides ansprechen.` });
    }
  }
  // Leistung fällt
  if (e3.length === 3 && e3.every(c => c.performance === 'schlechter')) {
    out.push({ id: 'leistung', level: 'hinweis', title: 'Trainingsleistung 3 Wochen schlechter', text: `${cut ? 'Im Defizit teils normal, aber 3 Wochen in Folge spricht für zu wenig Erholung oder zu großes Defizit.' : 'Erholung, Schlaf, Stress und Trainingsvolumen prüfen.'}` });
  }
  return out.sort((x, y) => (x.level === y.level ? 0 : x.level === 'achtung' ? -1 : 1));
}
const fmtD = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`;

// ---------------------------------------------------------------------------
// Löschfrist

export const RETENTION_OPTIONS: { value: NonNullable<SettingsRecord['retention']>; label: string }[] = [
  { value: 'verjaehrung', label: 'Ende des 3. Jahres nach Coaching-Ende (Verjährung)' },
  { value: 12, label: '12 Monate nach Coaching-Ende' },
  { value: 6, label: '6 Monate nach Coaching-Ende' },
  { value: 'sofort', label: 'Direkt nach Coaching-Ende' },
];

/** Ab wann die Daten eines beendeten Coachings gelöscht werden sollten */
export function deleteFrom(endedAt: string, rule: SettingsRecord['retention'] = 'verjaehrung'): string {
  if (rule === 'sofort') return endedAt;
  if (rule === 'verjaehrung') return `${Number(endedAt.slice(0, 4)) + 4}-01-01`; // Frist endet mit Ablauf des 3. Jahres nach Jahresende
  const d = new Date(endedAt + 'T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + rule);
  return d.toISOString().slice(0, 10);
}

/** Keine Check-ins mehr seit so vielen Tagen: fragen, ob das Coaching beendet ist */
export const INACTIVE_DAYS = 60;
