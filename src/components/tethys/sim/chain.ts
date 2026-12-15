/**
 * The decision log's hash chain, computed in the browser with WebCrypto SHA-256.
 * hash = SHA-256(prev_hash + canonical JSON of {seq, at, command, device, key, kind, actor, detail}),
 * the first entry's prev_hash is 64 zeros. Same formula as the Tethys server.
 */
export const GENESIS = '0'.repeat(64);

export interface Entry {
  seq: number;
  at: string;
  command: string | null;
  device: string | null;
  key: string | null;
  kind: string;
  actor: string;
  /** Canonical JSON text, as stored. The visitor may edit it. */
  detail: string;
  prev_hash: string;
  hash: string;
}

export function canonical(v: unknown): string {
  if (v === null || typeof v !== 'object') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`).join(',')}}`;
}

export async function sha256(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** null when the detail is no longer valid JSON (the server's verify treats that as a mismatch). */
export async function entryHash(prev: string, e: Omit<Entry, 'prev_hash' | 'hash'>): Promise<string | null> {
  let detail: unknown;
  try { detail = JSON.parse(e.detail); } catch { return null; }
  const body = { seq: e.seq, at: e.at, command: e.command, device: e.device, key: e.key, kind: e.kind, actor: e.actor, detail };
  return sha256(prev + canonical(body));
}

export type Verdict =
  | { ok: true; entries: number; head: string }
  | { ok: false; entries: number; broken: number; problem: string; stored?: string; recomputed?: string | null };

/** Walks the chain as the server's verify does and names the first broken entry. */
export async function verify(rows: Entry[], onStep?: (seq: number) => Promise<void> | void): Promise<Verdict> {
  let prev = GENESIS, expected = 1, count = 0;
  for (const r of rows) {
    count++;
    if (onStep) await onStep(r.seq);
    if (r.seq !== expected) return { ok: false, entries: count, broken: r.seq, problem: `entry ${expected} is missing (the next one is ${r.seq})` };
    if (r.prev_hash !== prev) return { ok: false, entries: count, broken: r.seq, problem: `entry ${r.seq} doesn't follow on from entry ${r.seq - 1}: entry ${r.seq - 1} was rewritten, or entry ${r.seq}'s link was` };
    const again = await entryHash(prev, r);
    if (again !== r.hash) return { ok: false, entries: count, broken: r.seq, problem: `entry ${r.seq} was changed after it was written (its contents don't match its hash)`, stored: r.hash, recomputed: again };
    prev = r.hash;
    expected = r.seq + 1;
  }
  return { ok: true, entries: count, head: prev };
}
