import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/** Simuliertes GitHub-Contents-API (eine Datei mit SHA-Versionierung) */
function fakeGitHub() {
  const store: { content?: string; sha?: string; n: number } = { n: 0 };
  return {
    store,
    fetch: vi.fn(async (url: string, init?: RequestInit) => {
      const u = new URL(url);
      if (u.pathname === '/repos/me/daten') return new Response('{}', { status: 200 });
      if (!u.pathname.endsWith('/contents/daten.enc.json')) return new Response('', { status: 404 });
      if (!init?.method || init.method === 'GET') {
        if (!store.content) return new Response('{}', { status: 404 });
        return new Response(JSON.stringify({ content: store.content, sha: store.sha }), { status: 200 });
      }
      const body = JSON.parse(init.body as string);
      if ((store.sha ?? undefined) !== (body.sha ?? undefined)) return new Response('{}', { status: 409 });
      store.content = body.content; store.sha = 'sha' + ++store.n;
      return new Response('{}', { status: 200 });
    }),
  };
}

async function freshModules() {
  vi.resetModules();
  const dbm = await import('../db');
  const sync = await import('../sync');
  return { dbm, sync };
}

describe('Verschlüsselung', () => {
  it('ver- und entschlüsselt, falsches Passwort scheitert', async () => {
    const { sync } = await freshModules();
    const enc = await sync.encrypt({ a: 1, text: 'Gesundheitsdaten' }, 'geheim123');
    expect(JSON.stringify(enc)).not.toContain('Gesundheitsdaten');
    expect(await sync.decrypt(enc, 'geheim123')).toEqual({ a: 1, text: 'Gesundheitsdaten' });
    await expect(sync.decrypt(enc, 'falsch')).rejects.toThrow(/Passwort falsch/);
  });
});

describe('Synchronisierung zwischen zwei Geräten', () => {
  let gh: ReturnType<typeof fakeGitHub>;
  beforeEach(() => {
    gh = fakeGitHub();
    vi.stubGlobal('fetch', gh.fetch);
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true });
  });

  it('Mac lädt hoch, iPhone holt, Änderungen fließen zurück, neuerer Stand gewinnt', async () => {
    // Gerät A (Mac)
    const A = await freshModules();
    await A.dbm.db.delete(); await A.dbm.db.open();
    await A.dbm.db.local.put({ id: 'sync', githubToken: 't', repo: 'me/daten', password: 'passwort1' });
    await A.dbm.db.clients.put({ id: 'c1', name: 'Anna', createdAt: 1, updatedAt: 100, profile: {} as never });
    await A.sync.syncNow();
    expect(A.sync.getSyncState().status).toBe('ok');
    expect(gh.store.content).toBeTruthy();
    const raw = atob(gh.store.content!);
    expect(raw).not.toContain('Anna'); // verschlüsselt
    const snapshotA = await A.dbm.exportAll();
    A.dbm.db.close();

    // Gerät B (iPhone): eigene leere Datenbank
    const B = await freshModules();
    await B.dbm.db.delete(); await B.dbm.db.open();
    await B.dbm.db.local.put({ id: 'sync', githubToken: 't', repo: 'me/daten', password: 'passwort1' });
    await B.sync.syncNow();
    expect((await B.dbm.db.clients.get('c1'))?.name).toBe('Anna');
    // B ändert den Namen und legt einen Check-in an
    await B.dbm.db.clients.put({ ...(await B.dbm.db.clients.get('c1'))!, name: 'Anna B.', updatedAt: 200 });
    await B.dbm.db.checkIns.put({ id: 'ci1', clientId: 'c1', date: '2026-12-01', weightKg: 70, updatedAt: 200 });
    await B.sync.syncNow();
    B.dbm.db.close();

    // A wieder: holt Änderungen
    const A2 = await freshModules();
    await A2.dbm.db.delete(); await A2.dbm.db.open();
    await A2.dbm.mergeData(snapshotA);
    await A2.dbm.db.local.put({ id: 'sync', githubToken: 't', repo: 'me/daten', password: 'passwort1' });
    await A2.sync.syncNow();
    expect((await A2.dbm.db.clients.get('c1'))?.name).toBe('Anna B.');
    expect(await A2.dbm.db.checkIns.get('ci1')).toBeTruthy();
    A2.dbm.db.close();
  });

  it('falsches Passwort auf zweitem Gerät gibt Fehler und überschreibt nichts', async () => {
    const A = await freshModules();
    await A.dbm.db.delete(); await A.dbm.db.open();
    await A.dbm.db.local.put({ id: 'sync', githubToken: 't', repo: 'me/daten', password: 'richtig123' });
    await A.dbm.db.clients.put({ id: 'c1', name: 'X', createdAt: 1, updatedAt: 1, profile: {} as never });
    await A.sync.syncNow();
    const before = gh.store.content;
    A.dbm.db.close();
    const B = await freshModules();
    await B.dbm.db.delete(); await B.dbm.db.open();
    await B.dbm.db.local.put({ id: 'sync', githubToken: 't', repo: 'me/daten', password: 'falsch12345' });
    await B.sync.syncNow();
    expect(B.sync.getSyncState().status).toBe('fehler');
    expect(gh.store.content).toBe(before);
    B.dbm.db.close();
  });
});
