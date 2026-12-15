/** The live lab: the study's D-PSGD loop and mixing matrices, ported to TypeScript, on a small made-up data set.
 *  100 computers each hold 30 points and a straight-line classifier. Pick a network, train, and watch the 100 lines. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { Lab as Engine, makeData, makeTest, N, type Topo } from './lib/toy';
import { ink, useThemeChange, type Ink } from './lib/ink';
import { useLoop, fitCanvas, reducedMotion } from './lib/loop';
import './lab.css';

const ROUNDS = 1000, LR = 1, EXT = 2.6, PER_FRAME = 4;
const NAME: Record<Topo, string> = { ring: 'Ring', random: 'Random', full: 'All to all' };
const SKEW = ['the same mix', 'a little different', 'different', 'very different', 'one kind each, mostly'];
const test = makeTest(99);
type Hist = Engine['hist'];
interface Run { label: string; hist: Hist }

const label = (t: Topo, shuffle: boolean) => `${NAME[t].toLowerCase()}${shuffle && t !== 'full' ? ', shuffled' : ''}`;

export default function Lab() {
  const [topo, setTopo] = useState<Topo>('ring');
  const [shuffle, setShuffle] = useState(false);
  const [skew, setSkew] = useState(4);
  const [running, setRunning] = useState(false);
  const [said, setSaid] = useState('');
  const [hover, setHover] = useState<number | null>(null);
  const [, force] = useState(0);
  const eng = useRef<Engine>(null as unknown as Engine);
  const prev = useRef<Run | null>(null);
  const runLabel = useRef(label('ring', false));
  const probe = useRef<[number, number]>([0, -0.45]);
  const root = useRef<HTMLDivElement>(null);
  const planeC = useRef<HTMLCanvasElement>(null), netC = useRef<HTMLCanvasElement>(null);
  const cache = useRef<{ k: Ink | null; dots: HTMLCanvasElement | null; dotsKey: string }>({ k: null, dots: null, dotsKey: '' });
  const fps = useRef({ n: 0, t: 0 });
  const frame = useRef(0);

  if (!eng.current) eng.current = new Engine(makeData(1, 1), test, { topo: 'ring', reshuffle: false, lr: LR, seed: 5 });

  const k = () => cache.current.k ?? (cache.current.k = ink());

  const reset = (o: { topo?: Topo; shuffle?: boolean; skew?: number } = {}) => {
    const e = eng.current;
    if (e.hist.round.length > 3) prev.current = { label: runLabel.current, hist: e.hist };
    const t = o.topo ?? topo, sh = o.shuffle ?? shuffle, sk = o.skew ?? skew;
    eng.current = new Engine(makeData(sk / 4, 1), test, { topo: t, reshuffle: sh, lr: LR, seed: 5 + Math.floor(Math.random() * 1000) });
    runLabel.current = label(t, sh);
    cache.current.dotsKey = '';
    draw();
  };

  function drawPlane() {
    const c = planeC.current; if (!c) return;
    const { ctx, w, dpr } = fitCanvas(c), e = eng.current, d = e.data, kk = k();
    const sx = (v: number) => ((v + EXT) / (2 * EXT)) * w, sy = (v: number) => w - ((v + EXT) / (2 * EXT)) * w;
    // The 3,000 training points only change on reset, so they are drawn once into a cache.
    const key = `${w}|${e.o.seed}|${kk.lit}`;
    if (cache.current.dotsKey !== key) {
      const off = cache.current.dots ?? (cache.current.dots = document.createElement('canvas'));
      off.width = off.height = Math.round(w * dpr);
      const o = off.getContext('2d')!;
      o.setTransform(dpr, 0, 0, dpr, 0, 0);
      o.fillStyle = kk.lit; o.fillRect(0, 0, w, w);
      const pr = Math.max(1.3, w / 300);
      o.globalAlpha = 0.75;
      for (let t = 0; t < d.y.length; t++) {
        o.fillStyle = d.y[t] ? kk['wire-c'] : kk['wire-b'];
        o.fillRect(sx(d.x[t * 2]) - pr, sy(d.x[t * 2 + 1]) - pr, pr * 2, pr * 2);
      }
      cache.current.dotsKey = key;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(cache.current.dots!, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.strokeStyle = kk['lit-ink']; ctx.globalAlpha = 0.4; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < N; i++) {
      const a = e.w[i * 3], b = e.w[i * 3 + 1], c0 = e.w[i * 3 + 2];
      if (Math.abs(a) < 1e-9 && Math.abs(b) < 1e-9) continue;
      if (Math.abs(b) > Math.abs(a)) { ctx.moveTo(sx(-EXT), sy((-c0 + a * EXT) / b)); ctx.lineTo(sx(EXT), sy((-c0 - a * EXT) / b)); }
      else { ctx.moveTo(sx((-c0 + b * EXT) / a), sy(-EXT)); ctx.lineTo(sx((-c0 - b * EXT) / a), sy(EXT)); }
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
    const [px, py] = probe.current;
    ctx.beginPath(); ctx.arc(sx(px), sy(py), 9, 0, 7); ctx.lineWidth = 5; ctx.strokeStyle = kk.lit; ctx.stroke();
    ctx.lineWidth = 3; ctx.strokeStyle = kk['lit-ink']; ctx.stroke();
  }

  function drawNet() {
    const c = netC.current; if (!c) return;
    const { ctx, w } = fitCanvas(c), e = eng.current, kk = k();
    ctx.clearRect(0, 0, w, w);
    const R = w * 0.42, pos = Array.from({ length: N }, (_, i) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / N; return [w / 2 + R * Math.cos(a), w / 2 + R * Math.sin(a)]; });
    ctx.strokeStyle = kk['mat-ink']; ctx.lineWidth = e.o.topo === 'full' ? 0.5 : 1; ctx.globalAlpha = e.o.topo === 'full' ? 0.08 : e.o.topo === 'random' || e.dynamic() ? 0.35 : 0.7;
    ctx.beginPath();
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) if (e.A[i * N + j]) { ctx.moveTo(pos[i][0], pos[i][1]); ctx.lineTo(pos[j][0], pos[j][1]); }
    ctx.stroke();
    ctx.globalAlpha = 1;
    const r = Math.max(2.4, w / 80), [px, py] = probe.current;
    for (let i = 0; i < N; i++) {
      ctx.beginPath(); ctx.arc(pos[i][0], pos[i][1], r, 0, 7);
      ctx.fillStyle = e.predictAt(i, px, py) ? kk['wire-c'] : kk['wire-b']; ctx.fill();
      ctx.lineWidth = 1; ctx.strokeStyle = kk.ink; ctx.stroke();
    }
  }

  const draw = () => { drawPlane(); drawNet(); force((x) => x + 1); };

  useLoop(root, running, (dt) => {
    const e = eng.current;
    for (let s = 0; s < PER_FRAME && e.round < ROUNDS; s++) { e.step(); if (e.round % 10 === 0) e.log(); }
    if (e.round >= ROUNDS) { setRunning(false); speak(); }
    drawPlane();
    if (++frame.current % 2 === 0 || e.round >= ROUNDS) { drawNet(); force((x) => x + 1); }
    const f = fps.current; f.n++; f.t += dt;
    if (f.t > 1000) { (window as unknown as { __dpLabFps: number }).__dpLabFps = Math.round((f.n * 1000) / f.t); f.n = 0; f.t = 0; }
  });

  function speak() {
    const h = eng.current.hist, i = h.round.length - 1;
    if (i < 0) return;
    setSaid(`After ${h.round[i]} rounds: test accuracy ${(h.acc[i] * 100).toFixed(1)}%. All 100 agree on ${Math.round(h.agree[i] * 100)}% of the test points.`);
  }

  useEffect(() => {
    draw();
    const ro = new ResizeObserver(() => draw());
    if (root.current) ro.observe(root.current);
    root.current?.querySelector<HTMLElement>('.go .btn')?.focus({ preventScroll: true });
    return () => ro.disconnect();
  }, []);
  useThemeChange(() => { cache.current.k = null; cache.current.dotsKey = ''; draw(); });

  const e = eng.current, h = e.hist, last = h.round.length - 1;
  const train = () => {
    if (running) { setRunning(false); return; }
    if (e.round >= ROUNDS) reset();
    if (reducedMotion()) {
      const en = eng.current;
      while (en.round < ROUNDS) { en.step(); if (en.round % 10 === 0) en.log(); }
      speak(); draw(); return;
    }
    setSaid('');
    setRunning(true);
  };
  const chooseTopo = (t: Topo) => {
    setTopo(t);
    if (e.round === 0 || e.round >= ROUNDS) { reset({ topo: t }); return; }
    e.setTopo(t); runLabel.current = 'a mix of networks'; draw();
  };
  const chooseShuffle = (v: boolean) => {
    setShuffle(v);
    if (e.round === 0 || e.round >= ROUNDS) { reset({ shuffle: v }); return; }
    e.o.reshuffle = v; e.setTopo(e.o.topo); runLabel.current = 'a mix of networks'; draw();
  };
  const tapPlane = (ev: PointerEvent) => {
    if (ev.type === 'pointermove' && !(ev.buttons & 1 && ev.pointerType === 'mouse')) return;
    const rect = (ev.currentTarget as HTMLCanvasElement).getBoundingClientRect();
    const u = (ev.clientX - rect.left) / rect.width, v = (ev.clientY - rect.top) / rect.height;
    probe.current = [Math.max(-EXT, Math.min(EXT, u * 2 * EXT - EXT)), Math.max(-EXT, Math.min(EXT, EXT - v * 2 * EXT))];
    draw();
  };
  const keyPlane = (ev: KeyboardEvent) => {
    const m: Record<string, [number, number]> = { ArrowLeft: [-0.1, 0], ArrowRight: [0.1, 0], ArrowUp: [0, 0.1], ArrowDown: [0, -0.1] };
    const d = m[ev.key]; if (!d) return;
    ev.preventDefault(); probe.current = [probe.current[0] + d[0], probe.current[1] + d[1]]; draw();
  };

  const at = (arr: number[]) => (hover != null && h.round.length ? arr[Math.min(arr.length - 1, Math.round(hover / 10) - 1)] ?? null : last >= 0 ? arr[last] : null);
  const acc = at(h.acc), agree = at(h.agree);
  const go = running ? 'Pause' : e.round >= ROUNDS ? 'Train again' : e.round > 0 ? 'Keep training' : 'Train 1,000 rounds';

  return (
    <section class="dp-lab mat" ref={root} aria-label="Train it yourself">
      <div class="top">
        <div class="seg" role="group" aria-label="Network">
          {(['ring', 'random', 'full'] as Topo[]).map((t) => (
            <button type="button" class={topo === t ? 'on' : ''} aria-pressed={topo === t} onClick={() => chooseTopo(t)}>{NAME[t]}</button>
          ))}
        </div>
        <label class={`switch${topo === 'full' ? ' off' : ''}`}>
          <input type="checkbox" role="switch" checked={shuffle} disabled={topo === 'full'} onChange={(ev) => chooseShuffle((ev.target as HTMLInputElement).checked)} />
          <span>Shuffle the neighbours</span>
        </label>
      </div>

      <div class="stage">
        <figure class="plane">
          <canvas ref={planeC} tabIndex={0} role="img" aria-label="The made-up data, with one dividing line for each of the 100 computers. Arrow keys move the ring."
            onPointerDown={tapPlane as unknown as (e: Event) => void} onPointerMove={tapPlane as unknown as (e: Event) => void} onKeyDown={keyPlane as unknown as (e: Event) => void} />
          <figcaption>Each line is one computer's model. Tap the data to move the ring.</figcaption>
        </figure>

        <div class="go">
          <button type="button" class="btn" onClick={train}>{go}</button>
          <button type="button" class="btn quiet" onClick={() => { setRunning(false); reset(); }}>Reset</button>
        </div>

        <div class="side">
          <figure class="net">
            <canvas ref={netC} role="img" aria-label={`${NAME[e.o.topo]} network of 100 computers${e.dynamic() ? ', shuffled every round' : ''}. Each dot shows that computer's answer at the ring.`} />
            <figcaption>Each dot is one computer. Its colour is its answer at the ring.</figcaption>
          </figure>
          <dl class="stats">
            <div><dt>Round</dt><dd>{(hover ?? e.round).toLocaleString('en-GB')}</dd></div>
            <div><dt>Test accuracy</dt><dd>{acc == null ? '...' : `${(acc * 100).toFixed(1)}%`}</dd></div>
            <div><dt>All 100 agree</dt><dd>{agree == null ? '...' : `${Math.round(agree * 100)}%`}</dd></div>
          </dl>
        </div>
      </div>

      <div class="charts" onPointerLeave={() => setHover(null)}>
        <Chart title="Practice score" note="lower is better" cur={h} prev={prev.current} pick={(x) => x.loss} lo={0} hi={0.8} ticks={[0, 0.4, 0.8]} f={(v) => v.toFixed(2)} hover={hover} onHover={setHover} />
        <Chart title="Test accuracy" note="higher is better" cur={h} prev={prev.current} pick={(x) => x.acc} lo={0.5} hi={0.9} ticks={[0.5, 0.7, 0.9]} f={(v) => `${Math.round(v * 100)}%`} hover={hover} onHover={setHover} />
      </div>
      <p class="key">
        <span><i class="ln cur" />this run: {runLabel.current}</span>
        {prev.current && <span><i class="ln was" />last run: {prev.current.label}</span>}
        <span><i class="sw hap" />one kind</span><span><i class="sw sad" />the other kind</span>
      </p>

      <label class="rng">
        <span>Each computer's data is <b>{SKEW[skew]}</b></span>
        <input type="range" min={0} max={4} step={1} value={skew} aria-valuetext={SKEW[skew]}
          onChange={(ev) => { const v = +(ev.target as HTMLInputElement).value; setSkew(v); setRunning(false); reset({ skew: v }); }} />
      </label>
      <p class="sim">The lab uses a small made-up data set. The results above come from my study.</p>
      <p class="sr-only" aria-live="polite">{said}</p>
    </section>
  );
}

interface ChartProps { title: string; note: string; cur: Hist; prev: Run | null; pick: (h: Hist) => number[]; lo: number; hi: number; ticks: number[]; f: (v: number) => string; hover: number | null; onHover: (r: number | null) => void }

/** A small line chart in SVG: this run in ink, the last run dashed in pencil. Colours come from CSS, so it follows the theme. */
function Chart({ title, note, cur, prev, pick, lo, hi, ticks, f, hover, onHover }: ChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(320);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, Math.round(e.contentRect.width))));
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, []);
  const H = 140, L = 46, R = 8, T = 10, B = 24, pw = W - L - R, ph = H - T - B;
  const tx = (r: number) => L + (pw * r) / ROUNDS, ty = (v: number) => T + ph * (1 - Math.max(0, Math.min(1, (v - lo) / (hi - lo))));
  const path = (h: Hist) => pick(h).map((v, i) => `${i ? 'L' : 'M'}${tx(h.round[i]).toFixed(1)},${ty(v).toFixed(1)}`).join('');
  const move = (ev: PointerEvent) => {
    const rect = (ev.currentTarget as SVGElement).getBoundingClientRect();
    const r = (((ev.clientX - rect.left) / rect.width) * W - L) / pw * ROUNDS;
    onHover(r < 5 || r > ROUNDS ? null : Math.max(10, Math.round(r / 10) * 10));
  };
  return (
    <figure class="chart">
      <figcaption><b>{title}</b> <span>{note}</span></figcaption>
      <div ref={box}><svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} onPointerMove={move as unknown as (e: Event) => void} aria-hidden="true">
        {ticks.map((t) => <g><line x1={L} x2={W - R} y1={ty(t)} y2={ty(t)} class="grid" /><text x={L - 6} y={ty(t)} class="tk" text-anchor="end" dominant-baseline="middle">{f(t)}</text></g>)}
        <text x={L} y={H - 4} class="tk">0</text>
        <text x={W - R} y={H - 4} class="tk" text-anchor="end">1,000 rounds</text>
        {prev && prev.hist.round.length > 1 && <path d={path(prev.hist)} class="was" />}
        {cur.round.length > 1 && <path d={path(cur)} class="cur" />}
        {hover != null && <line x1={tx(hover)} x2={tx(hover)} y1={T} y2={T + ph} class="hair" />}
      </svg></div>
    </figure>
  );
}
