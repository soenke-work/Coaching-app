/**
 * Daten für das Browser-Formular im Link: alles steht hinter dem # (wird nie an einen Server geschickt).
 * JSON → komprimiert (deflate) → base64url. Ohne Abhängigkeiten, damit das Formular klein bleibt.
 */

const b64 = (bytes: Uint8Array) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));

async function pipe(bytes: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** 'z' = komprimiert, 'j' = nur base64 (falls der Browser keine Komprimierung kann) */
export async function encodePayload(data: unknown): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(data));
  if (typeof CompressionStream !== 'undefined') return 'z' + b64(await pipe(raw, new CompressionStream('deflate-raw')));
  return 'j' + b64(raw);
}

export async function decodePayload<T>(s: string): Promise<T> {
  const kind = s[0], body = unb64(s.slice(1));
  const raw = kind === 'z' ? await pipe(body, new DecompressionStream('deflate-raw')) : body;
  return JSON.parse(new TextDecoder().decode(raw)) as T;
}

/** Link zum Formular: Basis-Adresse aus den Einstellungen + #w=… (Wochen-Bogen) oder #f=… (Fragebogen) */
export function formLink(base: string, kind: 'w' | 'f', payload: string) {
  return `${base.trim().replace(/#.*$/, '')}#${kind}=${payload}`;
}
