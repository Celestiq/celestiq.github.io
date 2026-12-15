/** Hero: 100 small screens on the mat, all holding the same picture under different noise. "Connect them" cables each
 *  screen to its neighbours; every round each one averages with them through the Metropolis mixing matrix (the same
 *  code the lab and the study use) until all 100 agree on the picture. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { metropolis, mix, rng } from './lib/topology';
import { picture, gridAdj, S, G } from './lib/picture';
import { ink, rgb, useThemeChange, type Ink } from './lib/ink';
import { useLoop, reducedMotion } from './lib/loop';
import './screens.css';

const N = G * G, P = S * S, SIGMA = 1.6, ROUNDS = 30;
const { A, edges } = gridAdj();
const W = metropolis(A, N);
const CABLE_MS = 650, SETTLE_MS = 380, WAVE_MS = 1100, SCRAMBLE_MS = 650;
/** Rounds start slow, so the picture can be seen coming, then speed up. */
const roundMs = (r: number) => Math.max(70, 560 * 0.85 ** r);
const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

type Mode = 'idle' | 'cables' | 'rounds' | 'settle' | 'wave' | 'done' | 'scramble';

/** Noise that sums to zero over the 100 screens, so their average is the picture itself. */
function noisy(seed: number) {
  const r = rng(seed), x = new Float64Array(N * P), m = new Float64Array(P);
  for (let i = 0; i < N; i++) for (let p = 0; p < P; p++) { const v = SIGMA * r.normal(); x[i * P + p] = v; m[p] += v / N; }
  for (let i = 0; i < N; i++) for (let p = 0; p < P; p++) x[i * P + p] += picture[p] - m[p];
  return x;
}

