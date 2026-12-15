/**
 * Loads the repo's Go code (rendezvous/cmd/wasm on the portfolio-demo branch) on demand.
 * The module ships gzipped; a host that already decodes it is detected by the magic bytes.
 */
import { url } from '~/lib/url';

/** gzip -9 size of peerlink.wasm, used when the host sends no Content-Length. */
export const WASM_GZ_BYTES = 1_076_441;

export interface FieldSpan { name: string; kind: string; start: number; end: number; value: string }
export interface Frame { to?: string; type: string; hex: string; fields: FieldSpan[] }
export interface RsStats { bytes_in: number; bytes_out: number; frames_out: number; unplugged: boolean }
export interface SendResult { sent: Frame; deliveries: Frame[]; closed: boolean; log: string[] | null; stats: RsStats }

export interface GoApi { call<T = unknown>(method: string, args?: object): Promise<T> }

declare global {
  interface Window { Go?: new () => { importObject: WebAssembly.Imports; run(i: WebAssembly.Instance): Promise<void> }; peerlinkGo?: { call(m: string, a: string): Promise<string> }; peerlinkGoReady?: () => void }
}

let pending: Promise<GoApi> | null = null;

function script(src: string) {
  return new Promise<void>((res, rej) => {
    const s = document.createElement('script');
    s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error(`could not load ${src}`));
    document.head.append(s);
  });
}

export function loadGo(progress: (got: number, total: number) => void): Promise<GoApi> {
  if (pending) return pending;
  pending = (async () => {
    if (!('WebAssembly' in window)) throw new Error('this browser has no WebAssembly');
    const [, res] = await Promise.all([
      window.Go ? Promise.resolve() : script(url('/peerlink/wasm_exec.js')),
      fetch(url('/peerlink/peerlink.wasm.gz')),
    ]);
    if (!res.ok || !res.body) throw new Error(`the module request failed (${res.status})`);
    const total = +(res.headers.get('content-length') ?? 0) || WASM_GZ_BYTES;
    const reader = res.body.getReader();
    const parts: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      parts.push(value); got += value.length; progress(got, total);
    }
    let bytes = new Uint8Array(got);
    let o = 0;
    for (const p of parts) { bytes.set(p, o); o += p.length; }
    if (bytes[0] === 0x1f && bytes[1] === 0x8b) {
      if (!('DecompressionStream' in window)) throw new Error('this browser cannot unpack gzip');
      const ds = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
      bytes = new Uint8Array(await new Response(ds).arrayBuffer());
    }
    const go = new window.Go!();
    const ready = new Promise<void>((r) => { window.peerlinkGoReady = r; });
    const { instance } = await WebAssembly.instantiate(bytes, go.importObject);
    go.run(instance).then(() => { pending = null; });
    await ready;
    return {
      async call<T>(method: string, args: object = {}) {
        return JSON.parse(await window.peerlinkGo!.call(method, JSON.stringify(args))) as T;
      },
    };
  })();
  pending.catch(() => { pending = null; });
  return pending;
}
