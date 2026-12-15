/** The study's five networks over 1,000 rounds (mean of 5 runs): practice score and test accuracy. SVG with CSS
 *  colours, so it follows the theme. Point at a chart, or tap it, to read every network at one round. */
import { useEffect, useRef, useState } from 'preact/hooks';
import './curves.css';

export interface Line { id: string; name: string; loss: number[]; acc: number[]; end: { loss: number; acc: number } }
interface Props { rounds: number[]; lines: Line[] }

const SPEC = {
  loss: { title: 'Practice score', note: 'lower is better', lo: 0.25, hi: 0.7, ticks: [0.3, 0.5, 0.7], f: (v: number) => v.toFixed(2) },
  acc: { title: 'Test accuracy', note: 'higher is better', lo: 0.5, hi: 0.72, ticks: [0.5, 0.6, 0.7], f: (v: number) => `${(v * 100).toFixed(1)}%` },
} as const;

function One({ m, rounds, lines, hover, setHover }: { m: keyof typeof SPEC; rounds: number[]; lines: Line[]; hover: number | null; setHover: (i: number | null) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(520);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const s = SPEC[m], H = W < 420 ? 200 : 240, L = 62, R = 16, T = 12, B = 30, pw = W - L - R, ph = H - T - B, xMax = rounds[rounds.length - 1];
  const tx = (r: number) => L + (pw * r) / xMax, ty = (v: number) => T + ph * (1 - Math.max(0, Math.min(1, (v - s.lo) / (s.hi - s.lo))));
  const path = (ys: number[]) => ys.map((y, i) => `${i ? 'L' : 'M'}${tx(rounds[i]).toFixed(1)},${ty(y).toFixed(1)}`).join('');
  const move = (ev: PointerEvent) => {
    const rect = (ev.currentTarget as SVGElement).getBoundingClientRect();
    const r = ((((ev.clientX - rect.left) / rect.width) * W - L) / pw) * xMax;
    if (r < 0 || r > xMax) { setHover(null); return; }
    let b = 0; rounds.forEach((x, i) => { if (Math.abs(x - r) < Math.abs(rounds[b] - r)) b = i; });
    setHover(b);
  };
  const ring = lines.find((l) => l.id === 'ring')!;
  const shown = hover ?? rounds.length - 1;
  return (
    <figure class="curve">
      <figcaption><b>{s.title}</b> <span>{s.note}</span></figcaption>
      <div ref={box} class="plot"><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} onPointerMove={move as unknown as (e: Event) => void} onPointerLeave={() => setHover(null)} role="img"
        aria-label={`${s.title} over 1,000 rounds. At round 1,000: ${lines.map((l) => `${l.name} ${s.f(l[m].at(-1)!)}`).join(', ')}.`}>
        {s.ticks.map((t) => <g><line x1={L} x2={W - R} y1={ty(t)} y2={ty(t)} class="grid" /><text x={L - 8} y={ty(t)} class="tk" text-anchor="end" dominant-baseline="middle">{s.f(t)}</text></g>)}
        <line x1={L} x2={W - R} y1={T + ph} y2={T + ph} class="base" />
        <text x={L} y={H - 6} class="tk">0</text>
        <text x={W - R} y={H - 6} class="tk" text-anchor="end">1,000 rounds</text>
        {[...lines].reverse().map((l) => <path d={path(l[m])} class={`ln ${l.id}`} />)}
        <text x={tx(xMax) - 4} y={ty(ring[m].at(-1)!) + (m === 'loss' ? -10 : 20)} class="lab ring" text-anchor="end">Ring</text>
        {hover != null && <line x1={tx(rounds[hover])} x2={tx(rounds[hover])} y1={T} y2={T + ph} class="hair" />}
      </svg></div>
      <dl class="read">
        <div class="when"><dt>{hover == null ? 'Final value' : 'Round'}</dt><dd>{hover == null ? 'mean of the last 5 checks' : rounds[shown].toLocaleString('en-GB')}</dd></div>
        {lines.map((l) => <div><dt><i class={`sw ${l.id}`} />{l.name}</dt><dd>{m === 'loss' && hover == null ? l.end.loss.toFixed(4) : s.f(hover == null ? l.end[m] : l[m][shown])}</dd></div>)}
      </dl>
    </figure>
  );
}

export default function Curves({ rounds, lines }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  return (
    <div class="dp-curves">
      <One m="loss" rounds={rounds} lines={lines} hover={hover} setHover={setHover} />
      <One m="acc" rounds={rounds} lines={lines} hover={hover} setHover={setHover} />
    </div>
  );
}