export default function Screens() {
  const [mode, setModeState] = useState<Mode>('idle');
  const [round, setRound] = useState(0);
  const [said, setSaid] = useState('');
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const s = useRef({
    mode: 'idle' as Mode, t: 0, r: 0, seed: 11,
    cur: noisy(11), next: new Float64Array(N * P), from: new Float64Array(N * P), disp: new Float64Array(N * P),
    off: null as HTMLCanvasElement | null, img: null as ImageData | null, ink: null as Ink | null, flick: 0, fps: { n: 0, t: 0 },
  });
  const setMode = (m: Mode) => { s.current.mode = m; s.current.t = 0; setModeState(m); };

  const draw = () => {
    const c = cv.current, w = wrap.current, st = s.current;
    if (!c || !w) return;
    const k = st.ink ?? (st.ink = ink());
    const dpr = Math.min(2, devicePixelRatio || 1);
    const size = Math.floor(Math.min(w.clientWidth, w.clientHeight));
    if (size <= 0) return;
    if (c.width !== Math.round(size * dpr)) { c.width = c.height = Math.round(size * dpr); c.style.width = c.style.height = `${size}px`; }
    const ctx = c.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);

    // Pixels: every screen's 16x16 values into one 160x160 image, coloured from the screen glass to lit amber.
    if (!st.off) { st.off = document.createElement('canvas'); st.off.width = st.off.height = G * S; st.img = st.off.getContext('2d')!.createImageData(G * S, G * S); }
    const img = st.img!, d = img.data, off = rgb(k.board), disp = st.disp;
    // As the wave passes, the lit pixels flash towards white for a moment: the screens agree.
    const lit = rgb(k.tape), white = rgb(k.paper), fl = st.mode === 'wave' ? Math.max(0, Math.sin(Math.PI * Math.min(1, st.t / 650))) * 0.75 : 0;
    const on = lit.map((v, i) => v + (white[i] - v) * fl);
    for (let i = 0; i < N; i++) {
      const ox = (i % G) * S, oy = Math.floor(i / G) * S;
      for (let p = 0; p < P; p++) {
        let v = disp[i * P + p];
        v = v < 0 ? 0 : v > 1 ? 1 : v;
        const o = ((oy + (p >> 4)) * G * S + ox + (p & 15)) * 4;
        d[o] = off[0] + (on[0] - off[0]) * v; d[o + 1] = off[1] + (on[1] - off[1]) * v; d[o + 2] = off[2] + (on[2] - off[2]) * v; d[o + 3] = 255;
      }
    }
    st.off.getContext('2d')!.putImageData(img, 0, 0);

    const cell = size / G, dev = cell * 0.8, gap = cell - dev, sh = Math.max(2, cell * 0.07);
    const bez = Math.max(2.5, dev * 0.11), rad = Math.max(2, dev * 0.12), line = Math.max(1.25, Math.min(2.5, cell * 0.045));
    const at = (i: number) => [(i % G) * cell + gap / 2, Math.floor(i / G) * cell + gap / 2] as const;
    const m = st.mode;
    const cableP = m === 'idle' ? 0 : m === 'cables' ? st.t / CABLE_MS : m === 'scramble' ? 1 - st.t / (SCRAMBLE_MS * 0.6) : 1;
    // The wave: once all agree, each screen gives a small bounce, spreading out from the centre.
    const pop = (i: number) => {
      if (m !== 'wave') return 1;
      const dx = (i % G) - 4.5, dy = Math.floor(i / G) - 4.5, u = (st.t - Math.hypot(dx, dy) * 70) / 420;
      return u <= 0 || u >= 1 ? 1 : 1 + 0.13 * Math.sin(Math.PI * u);
    };

    // Shadows first, so no shadow falls on a neighbour's cable.
    ctx.fillStyle = k.shadow;
    ctx.beginPath();
    for (let i = 0; i < N; i++) { const [x, y] = at(i); ctx.roundRect(x + sh, y + sh, dev, dev, rad); }
    ctx.fill();

    // Cables: drawn under the screens, so only the stretch across each gap shows, with a plug at both ends.
    if (cableP > 0) {
      const pulse = m === 'rounds' ? 1 - ease(st.t / roundMs(st.r)) : 0;
      ctx.lineCap = 'round';
      for (const [a, b] of edges) {
        const [ax, ay] = at(a), [bx, by] = at(b);
        const diag = ((a % G) + Math.floor(a / G)) / (2 * G - 2);
        const q = ease((cableP - diag * 0.55) / 0.45);
        if (q <= 0) continue;
        const horiz = b === a + 1;
        const x0 = horiz ? ax + dev - bez : ax + dev / 2, y0 = horiz ? ay + dev / 2 : ay + dev - bez;
        const x1 = horiz ? bx + bez : bx + dev / 2, y1 = horiz ? by + dev / 2 : by + bez;
        const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
        ctx.strokeStyle = k['wire-c'];
        ctx.lineWidth = Math.max(2, cell * 0.075) + pulse * 1.5;
        ctx.globalAlpha = 0.65 + 0.35 * pulse;
        ctx.beginPath();
        ctx.moveTo(mx + (x0 - mx) * q, my + (y0 - my) * q); ctx.lineTo(mx + (x1 - mx) * q, my + (y1 - my) * q);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    ctx.imageSmoothingEnabled = false;
    for (let i = 0; i < N; i++) {
      const [x, y] = at(i), z = pop(i);
      ctx.save();
      if (z !== 1) { ctx.translate(x + dev / 2, y + dev / 2); ctx.scale(z, z); ctx.translate(-x - dev / 2, -y - dev / 2); }
      ctx.fillStyle = k['metal-3'];
      ctx.strokeStyle = k.ink;
      ctx.lineWidth = line;
      ctx.beginPath(); ctx.roundRect(x, y, dev, dev, rad); ctx.fill(); ctx.stroke();
      ctx.drawImage(st.off, (i % G) * S, Math.floor(i / G) * S, S, S, x + bez, y + bez, dev - 2 * bez, dev - 2 * bez);
      // Power light under the glass: dark until the screen is cabled in.
      if (cell >= 40) {
        ctx.fillStyle = cableP >= 1 ? k.ok : k.board;
        ctx.beginPath(); ctx.arc(x + dev - bez * 0.9, y + dev - bez / 2, Math.min(1.6, bez / 3), 0, 7); ctx.fill();
      }
      ctx.restore();
    }
  };

  /** Values on show for the current moment. */
  const compose = () => {
    const st = s.current, d = st.disp, m = st.mode;
    if (m === 'idle') {
      // A faint living static, so the screens read as screens before anything happens.
      const r = rng(st.flick);
      for (let q = 0; q < d.length; q++) d[q] = st.cur[q] + (r.next() - 0.5) * 0.35;
    } else if (m === 'cables') d.set(st.cur);
    else if (m === 'rounds') {
      const e = ease(st.t / roundMs(st.r));
      for (let q = 0; q < d.length; q++) d[q] = st.cur[q] + (st.next[q] - st.cur[q]) * e;
    } else if (m === 'settle') {
      const e = ease(st.t / SETTLE_MS);
      for (let i = 0; i < N; i++) for (let p = 0; p < P; p++) d[i * P + p] = st.cur[i * P + p] + (picture[p] - st.cur[i * P + p]) * e;
    } else if (m === 'wave' || m === 'done') for (let i = 0; i < N; i++) d.set(picture, i * P);
    else if (m === 'scramble') {
      const e = ease(st.t / SCRAMBLE_MS);
      for (let q = 0; q < d.length; q++) d[q] = st.from[q] + (st.cur[q] - st.from[q]) * e;
    }
  };

  const step = () => { const st = s.current; mix(W, N, st.cur, P, st.next); };

  const tick = (dt: number) => {
    const st = s.current;
    st.t += dt;
    const f = st.fps; f.n++; f.t += dt;
    if (f.t > 1000) { (window as unknown as { __dpHeroFps: number }).__dpHeroFps = Math.round((f.n * 1000) / f.t); f.n = 0; f.t = 0; }
    if (st.mode === 'idle') {
      if (st.t < 110) return;
      st.t = 0; st.flick++;
    } else if (st.mode === 'cables' && st.t >= CABLE_MS) { setMode('rounds'); st.r = 0; step(); setRound(1); }
    else if (st.mode === 'rounds' && st.t >= roundMs(st.r)) {
      st.t -= roundMs(st.r);
      [st.cur, st.next] = [st.next, st.cur];
      st.r++;
      if (st.r >= ROUNDS) setMode('settle'); else { step(); setRound(st.r + 1); }
    } else if (st.mode === 'settle' && st.t >= SETTLE_MS) {
      setMode('wave');
      setSaid('All 100 screens now show the same cat. Each one only talks to its neighbours.');
    } else if (st.mode === 'wave' && st.t >= WAVE_MS) setMode('done');
    else if (st.mode === 'scramble' && st.t >= SCRAMBLE_MS) setMode('idle');
    compose(); draw();
  };

  const reduce = typeof window !== 'undefined' && reducedMotion();
  const running = mode !== 'done' && !(mode === 'idle' && reduce);
  useLoop(wrap, running, tick);

  useEffect(() => {
    compose(); draw();
    const ro = new ResizeObserver(() => draw());
    if (wrap.current) ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  useThemeChange(() => { s.current.ink = null; draw(); });

  const connect = () => {
    const st = s.current;
    setSaid('');
    if (reduce) {
      for (let r = 0; r < ROUNDS; r++) { step(); [st.cur, st.next] = [st.next, st.cur]; }
      setRound(ROUNDS); setMode('done'); compose(); draw();
      setSaid('All 100 screens now show the same cat. Each one only talks to its neighbours.');
      return;
    }
    setMode('cables'); setRound(0);
  };
  const scramble = () => {
    const st = s.current;
    st.from.set(st.disp);
    st.seed++;
    st.cur = noisy(st.seed);
    setSaid('The screens are scrambled again.');
    setRound(0);
    if (reduce) { setMode('idle'); compose(); draw(); return; }
    setMode('scramble');
  };

  const busy = mode !== 'idle' && mode !== 'done';
  const done = mode === 'done' || mode === 'wave';
  return (
    <div class="dp-screens">
      <div class="board" ref={wrap}>
        <canvas ref={cv} role="img" aria-label={done
          ? '100 small screens, cabled to their neighbours. All of them show the same cat.'
          : '100 small screens. Each holds the same picture, buried in its own noise.'} />
      </div>
      <div class="bar">
        {done
          ? <button type="button" class="btn" onClick={scramble}>Scramble again</button>
          : <button type="button" class={`btn${busy ? ' held' : ''}`} aria-disabled={busy} onClick={() => { if (!busy) connect(); }}>Connect them</button>}
        <p class="say">
          {done ? 'Each one only talks to its neighbours.' : busy ? round > 0 && <span class="round">Round {round}</span> : <span class="note">Can you see the picture?</span>}
        </p>
      </div>
      <p class="sr-only" aria-live="polite">{said}</p>
    </div>
  );
}
