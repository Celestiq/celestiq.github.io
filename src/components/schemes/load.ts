/** One shared download of the search index for every island on the page. Nothing here blocks the first paint. */
import { url } from '~/lib/url';
import { loadIndex, type Index, type Meta, type Record5 } from './engine';

let once: Promise<Index> | null = null;

export function index(): Promise<Index> {
  once ??= Promise.all([
    fetch(url('/schemes/ix/meta.json')).then((r) => { if (!r.ok) throw new Error('meta'); return r.json() as Promise<Meta>; }),
    fetch(url('/schemes/ix/post.bin')).then((r) => { if (!r.ok) throw new Error('post'); return r.arrayBuffer(); }),
  ]).then(([meta, buf]) => loadIndex(meta, new Uint8Array(buf)))
    .catch((e) => { once = null; throw e; });
  return once;
}

/** Start the download when the browser is idle, so the hero draws first. */
export function warm() {
  const go = () => { index().catch(() => {}); };
  if ('requestIdleCallback' in window) (window as Window & { requestIdleCallback: (f: () => void, o?: { timeout: number }) => void }).requestIdleCallback(go, { timeout: 1500 });
  else setTimeout(go, 300);
}

const shards = new Map<number, Promise<string[][]>>();
export async function record(d: number): Promise<Record5> {
  const s = Math.floor(d / 64);
  if (!shards.has(s)) shards.set(s, fetch(url(`/schemes/ix/d/${String(s).padStart(2, '0')}.json`)).then((r) => { if (!r.ok) throw new Error('shard'); return r.json(); }));
  try {
    const [u, details, benefits, eligibility, documents] = (await shards.get(s)!)[d % 64];
    return { url: u, details, benefits, eligibility, documents };
  } catch (e) { shards.delete(s); throw e; }
}

export const N = 3148;
