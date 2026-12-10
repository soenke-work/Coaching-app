import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '../data/db';
import { mergeConfig } from '../data/compute';

export function useSettings() {
  return useLiveQuery(() => db.settings.get('settings'), []);
}

export function useConfig() {
  const s = useSettings();
  return useMemo(() => mergeConfig(s?.configOverrides), [s?.configOverrides]);
}

export function useClientData(id: string | undefined) {
  return useLiveQuery(async () => {
    if (!id) return null;
    const client = await db.clients.get(id);
    if (!client || client.deletedAt) return null;
    const checkIns = (await db.checkIns.where('clientId').equals(id).toArray()).filter(c => !c.deletedAt).sort((a, b) => a.date.localeCompare(b.date));
    const phases = (await db.phases.where('clientId').equals(id).toArray()).filter(p => !p.deletedAt).sort((a, b) => a.startDate.localeCompare(b.startDate));
    return { client, checkIns, phases };
  }, [id]);
}
