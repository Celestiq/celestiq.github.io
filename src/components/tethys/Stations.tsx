/** The demo scene: the AI, your file, your phone and the board, laid out on the mat in the order a request meets them.
 *  A paper slip carries the request. Where it stops, the station is circled. */
import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

export type StationId = 'ai' | 'file' | 'phone' | 'board';
export type Mark = 'go' | 'ok' | 'stop' | 'wait' | 'drop';
export interface Slip { text: string; at: StationId; mark: Mark }
export interface FileMark { line: 0 | 1 | 2; how: 'ok' | 'stop' | 'mark' }
export const FILE_LINES = ['maximum: 180', 'labels: [physical]', 'ttl: 30'];

interface Props {
  ask: string;
  slip: Slip | null;
  file: FileMark | null;
  phone: 'idle' | 'ask' | 'yes' | 'no';
  arm: number;
  online: boolean;
  clock: number | null;
  children?: ComponentChildren;
}

const ORDER: StationId[] = ['ai', 'file', 'phone', 'board'];
const NAME: Record<StationId, string> = { ai: 'The AI', file: 'Your file', phone: 'Your phone', board: 'The board' };

function Tick() { return <svg viewBox="0 0 20 20" class="ds-icon ok" aria-hidden="true"><path d="M4 10.5 8.5 15 16 5" /></svg>; }
function Cross() { return <svg viewBox="0 0 20 20" class="ds-icon stop" aria-hidden="true"><path d="M5 5 15 15 M15 5 5 15" /></svg>; }
function Wait() { return <svg viewBox="0 0 20 20" class="ds-icon wait" aria-hidden="true"><circle cx="10" cy="10" r="7" /><path d="M10 6v4.5l3 2" /></svg>; }

function Board({ arm, online }: { arm: number; online: boolean }) {
  const px = 168, py = 92, len = 78;
  return (
    <svg viewBox="0 0 250 150" class="ds-board" aria-hidden="true">
      <path d={online ? 'M8 132 C 30 132, 30 108, 40 108' : 'M2 142 C 14 140, 10 124, 16 120'} class="ds-cable" />
      <rect x={online ? 30 : 8} y={online ? 101 : 113} width="14" height="14" rx="2" class="ds-plug" />
      <rect x="47" y="60" width="104" height="58" rx="5" class="tx-sh" transform="translate(4 5)" />
      <rect x="44" y="58" width="104" height="58" rx="5" class="ds-pcb" />
      {Array.from({ length: 10 }, (_, i) => <><rect x={52 + i * 9.2} y="61" width="4" height="4" class="ds-pin" /><rect x={52 + i * 9.2} y="109" width="4" height="4" class="ds-pin" /></>)}
      <rect x="108" y="70" width="34" height="34" rx="2" class="ds-module" />
      <rect x="38" y="80" width="12" height="14" rx="2" class="ds-port" />
      <circle cx="72" cy="88" r="4" class={online ? 'ds-led on' : 'ds-led'} />
      <path d="M150 80 C 160 80, 158 100, 154 106" class="ds-wire" />
      <rect x="150" y="80" width="40" height="24" rx="3" class="tx-sh" transform="translate(3 4)" />
      <rect x="150" y="80" width="40" height="24" rx="3" class="ds-servo" />
      <g transform={`rotate(${-arm} ${px} ${py})`} class="ds-arm">
        <rect x={px - 6} y={py - 6} width={len + 8} height="12" rx="6" class="ds-stick" />
      </g>
      <circle cx={px} cy={py} r="7" class="ds-hub" />
    </svg>
  );
}

export default function Stations({ ask, slip, file, phone, arm, online, clock, children }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<Record<StationId, { x: number; y: number }> | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el) return;
    const measure = () => {
      const out = {} as Record<StationId, { x: number; y: number }>;
      const box = el.getBoundingClientRect();
      for (const id of ORDER) {
        const st = el.querySelector<HTMLElement>(`[data-st="${id}"] .ds-obj`);
        if (!st) return;
        const r = st.getBoundingClientRect();
        // On the file the slip lands in the blank strip under the three lines, so the lines stay readable.
        const y = id === 'file' ? r.bottom - box.top - 22 : r.top - box.top + r.height / 2;
        out[id] = { x: Math.min(Math.max(r.left - box.left + r.width / 2, 62), box.width - 62), y };
      }
      setPos(out);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const stopAt = slip && (slip.mark === 'stop' || slip.mark === 'wait' || slip.mark === 'drop') ? slip.at : null;
  const stopKind = slip?.mark === 'wait' ? 'wait' : 'stop';
  const line = pos ? ORDER.map((id) => `${pos[id].x},${pos[id].y}`).join(' ') : '';

  return (
    <div class="ds" ref={root}>
      {pos && <svg class="ds-path" aria-hidden="true"><polyline points={line} /></svg>}

      <div class="ds-st ds-ai" data-st="ai" data-stop={stopAt === 'ai' ? stopKind : undefined}>
        <div class="ds-obj ds-bubble"><span class="tape" style="--r:-3deg">AI</span><p>{ask || 'Ready.'}</p></div>
        <p class="ds-name">{NAME.ai}</p>
      </div>

      <div class="ds-st ds-file" data-st="file">
        <div class="ds-obj ds-paper">
          <p class="ds-fname tx-mono">tethys.yaml</p>
          <ul class="tx-mono">
            {FILE_LINES.map((l, i) => {
              const m = file && file.line === i ? file.how : null;
              return <li class={m ? `m-${m}` : ''}><span>{l}</span>{m === 'ok' && <Tick />}{m === 'stop' && <Cross />}</li>;
            })}
          </ul>
        </div>
        <p class="ds-name">{NAME.file}</p>
      </div>

      <div class="ds-st ds-phone" data-st="phone" data-stop={stopAt === 'phone' ? stopKind : undefined}>
        <div class={`ds-obj ds-handset p-${phone}`}>
          <div class="ds-screen">
            {phone === 'ask' && <><span class="ds-q">?</span><span class="ds-yes" /><span class="ds-no" /></>}
            {phone === 'yes' && <Tick />}
            {phone === 'no' && <Cross />}
          </div>
        </div>
        <p class="ds-name">{NAME.phone}</p>
      </div>

      <div class="ds-st ds-boardst" data-st="board" data-stop={stopAt === 'board' ? stopKind : undefined}>
        <div class="ds-obj"><Board arm={arm} online={online} /></div>
        <p class="ds-name">{NAME.board}{online ? '' : ', unplugged'}</p>
        {clock !== null && (
          <div class="ds-clock" role="timer">
            <svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" /><path d="M20 20 V 7" style={{ transform: `rotate(${(30 - clock) * 12}deg)`, transformOrigin: '20px 20px' }} /></svg>
            <span class="tx-mono">{Math.max(0, Math.ceil(clock))} s</span>
            <span class="note">The clock runs faster here.</span>
          </div>
        )}
      </div>

      {slip && pos && (
        <div class={`ds-slip k-${slip.mark}`} style={{ transform: `translate(${pos[slip.at].x}px, ${pos[slip.at].y}px)` }}>
          <span>{slip.text}</span>
          {slip.mark === 'ok' && <Tick />}{(slip.mark === 'stop' || slip.mark === 'drop') && <Cross />}{slip.mark === 'wait' && <Wait />}
        </div>
      )}
      {children}
    </div>
  );
}
