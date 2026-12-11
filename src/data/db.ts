import Dexie, { type Table } from 'dexie';
import type { CheckInRecord, ClientRecord, LocalSecret, PhaseRecord, SettingsRecord, WorkoutRecord } from './types';

export class CoachDB extends Dexie {
  clients!: Table<ClientRecord, string>;
  checkIns!: Table<CheckInRecord, string>;
  phases!: Table<PhaseRecord, string>;
  settings!: Table<SettingsRecord, string>;
  workouts!: Table<WorkoutRecord, string>;
  local!: Table<LocalSecret, string>;
  constructor() {
    super('coaching-app');
    this.version(1).stores({
      clients: 'id, name, updatedAt, deletedAt',
      checkIns: 'id, clientId, date, updatedAt, deletedAt, [clientId+date]',
      phases: 'id, clientId, startDate, updatedAt, deletedAt',
      settings: 'id, updatedAt',
      local: 'id',
    });
    this.version(2).stores({
      workouts: 'id, clientId, start, updatedAt, deletedAt',
    });
  }
}

export const db = new CoachDB();

/** Wird nach jeder Änderung aufgerufen (für Auto-Sync) */
type Listener = () => void;
const listeners = new Set<Listener>();
export const onDataChanged = (l: Listener) => { listeners.add(l); return () => listeners.delete(l); };
const notify = () => listeners.forEach(l => l());

export const newId = () => crypto.randomUUID();
export const now = () => Date.now();
export const todayIso = () => new Date().toISOString().slice(0, 10);

export async function saveClient(c: ClientRecord) { await db.clients.put({ ...c, updatedAt: now() }); notify(); }
export async function saveCheckIn(c: CheckInRecord) { await db.checkIns.put({ ...c, updatedAt: now() }); notify(); }
/** Trainings speichern; schon vorhandene (gleiche id) bleiben unverändert, außer replace. Gibt die Anzahl neuer zurück. */
export async function saveWorkouts(ws: WorkoutRecord[], opts: { replace?: boolean } = {}) {
  let added = 0;
  await db.transaction('rw', db.workouts, async () => {
    for (const w of ws) {
      const cur = await db.workouts.get(w.id);
      if (cur && !cur.deletedAt && !opts.replace) continue;
      if (!cur || cur.deletedAt) added++;
      await db.workouts.put({ ...w, deletedAt: undefined, updatedAt: now() });
    }
  });
  notify();
  return added;
}
export async function deleteWorkout(id: string) {
  await db.workouts.put({ id, clientId: '', key: '', day: '', start: '', source: 'manuell', sets: [], updatedAt: now(), deletedAt: now() }); notify();
}
export async function savePhase(p: PhaseRecord) { await db.phases.put({ ...p, updatedAt: now() }); notify(); }
export async function saveSettings(s: Partial<SettingsRecord>) {
  const cur = (await db.settings.get('settings')) ?? { id: 'settings', updatedAt: 0 };
  await db.settings.put({ ...cur, ...s, id: 'settings', updatedAt: now() }); notify();
}

/** Weiches Löschen (für Sync), Inhalte werden dabei entfernt (Datenschutz) */
export async function deleteCheckIn(id: string) {
  await db.checkIns.put({ id, clientId: '', date: '', updatedAt: now(), deletedAt: now() }); notify();
}
export async function deletePhase(id: string) {
  const p = await db.phases.get(id);
  if (p) await db.phases.put({ id, clientId: '', phase: p.phase, startDate: '', kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, targetRatePct: 0, adjustments: [], updatedAt: now(), deletedAt: now() });
  notify();
}
/** Klient komplett löschen inkl. aller Check-ins und Phasen. Personendaten werden überschrieben. */
export async function deleteClientCompletely(id: string) {
  const t = now();
  await db.transaction('rw', [db.clients, db.checkIns, db.phases, db.workouts], async () => {
    const ws = await db.workouts.where('clientId').equals(id).primaryKeys();
    for (const wid of ws) await db.workouts.put({ id: wid, clientId: '', key: '', day: '', start: '', source: 'manuell', sets: [], updatedAt: t, deletedAt: t });
    const cis = await db.checkIns.where('clientId').equals(id).primaryKeys();
    for (const cid of cis) await db.checkIns.put({ id: cid, clientId: '', date: '', updatedAt: t, deletedAt: t });
    const ps = await db.phases.where('clientId').equals(id).toArray();
    for (const p of ps) await db.phases.put({ id: p.id, clientId: '', phase: p.phase, startDate: '', kcal: 0, proteinG: 0, fatG: 0, carbsG: 0, targetRatePct: 0, adjustments: [], updatedAt: t, deletedAt: t });
    await db.clients.put({ id, name: '', createdAt: 0, profile: {} as never, updatedAt: t, deletedAt: t });
  });
  notify();
}

export interface ExportData {
  app: 'coaching-app';
  version: 1;
  exportedAt: string;
  clients: ClientRecord[];
  checkIns: CheckInRecord[];
  phases: PhaseRecord[];
  settings: SettingsRecord[];
  /** ab App-Version mit Training; ältere Sicherungen haben es nicht */
  workouts?: WorkoutRecord[];
}

export async function exportAll(): Promise<ExportData> {
  return {
    app: 'coaching-app', version: 1, exportedAt: new Date().toISOString(),
    clients: await db.clients.toArray(), checkIns: await db.checkIns.toArray(),
    phases: await db.phases.toArray(), settings: await db.settings.toArray(),
    workouts: await db.workouts.toArray(),
  };
}

/** Datenexport eines Klienten (DSGVO Art. 15/20) */
export async function exportClient(id: string) {
  return {
    exportedAt: new Date().toISOString(),
    client: await db.clients.get(id),
    checkIns: (await db.checkIns.where('clientId').equals(id).toArray()).filter(c => !c.deletedAt),
    phases: (await db.phases.where('clientId').equals(id).toArray()).filter(p => !p.deletedAt),
    workouts: (await db.workouts.where('clientId').equals(id).toArray()).filter(w => !w.deletedAt),
  };
}

/** Zusammenführen: pro Datensatz gewinnt der neuere Stand. Gibt die Anzahl geänderter Datensätze zurück. */
export async function mergeData(data: Omit<ExportData, 'app' | 'version' | 'exportedAt'>, opts: { silent?: boolean } = {}): Promise<number> {
  let changed = 0;
  await db.transaction('rw', [db.clients, db.checkIns, db.phases, db.settings, db.workouts], async () => {
    const pairs: [Table<{ id: string; updatedAt: number }, string>, { id: string; updatedAt: number }[]][] = [
      [db.clients as never, data.clients ?? []], [db.checkIns as never, data.checkIns ?? []],
      [db.phases as never, data.phases ?? []], [db.settings as never, data.settings ?? []],
      [db.workouts as never, data.workouts ?? []],
    ];
    for (const [table, rows] of pairs) {
      for (const r of rows) {
        const cur = await table.get(r.id);
        if (!cur || cur.updatedAt < r.updatedAt) { await table.put(r); changed++; }
      }
    }
  });
  if (changed && !opts.silent) notify();
  return changed;
}

export const alive = <T extends SyncBaseLike>(rows: T[]) => rows.filter(r => !r.deletedAt);
type SyncBaseLike = { deletedAt?: number };
