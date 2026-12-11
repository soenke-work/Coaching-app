/**
 * Verschlüsselte Synchronisierung über ein privates GitHub-Repository.
 * Die Daten werden auf dem Gerät mit AES-GCM verschlüsselt (Schlüssel per PBKDF2 aus dem Passwort),
 * GitHub sieht nur unlesbaren Text. Zusammenführung pro Datensatz nach „zuletzt geändert“.
 */
import { db, exportAll, mergeData, onDataChanged, type ExportData } from './db';

const FILE = 'daten.enc.json';
const ITER = 250_000;

const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function deriveKey(password: string, salt: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: salt as BufferSource, iterations: ITER, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export interface EncFile { v: 1; salt: string; iv: string; data: string; }

export async function encrypt(obj: unknown, password: string): Promise<EncFile> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(password, salt);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(obj)));
  return { v: 1, salt: b64(salt), iv: b64(iv), data: b64(ct) };
}

export async function decrypt<T>(f: EncFile, password: string): Promise<T> {
  const key = await deriveKey(password, unb64(f.salt));
  try {
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) as BufferSource }, key, unb64(f.data) as BufferSource);
    return JSON.parse(new TextDecoder().decode(pt));
  } catch {
    throw new Error('Passwort falsch oder Datei beschädigt.');
  }
}

// ---------- GitHub ----------
interface Remote { content?: EncFile; sha?: string }

async function gh(path: string, token: string, init: RequestInit = {}) {
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(init.headers ?? {}) },
    cache: 'no-store',
  });
  return res;
}

async function readRemote(token: string, repo: string): Promise<Remote> {
  const res = await gh(`/repos/${repo}/contents/${FILE}?t=${Date.now()}`, token);
  if (res.status === 404) {
    const r2 = await gh(`/repos/${repo}`, token);
    if (r2.status === 404) throw new Error(`Repository „${repo}“ nicht gefunden oder Schlüssel hat keinen Zugriff.`);
    if (r2.status === 401) throw new Error('GitHub-Schlüssel ungültig oder abgelaufen.');
    return {};
  }
  if (res.status === 401) throw new Error('GitHub-Schlüssel ungültig oder abgelaufen.');
  if (!res.ok) throw new Error(`GitHub-Fehler ${res.status}`);
  const j = await res.json();
  const raw = new TextDecoder().decode(unb64(j.content.replace(/\n/g, '')));
  return { content: JSON.parse(raw), sha: j.sha };
}

async function writeRemote(token: string, repo: string, file: EncFile, sha?: string) {
  const body = { message: `Sync ${new Date().toISOString()}`, content: b64(new TextEncoder().encode(JSON.stringify(file))), sha };
  const res = await gh(`/repos/${repo}/contents/${FILE}`, token, { method: 'PUT', body: JSON.stringify(body) });
  if (res.status === 409 || res.status === 422) return false; // jemand anderes hat zwischendurch geschrieben
  if (!res.ok) throw new Error(`Hochladen fehlgeschlagen (${res.status}): ${(await res.json().catch(() => ({}))).message ?? ''}`);
  return true;
}

// ---------- Ablauf ----------
export type SyncState = { status: 'aus' | 'laeuft' | 'ok' | 'fehler' | 'offline'; message?: string; at?: number };
let state: SyncState = { status: 'aus' };
const subs = new Set<(s: SyncState) => void>();
const setState = (s: SyncState) => { state = s; subs.forEach(f => f(s)); };
export const getSyncState = () => state;
export const subscribeSync = (f: (s: SyncState) => void) => { subs.add(f); return () => { subs.delete(f); }; };

let running: Promise<void> | null = null;
let again = false;

/** Holen → zusammenführen → (falls lokal Neueres) hochladen */
export function syncNow(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      do {
        again = false;
        await syncOnce();
      } while (again);
    } finally { running = null; }
  })();
  return running;
}

async function syncOnce() {
  const local = await db.local.get('sync');
  if (!local?.githubToken || !local.repo || !local.password) { setState({ status: 'aus' }); return; }
  if (!navigator.onLine) { setState({ status: 'offline', message: 'Kein Internet – wird nachgeholt.' }); return; }
  setState({ status: 'laeuft' });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const remote = await readRemote(local.githubToken, local.repo);
      let remoteData: ExportData | undefined;
      if (remote.content) remoteData = await decrypt<ExportData>(remote.content, local.password);
      if (remoteData) await mergeData(remoteData, { silent: true });
      const mine = await exportAll();
      // Hochladen nur, wenn lokal etwas neuer/anders ist als remote
      if (remoteData && !hasNewer(mine, remoteData)) break;
      const ok = await writeRemote(local.githubToken, local.repo, await encrypt(mine, local.password), remote.sha);
      if (ok) break;
    }
    await db.local.update('sync', { lastSyncAt: Date.now() });
    setState({ status: 'ok', at: Date.now() });
  } catch (e) {
    setState({ status: 'fehler', message: (e as Error).message });
  }
}

function hasNewer(a: ExportData, b: ExportData) {
  const idx = (rows: { id: string; updatedAt: number }[]) => new Map(rows.map(r => [r.id, r.updatedAt]));
  for (const k of ['clients', 'checkIns', 'phases', 'settings', 'workouts'] as const) {
    const m = idx(b[k] ?? []);
    for (const r of a[k] ?? []) { const t = m.get(r.id); if (t == null || t < r.updatedAt) return true; }
  }
  return false;
}

/** Zugangsdaten testen: entschlüsseln vorhandener Daten mit dem Passwort */
export async function testConnection(token: string, repo: string, password: string) {
  const remote = await readRemote(token, repo);
  if (remote.content) await decrypt(remote.content, password);
  return { existing: !!remote.content };
}

let timer: ReturnType<typeof setTimeout> | undefined;
let started = false;
/** Auto-Sync: beim Start, nach Änderungen (3 s verzögert), beim Zurückkehren in die App und wenn wieder online */
export function startAutoSync() {
  if (started) return; started = true;
  syncNow();
  onDataChanged(() => { clearTimeout(timer); timer = setTimeout(() => syncNow(), 3000); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 5 * 60 * 1000);
}
