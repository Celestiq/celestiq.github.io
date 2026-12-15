/** The bytes of one packet, with each field marked. Tap a field or a byte to pair them up. */
import { useState } from 'preact/hooks';
import type { Packet } from './scenario';
import type { FieldSpan } from './go';

const KIND: Record<string, string> = { len: 'k-len', len8: 'k-len', len16: 'k-len', count: 'k-len', type: 'k-type', id: 'k-id', name: 'k-str', u16: 'k-num', cred: 'k-num', cand: 'k-cand', data: 'k-data' };

function origin(p: Packet) {
  if (p.frame && p.from === 'rs') return 'The PeerLink server wrote this frame. My Go server code chose where it goes, and my Go codec built it, in this tab.';
  if (p.frame) return 'My Go codec built this frame in this tab. On a device, my C code writes the same bytes.';
  if (p.kind === 'data') return 'The message bytes, as the app hands them over. They cross without encryption in this version.';
  return 'Simulated. On a device, libjuice builds this STUN message. This page shows where it goes, without its bytes.';
}

export default function Inspector({ packet, names }: { packet: Packet | null; names: Record<string, string> }) {
  const [hl, setHl] = useState<number | null>(null);
  if (!packet) return <p>Choose a packet to read its bytes.</p>;
  const p = packet;
  const hex = p.frame?.hex ?? p.payload ?? '';
  const bytes = hex.match(/../g) ?? [];
  const fields: FieldSpan[] = p.frame?.fields ?? (p.payload ? [{ name: 'message', kind: 'data', start: 0, end: bytes.length, value: new TextDecoder().decode(new Uint8Array(bytes.map((b) => parseInt(b, 16)))) }] : []);
  let n = 0;
  const cls = fields.map((f) => `${KIND[f.kind] ?? 'k-raw'}${f.kind === 'cand' && n++ % 2 ? ' alt' : ''}`);
  const at = (i: number) => fields.findIndex((f) => i >= f.start && i < f.end);
  const who = (e: string) => names[e] ?? e;
  return (
    <div class="pl-insp">
      <h4>{p.title}</h4>
      <p>From {who(p.from)} to {who(p.to)}: <code>{p.src}</code> to <code>{p.dst}</code>{bytes.length ? `, ${bytes.length} bytes` : ''}.</p>
      <p class="soft">{origin(p)}</p>
      {p.drop && <p class="dropped">Dropped. {p.drop.reason.replace(/ The router drops it\.$/, '')}</p>}
      {!p.drop && p.note && <p>{p.note}</p>}
      {bytes.length > 0 && <>
        <div class="pl-bytes" aria-label={`${bytes.length} bytes in hexadecimal`}>
          {bytes.map((b, i) => { const f = at(i); return <span key={i} class={`${f >= 0 ? cls[f] : 'k-raw'}${hl === f ? ' hl' : ''}`} onPointerDown={() => setHl(f)} onMouseEnter={() => setHl(f)}>{b}</span>; })}
        </div>
        <ol class="pl-fields">
          {fields.map((f, i) => (
            <li key={i} class={hl === i ? 'hl' : ''} onPointerDown={() => setHl(i)} onMouseEnter={() => setHl(i)}>
              <span class={`sw ${cls[i]}`} aria-hidden="true" />
              <span class="nm">{f.name}</span>
              <span class="rng">{f.end - f.start === 1 ? `byte ${f.start}` : `bytes ${f.start} to ${f.end - 1}`}</span>
              <span class="val">{f.kind === 'type' ? `0x${bytes[f.start]} ${f.value}` : f.value || '(empty)'}</span>
            </li>
          ))}
        </ol>
      </>}
    </div>
  );
}
