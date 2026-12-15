/** "Can you save the ring without new cables?" News starts at one computer and spreads one hop per round, through a
 *  fixed ring and through a ring whose order is shuffled every round. Both give each computer two neighbours.
 *  The last step unlocks the lab. */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentType } from 'preact';
import Guide from '../bench/Guide';
import { ringAdj, ringOver, rng, type Adj } from './lib/topology';
import { ink, useThemeChange } from './lib/ink';
import { fitCanvas, reducedMotion } from './lib/loop';
import './rescue.css';

const N = 100;
const count = (k: Uint8Array) => k.reduce((s, v) => s + v, 0);
function spread(A: Adj, k: Uint8Array) {
  const nx = k.slice();
  for (let i = 0; i < N; i++) if (k[i]) for (let j = 0; j < N; j++) if (A[i * N + j]) nx[j] = 1;
  return nx;
}
/** Early rounds slow enough to follow, then faster. */
const roundMs = (r: number) => Math.max(85, 480 * 0.84 ** r);

interface Side { A: Adj; k: Uint8Array; round: number; done: number | null }

export default function Rescue() {
  const cv = [useRef<HTMLCanvasElement>(null), useRef<HTMLCanvasElement>(null)];
  const root = useRef<HTMLDivElement>(null);
  const r = useRef(rng(31));
  const ring = useRef(ringAdj(N));
  const fresh = (): [Side, Side] => {
    const k = new Uint8Array(N); k[0] = 1;
    return [{ A: ring.current, k, round: 0, done: null }, { A: ringOver(r.current.permutation(N), N), k: k.slice(), round: 0, done: null }];
  };
  const sides = useRef<[Side, Side]>(fresh());
  const [, force] = useState(0);
  const [over, setOver] = useState(false);
  const [Lab, setLab] = useState<ComponentType | null>(null);
  const labRef = useRef<HTMLDivElement>(null);

  const draw = () => {
    const k = ink();
    cv.forEach((ref, s) => {
      const c = ref.current; if (!c) return;
      const { ctx, w } = fitCanvas(c);
      ctx.clearRect(0, 0, w, w);
      const R = w * 0.43, pos = Array.from({ length: N }, (_, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / N; return [w / 2 + R * Math.cos(a), w / 2 + R * Math.sin(a)]; });
      const side = sides.current[s];
      ctx.strokeStyle = k['wire-c']; ctx.lineWidth = s ? 1.1 : 2; ctx.globalAlpha = s ? 0.6 : 0.85;
      ctx.beginPath();
      for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (side.A[i * N + j]) { ctx.moveTo(pos[i][0], pos[i][1]); ctx.lineTo(pos[j][0], pos[j][1]); }
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(w / 2, w / 2, w * 0.17, 0, 7); ctx.fillStyle = k.mat; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = k['mat-ink']; ctx.globalAlpha = 0.35; ctx.stroke(); ctx.globalAlpha = 1;
      const rad = Math.max(2.4, w / 85);
      for (let i = 0; i < N; i++) {
        ctx.beginPath(); ctx.arc(pos[i][0], pos[i][1], side.k[i] ? rad + 1 : rad, 0, 7);
        ctx.fillStyle = side.k[i] ? k.tape : k['mat-2']; ctx.fill();
        ctx.lineWidth = 1.5; ctx.strokeStyle = side.k[i] ? k.ink : k['mat-ink']; ctx.globalAlpha = side.k[i] ? 1 : 0.5; ctx.stroke(); ctx.globalAlpha = 1;
      }
    });
    force((x) => x + 1);
  };
  useEffect(() => {
    draw();
    const ro = new ResizeObserver(() => draw());
    if (root.current) ro.observe(root.current);
    return () => ro.disconnect();
  }, []);
  useThemeChange(draw);

  const stepAll = () => {
    for (let s = 0; s < 2; s++) {
      const side = sides.current[s];
      if (side.done != null) continue;
      if (s === 1) side.A = ringOver(r.current.permutation(N), N);
      side.k = spread(side.A, side.k);
      side.round++;
      if (count(side.k) === N) side.done = side.round;
    }
    return sides.current.every((x) => x.done != null);
  };

  const run = () => new Promise<void>((resolve) => {
    sides.current = fresh(); setOver(false);
    if (reducedMotion()) { while (!stepAll()); draw(); setOver(true); resolve(); return; }
    let n = 0;
    const next = () => {
      const fin = stepAll(); draw(); n++;
      if (fin) { setOver(true); resolve(); return; }
      setTimeout(next, roundMs(n));
    };
    setTimeout(next, 350);
  });

  const reset = () => { sides.current = fresh(); setOver(false); draw(); };
  const openLab = () => {
    import('./Lab').then((m) => {
      setLab(() => m.default);
      requestAnimationFrame(() => labRef.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }));
    });
  };

  const [fx, dy] = sides.current;
  const tell = (s: Side) => (s.done != null ? `All 100 know after ${s.done} rounds.` : `${count(s.k)} of 100 know.`);
  return (
    <>
      <Guide start="News starts at one computer. Each round, it passes to the neighbours." onReset={reset}
        steps={[{ press: 'Shuffle the neighbours', run, result: 'Give each computer two new neighbours in every round. News now reaches all 100 in about 6 rounds. The fixed ring needs 50.' }]}
        full={{ label: 'Train it yourself', open: openLab }}>
        <div class="dp-rescue" ref={root}>
          {[fx, dy].map((s, i) => (
            <figure>
              <span class="tape" style={`--r:${i ? 1.5 : -1.5}deg`}>{i ? 'Shuffled ring' : 'Fixed ring'}</span>
              <div class="disc">
                <canvas ref={cv[i]} role="img" aria-label={`${i ? 'Shuffled ring' : 'Fixed ring'}: round ${s.round}. ${tell(s)}`} />
                <p class="count" aria-hidden="true"><b>{s.round}</b><span>{s.round === 1 ? 'round' : 'rounds'}</span></p>
              </div>
              <figcaption>{tell(s)}</figcaption>
            </figure>
          ))}
          <p class={`caught${over ? ' on' : ''}`} aria-live="polite">{over ? 'The ring caught up: from 68.0% to 70.6%, over 15 runs.' : ''}</p>
        </div>
      </Guide>
      <div ref={labRef} class="dp-labwrap">{Lab && <Lab />}</div>
    </>
  );
}
