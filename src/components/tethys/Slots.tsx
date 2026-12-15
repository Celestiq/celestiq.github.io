/** A board seen from above with its two firmware slots drawn as two chips, and the line it uses to call home. */
export interface SlotView { state: string; fill: number; tone: 'run' | 'idle' | 'new' | 'bad' | 'kept' }
export type Call = 'idle' | 'try' | 'ok' | 'fail';
interface Props { a: SlotView; b: SlotView; boot: 'A' | 'B'; call: Call; restarting?: boolean; busy?: string | null }

function Chip({ x, s, on }: { x: number; s: SlotView; on: boolean }) {
  const legs = Array.from({ length: 6 }, (_, i) => 60 + i * 11);
  const rows = Array.from({ length: 5 }, (_, i) => 62 + i * 10);
  return (
    <g class={`sl-chip t-${s.tone}`}>
      {legs.map((y) => <><rect x={x - 8} y={y} width="8" height="4" class="sl-leg" /><rect x={x + 80} y={y} width="8" height="4" class="sl-leg" /></>)}
      <rect x={x + 4} y="56" width="80" height="70" rx="4" class="tx-sh" />
      <rect x={x} y="52" width="80" height="70" rx="4" class="sl-body" />
      <clipPath id={`sl-c${x}`}><rect x={x + 8} y="58" width={64 * s.fill} height="56" /></clipPath>
      <g clip-path={`url(#sl-c${x})`}>{rows.map((y, i) => <rect x={x + 10} y={y} width={i % 2 ? 50 : 60} height="4" rx="2" class="sl-data" />)}</g>
      {s.tone === 'bad' && <path d={`M${x + 14} 66 l52 42 M${x + 66} 66 l-52 42`} class="sl-x" />}
      <circle cx={x + 70} cy="62" r="5" class={on ? 'sl-led on' : 'sl-led'} />
    </g>
  );
}

export default function Slots({ a, b, boot, call, restarting = false, busy = null }: Props) {
  return (
    <div class={`sl${restarting ? ' restart' : ''}`}>
      <div class="sl-box">
        <svg viewBox="0 0 360 170" aria-hidden="true">
          <path d="M238 34 C 262 34, 270 70, 292 84" class={`sl-call c-${call}`} />
          {call === 'fail' && <path d="M256 46 l12 12 M268 46 l-12 12" class="sl-x" />}
          <g class="sl-board">
            <rect x="14" y="20" width="236" height="132" rx="7" class="tx-sh" />
            <rect x="10" y="16" width="236" height="132" rx="7" class="sl-pcb" />
            {Array.from({ length: 20 }, (_, i) => <><rect x={20 + i * 11.2} y="21" width="5" height="5" class="sl-pin" /><rect x={20 + i * 11.2} y="138" width="5" height="5" class="sl-pin" /></>)}
            <Chip x={30} s={a} on={boot === 'A' && !restarting} />
            <Chip x={146} s={b} on={boot === 'B' && !restarting} />
          </g>
          <path d="M296 84 L322 62 L348 84 V 120 H296 Z" class="tx-sh" transform="translate(4 5)" />
          <path d="M296 84 L322 62 L348 84 V 120 H296 Z" class={`sl-home c-${call}`} />
          <rect x="315" y="98" width="14" height="22" class="sl-door" />
        </svg>
        <div class="sl-lab" style="left:20.5%"><span class="tape" style="--r:-2deg">Slot A</span><span>{a.state}</span></div>
        <div class="sl-lab" style="left:52.6%"><span class="tape" style="--r:1.5deg">Slot B</span><span>{b.state}</span></div>
        <div class="sl-lab sl-homelab" style="left:89%"><span>Home</span></div>
      </div>
      {busy && <p class="sl-busy">{busy}</p>}
    </div>
  );
}
