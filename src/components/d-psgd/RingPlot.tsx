/** The 100 ring models of the study (seed 0), each squeezed from 9,794 weights to one dot (PCA of weights minus the
 *  network's average model). It plays from round 0, when all models are the same point, to round 1,000. Then the real
 *  cables are drawn in: each model sits beside its two neighbours. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { reducedMotion } from './lib/loop';
import './ringplot.css';

interface Props { pts: [number, number][][]; rounds: number[] }
const PLAY_MS = 4600;
const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : 1 - (1 - t) ** 2.2);

export default function RingPlot({ pts, rounds }: Props) {
  const last = pts.length - 1;
  const ext = Math.max(...pts[last].map(([x, y]) => Math.hypot(x, y))) * 1.12;
  const sc = (v: number) => (v / ext) * 100;
  const dots = useRef<(SVGCircleElement | null)[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(last);
  const [wired, setWired] = useState(true);
  const raf = useRef(0);

  const place = (u: number) => {
    const a = Math.floor(u), b = Math.min(last, a + 1), f = u - a;
    for (let i = 0; i < 100; i++) {
      const el = dots.current[i]; if (!el) continue;
      const x = pts[a][i][0] + (pts[b][i][0] - pts[a][i][0]) * f, y = pts[a][i][1] + (pts[b][i][1] - pts[a][i][1]) * f;
      el.setAttribute('cx', sc(x).toFixed(2)); el.setAttribute('cy', sc(-y).toFixed(2));
    }
  };
  const play = () => {
    cancelAnimationFrame(raf.current);
    if (reducedMotion()) { place(last); setK(last); setWired(true); return; }
    setWired(false);
    let t0 = 0;
    const fr = (t: number) => {
      t0 ||= t;
      const u = ease((t - t0) / PLAY_MS) * last;
      place(u); setK(Math.floor(u));
      if (u < last) raf.current = requestAnimationFrame(fr); else { setK(last); setTimeout(() => setWired(true), 250); }
    };
    raf.current = requestAnimationFrame(fr);
  };

  useEffect(() => {
    if (reducedMotion()) return;
    place(0); setK(0); setWired(false);
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); play(); } }, { threshold: 0.55 });
    if (root.current) io.observe(root.current);
    return () => { io.disconnect(); cancelAnimationFrame(raf.current); };
  }, []);

  const ring = pts[last].map(([x, y], i) => `${i ? 'L' : 'M'}${sc(x).toFixed(2)},${sc(-y).toFixed(2)}`).join('') + 'Z';
  return (
    <div class="dp-ringplot" ref={root}>
      <figure>
        <svg viewBox="-112 -112 224 224" role="img" aria-label="100 dots, one for each trained model on the ring. They start as one point and spread out into a ring. Lines join each model to its two real neighbours.">
          <line x1="-104" x2="104" y1="0" y2="0" class="axis" /><line y1="-104" y2="104" x1="0" x2="0" class="axis" />
          {pts[last].map(([x, y], i) => <circle ref={(el) => { dots.current[i] = el; }} cx={sc(x).toFixed(2)} cy={sc(-y).toFixed(2)} r="2.7" class="dot" />)}
          <path d={ring} class={`wire${wired ? ' on' : ''}`} pathLength={1} />
        </svg>
        <p class="note wired-note" aria-hidden={!wired} style={`opacity:${wired ? 1 : 0}`}>the line joins true neighbours</p>
      </figure>
      <div class="ctl">
        <p class="round" aria-live="off">Round <b>{rounds[k].toLocaleString('en-GB')}</b></p>
        <button type="button" class="btn quiet" onClick={play}>Play it again</button>
      </div>
    </div>
  );
}
