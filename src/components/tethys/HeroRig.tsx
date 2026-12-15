/** The hero: a desk seen from above. The AI asks to turn the arm. The visitor answers with one of two buttons.
 *  Motion is written straight to SVG attributes in requestAnimationFrame, so Preact renders only when the words change. */
import { useEffect, useRef, useState } from 'preact/hooks';

const P = { x: 212, y: 212 };        // servo shaft
const L = 150;                       // arm length, shaft to tip
const REST = 15;
const MUG = { x: 108, y: 170 };
const MUG_R = 24, ARM_W = 7;
const rad = (d: number) => (d * Math.PI) / 180;
const at = (a: number, r = L) => ({ x: P.x + r * Math.cos(rad(a)), y: P.y - r * Math.sin(rad(a)) });
const f = (n: number) => n.toFixed(1);

// Where the arm's leading edge first touches the mug, and how far along the arm.
const MUG_D = Math.hypot(MUG.x - P.x, MUG.y - P.y);
const MUG_A = (Math.atan2(P.y - MUG.y, MUG.x - P.x) * 180) / Math.PI;
const HIT = MUG_A - (Math.asin((MUG_R + ARM_W) / MUG_D) * 180) / Math.PI;
const R0 = MUG_D * Math.cos(rad(MUG_A - HIT));
const lead = (a: number) => ({ x: -Math.sin(rad(a)), y: -Math.cos(rad(a)) });   // the side the arm moves towards
const carried = (a: number) => {
  const u = at(a, R0 + (a - HIT) * 0.3), n = lead(a);
  return { x: u.x + (MUG_R + ARM_W) * n.x, y: u.y + (MUG_R + ARM_W) * n.y };
};
const SEP = 160;                                                  // the mug tips over and leaves the arm here
const FALL_V = lead(SEP);
const FALL = (Math.atan2(FALL_V.y, FALL_V.x) * 180) / Math.PI;
const SEP_AT = carried(SEP);
const SLIDE = 50;
const MUG_END = { x: SEP_AT.x + FALL_V.x * SLIDE, y: SEP_AT.y + FALL_V.y * SLIDE };
const MOUTH = { x: MUG_END.x + FALL_V.x * 26, y: MUG_END.y + FALL_V.y * 26 };

// Timeline of the spill, in seconds.
const T1 = 0.62;
const ACC = (2 * (HIT - REST)) / (T1 * T1);
const W2 = ACC * T1 * 0.55;                                       // the arm loses speed when it meets the mug
const tAt = (a: number) => T1 + (a - HIT) / W2;
const T_TIP = tAt(151), T_SEP = tAt(SEP), T_END = tAt(180), T_POUR = T_TIP + 0.16;
const SPILL = T_POUR + 1.9;

function blob(r: number, across: number, n: number, seed: number, cx = 0, cy = 0) {
  let s = seed;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  const pts = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2, k = 0.74 + rnd() * 0.46;
    return [cx + Math.cos(a) * r * k, cy + Math.sin(a) * across * k];
  });
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n], p1 = pts[i], p2 = pts[(i + 1) % n], p3 = pts[(i + 2) % n];
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + 'Z';
}
// The puddle is drawn along the fall direction (+x), from the mouth of the mug.
const POOL_A = blob(64, 44, 14, 7, 52, 0);
const POOL_B = blob(30, 26, 10, 21, 96, 34);
const POOL_DIR = 38;   // the coffee runs down the slope of the mat, towards open space
const DROPS = [[132, -30, 4.5], [150, 8, 3.4], [110, 52, 3.8], [84, -54, 3], [160, -18, 2.6], [64, 60, 3.2], [140, 40, 2.4]];

const sector = (from: number, to: number) => {
  const a = at(from), b = at(to);
  return `M${P.x} ${P.y} L${f(a.x)} ${f(a.y)} A${L} ${L} 0 0 0 ${f(b.x)} ${f(b.y)} Z`;
};
const arc = (from: number, to: number) => {
  const a = at(from), b = at(to);
  return `M${f(a.x)} ${f(a.y)} A${L} ${L} 0 0 0 ${f(b.x)} ${f(b.y)}`;
};

type Phase = 'ask1' | 'ask2' | 'spilled' | 'lit' | 'still';
const SAY: Record<Phase, string> = {
  ask1: 'May I turn the arm to 180°?',
  ask2: 'OK. May I turn it to 90°?',
  spilled: 'The AI cannot see your coffee. You can.',
  lit: 'The lamp is on. Your coffee is safe.',
  still: 'The arm stays still. The AI waits for you.',
};
const SCENE: Record<Phase, string> = {
  ask1: 'The arm points at the lamp side. The mug sits in the path of a turn to 180 degrees.',
  ask2: 'A turn to 90 degrees ends at the lamp switch, before the mug.',
  spilled: 'The arm swept to 180 degrees. It knocked the mug over, and coffee covers the mat.',
  lit: 'The arm stopped at 90 degrees on the switch. The lamp is on and the mug is upright.',
  still: 'Nothing moved. The arm is at rest and the mug is upright.',
};

const ease = (u: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, u)), 3);
const inOut = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2);
const clamp = (u: number) => Math.min(1, Math.max(0, u));

export default function HeroRig() {
  const [phase, setPhase] = useState<Phase>('ask1');
  const [busy, setBusy] = useState(false);
  const [card, setCard] = useState(true);
  const [wet, setWet] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const g = {
    scene: useRef<SVGGElement>(null), arm: useRef<SVGGElement>(null), armSh: useRef<SVGGElement>(null),
    mug: useRef<SVGGElement>(null), up: useRef<SVGGElement>(null), lie: useRef<SVGGElement>(null),
    pool: useRef<SVGGElement>(null), poolA: useRef<SVGGElement>(null), poolB: useRef<SVGGElement>(null), drops: useRef<SVGGElement>(null),
    rocker: useRef<SVGRectElement>(null), glow: useRef<SVGCircleElement>(null), bulb: useRef<SVGCircleElement>(null), note: useRef<SVGPathElement>(null),
  };
  const raf = useRef(0);
  const settle = useRef<(() => void) | null>(null);
  const intro = useRef(0);
  const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  const arm = (a: number, press = 0) => {
    const r = `rotate(${f(-a)} ${P.x} ${P.y})`;
    g.arm.current?.setAttribute('transform', r);
    g.armSh.current?.setAttribute('transform', `translate(${f(4 - 2.6 * press)} ${f(5 - 3.2 * press)}) ${r}`);
  };
  const mug = (x: number, y: number, k: number) => {
    g.mug.current?.setAttribute('transform', `translate(${f(x)} ${f(y)})`);
    g.up.current?.setAttribute('opacity', f(1 - k));
    g.up.current?.setAttribute('transform', `scale(${f(1 - 0.22 * k)})`);
    g.lie.current?.setAttribute('opacity', f(Math.min(1, k * 1.6)));
    g.lie.current?.querySelectorAll('.rot').forEach((e) => e.setAttribute('transform', `rotate(${f(FALL)}) scale(${f(0.55 + 0.45 * k)} 1)`));
  };
  const pool = (a: number, b: number, d: number) => {
    g.pool.current?.setAttribute('opacity', a > 0 || d > 0 ? '1' : '0');
    g.poolA.current?.setAttribute('transform', `scale(${f(Math.max(0.001, a))})`);
    g.poolB.current?.setAttribute('transform', `scale(${f(Math.max(0.001, b))})`);
    g.drops.current?.querySelectorAll('circle').forEach((c, i) => {
      const [x, y] = DROPS[i];
      c.setAttribute('transform', `translate(${f(x * d)} ${f(y * d)}) scale(${f(d > 0 ? 1 - 0.3 * d : 0)})`);
    });
  };
  const lamp = (k: number, rockerOn: boolean) => {
    g.glow.current?.setAttribute('opacity', f(k));
    g.bulb.current?.style.setProperty('fill', k > 0.4 ? 'var(--tape)' : 'var(--paper-2)');
    g.rocker.current?.setAttribute('transform', rockerOn ? 'translate(0 3)' : '');
    g.rocker.current?.style.setProperty('fill', rockerOn ? 'var(--tape)' : 'var(--paper)');
  };
  const shake = (k: number) => g.scene.current?.setAttribute('transform', k ? `translate(${f(-2.4 * k)} ${f(1.6 * k)})` : '');

  /** Runs frame(t) for dur seconds. With reduced motion only the last frame is drawn. */
  const play = (dur: number, frame: (t: number) => void) => new Promise<void>((done) => {
    // A new move replaces the old one. The old promise must still resolve, or its caller stays busy.
    cancelAnimationFrame(raf.current); settle.current?.(); settle.current = done;
    if (reduced()) { frame(dur); done(); return; }
    const t0 = performance.now();
    const step = (now: number) => {
      const t = Math.min(dur, (now - t0) / 1000);
      frame(t);
      if (t < dur) raf.current = requestAnimationFrame(step); else done();
    };
    raf.current = requestAnimationFrame(step);
  });

  const twitch = () => play(0.6, (t) => arm(REST + (t >= 0.6 ? 0 : 7.5 * Math.sin(t * Math.PI * 2 * 2.6) * Math.exp(-4.6 * t))));

  // An eager twitch once the rig comes into view: the AI wants to move, and has to wait.
  useEffect(() => {
    const el = root.current;
    if (!el || reduced()) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { if (intro.current === 0) intro.current = window.setTimeout(() => void twitch(), 700); io.disconnect(); }
    }, { threshold: 0.6 });
    io.observe(el);
    return () => { io.disconnect(); clearTimeout(intro.current); cancelAnimationFrame(raf.current); };
  }, []);

  const skipIntro = () => { clearTimeout(intro.current); intro.current = -1; };

  async function approve() {
    skipIntro();
    setBusy(true); setCard(false);
    if (phase === 'ask1') {
      setWet(true);
      await play(SPILL, (t) => {
        let a: number;
        if (t < T1) a = REST + 0.5 * ACC * t * t;
        else if (t < T_END) a = HIT + W2 * (t - T1);
        else { const u = t - T_END; a = 180 + 6 * Math.exp(-7 * u) * Math.sin(17 * u); }
        arm(a);
        let m = MUG;
        if (t >= T1 && t < T_SEP) m = carried(Math.min(a, SEP));
        else if (t >= T_SEP) { const s = SLIDE * ease((t - T_SEP) / 0.5); m = { x: SEP_AT.x + FALL_V.x * s, y: SEP_AT.y + FALL_V.y * s }; }
        mug(m.x, m.y, ease((t - T_TIP) / 0.24));
        pool(ease((t - T_POUR) / 1.5), ease((t - T_POUR - 0.25) / 1.6), ease((t - T_POUR) / 0.5));
        const j = t - T1;
        shake(j > 0 && j < 0.2 ? Math.sin(j * 70) * (1 - j / 0.2) : 0);
      });
      setPhase('spilled');
    } else {
      await play(1.5, (t) => {
        const a = REST + (90 - REST) * inOut(clamp(t / 0.8));
        const press = t > 0.8 && t < 1.0 ? Math.sin(((t - 0.8) / 0.2) * Math.PI) : 0;
        arm(a, press);
        const on = t > 0.88;
        const u = t - 0.9;
        lamp(!on ? 0 : u < 0.06 ? 0.75 : u < 0.13 ? 0.2 : 0.2 + 0.8 * ease((u - 0.13) / 0.35), on);
      });
      setPhase('lit');
    }
    setCard(true); setBusy(false);
  }

  async function deny() {
    skipIntro();
    if (phase === 'ask1') { setPhase('ask2'); if (!reduced()) { setBusy(true); await new Promise((r) => setTimeout(r, 350)); await twitch(); setBusy(false); } }
    else setPhase('still');
  }

  async function again() {
    setBusy(true); setCard(false);
    if (phase === 'spilled') {
      await play(0.9, (t) => {
        const k = clamp(t / 0.35);
        g.pool.current?.setAttribute('opacity', f(1 - k));
        g.lie.current?.setAttribute('opacity', f(1 - k));
        arm(180 - (180 - REST) * inOut(clamp((t - 0.2) / 0.7)));
        if (t > 0.5) { mug(MUG.x, MUG.y, 0); g.up.current?.setAttribute('opacity', f(clamp((t - 0.5) / 0.3))); }
      });
      pool(0, 0, 0); mug(MUG.x, MUG.y, 0);
    } else if (phase === 'lit') {
      lamp(0, false);
      await play(0.6, (t) => arm(90 - (90 - REST) * inOut(clamp(t / 0.6))));
    }
    setWet(false);
    setPhase('ask1'); setCard(true);
    if (!reduced()) { await new Promise((r) => setTimeout(r, 400)); await twitch(); }
    setBusy(false);
  }

  const asking = phase === 'ask1' || phase === 'ask2';
  const target = phase === 'ask2' ? 90 : 180;

  return (
    <div class={`hr hr-${phase}${wet ? ' hr-spilt' : ''}`} ref={root} data-busy={busy ? '1' : undefined}>
      <div class="hr-scene">
        <div class="hr-box">
          <svg viewBox="0 0 400 340" class="hr-svg" role="img" aria-label={`A desk seen from above: a small computer board, a servo with a long wooden arm, a coffee mug and a lamp switch. ${SCENE[phase]}`}>
            <defs>
              <radialGradient id="hr-glow">
                <stop offset="0" style="stop-color:var(--tape);stop-opacity:.75" />
                <stop offset=".5" style="stop-color:var(--tape);stop-opacity:.3" />
                <stop offset="1" style="stop-color:var(--tape);stop-opacity:0" />
              </radialGradient>
            </defs>
            <g ref={g.scene}>
              <circle ref={g.glow} cx="296" cy="132" r="176" fill="url(#hr-glow)" opacity="0" />

              <g ref={g.pool} opacity="0" transform={`translate(${f(MOUTH.x)} ${f(MOUTH.y)}) rotate(${POOL_DIR})`}>
                <g ref={g.poolA} transform="scale(0.001)"><path d={POOL_A} class="hr-wet" transform="scale(1.12)" /><path d={POOL_A} class="hr-coffee" /></g>
                <g ref={g.poolB} transform="scale(0.001)"><path d={POOL_B} class="hr-wet" transform="scale(1.15)" /><path d={POOL_B} class="hr-coffee" /></g>
                <g ref={g.drops}>{DROPS.map(([, , r]) => <circle r={r} class="hr-coffee" transform="scale(0)" />)}</g>
              </g>

              {/* lamp, its cable and the switch on the cable */}
              <path d="M128 -120 C 140 -20, 166 52, 196 57" class="hr-cable" />
              <path d="M228 57 C 270 58, 300 30, 368 34" class="hr-cable" /><path d="M404 10 C 440 0, 470 -30, 520 -60" class="hr-cable" />
              <g transform="translate(4 4)" class="hr-sh"><rect x="194" y="45" width="36" height="24" rx="8" /><circle cx="384" cy="24" r="30" /><circle cx="344" cy="88" r="23" /></g>
              <rect x="194" y="45" width="36" height="24" rx="8" class="hr-switch" />
              <rect ref={g.rocker} x="203" y="48" width="18" height="14" rx="4" class="hr-rocker" />
              <circle cx="384" cy="24" r="30" class="hr-lampbase" />
              <circle cx="384" cy="24" r="9" class="hr-metal3" />
              <path d="M384 24 L 364 56 L 344 88" class="hr-lamparm-o" />
              <path d="M384 24 L 364 56 L 344 88" class="hr-lamparm" />
              <circle cx="364" cy="56" r="5" class="hr-metal3" />
              <circle cx="344" cy="88" r="23" class="hr-lamphead" />
              <circle ref={g.bulb} cx="344" cy="88" r="12" class="hr-bulb" />

              {/* the board: an ESP32 DevKit V1 */}
              <path d="M218 292 C 200 296, 194 330, 184 460" class="hr-usb" />
              <rect x="234" y="256" width="160" height="80" rx="6" class="hr-sh" />
              <rect x="230" y="252" width="160" height="80" rx="6" class="hr-board" />
              {Array.from({ length: 15 }, (_, i) => <><rect x={238 + i * 9.6} y="255" width="5" height="5" class="hr-pin" /><rect x={238 + i * 9.6} y="324" width="5" height="5" class="hr-pin" /></>)}
              <rect x="320" y="268" width="56" height="48" rx="2" class="hr-module" />
              <path d="M328 278 h40 M328 306 h40" class="hr-modline" />
              <path d="M378 272 v6 h6 v8 h-6 v8 h6 v8 h-6 v8" class="hr-antenna" />
              <rect x="216" y="282" width="18" height="20" rx="2" class="hr-usbport" />
              <rect x="246" y="270" width="10" height="10" rx="2" class="hr-metal3" />
              <rect x="246" y="304" width="10" height="10" rx="2" class="hr-metal3" />
              <circle cx="286" cy="292" r="3.5" class="hr-led" />

              {/* the servo's three wires */}
              <path d="M274 205 C 300 205, 308 226, 309 256" class="hr-wire w1" />
              <path d="M274 212 C 306 212, 318 230, 319 256" class="hr-wire w2" />
              <path d="M274 219 C 312 219, 328 234, 328 256" class="hr-wire w3" />

              {/* SG90 servo */}
              <g transform="translate(4 4)" class="hr-sh"><rect x="186" y="206" width="100" height="12" rx="3" /><rect x="198" y="196" width="76" height="32" rx="4" /></g>
              <rect x="186" y="206" width="100" height="12" rx="3" class="hr-servo" />
              <circle cx="192" cy="212" r="2.6" class="hr-hole" /><circle cx="280" cy="212" r="2.6" class="hr-hole" />
              <rect x="198" y="196" width="76" height="32" rx="4" class="hr-servo" />
              <circle cx="232" cy="212" r="8" class="hr-servo" />

              {/* the mug, upright and lying down */}
              <g ref={g.mug} transform={`translate(${MUG.x} ${MUG.y})`}>
                <g ref={g.lie} opacity="0">
                  <g transform="translate(3 4)"><g class="rot"><rect x="-24" y="-17" width="50" height="34" rx="8" class="hr-sh" /></g></g>
                  <g class="rot">
                    <rect x="-8" y="-29" width="18" height="15" rx="6" class="hr-mug" />
                    <rect x="-24" y="-17" width="50" height="34" rx="8" class="hr-mug" />
                    <ellipse cx="26" cy="0" rx="6" ry="16" class="hr-mouth" />
                  </g>
                </g>
                <g ref={g.up}>
                  <circle cx="4" cy="5" r="24" class="hr-sh" />
                  <rect x="-33" y="-8" width="18" height="16" rx="7" transform="rotate(30)" class="hr-mug" />
                  <circle r="24" class="hr-mug" />
                  <circle r="18" class="hr-coffee hr-in" />
                  <circle r="11" class="hr-crema" />
                </g>
              </g>
              <path ref={g.note} d="M52 236 C 62 222, 76 206, 90 193" class="hr-pencil hr-notemark" />

              {/* the path the AI asks for */}
              {asking && !busy && (
                <g class="hr-ghost" key={target}>
                  <path d={sector(REST, target)} class="hr-sector" />
                  <path d={arc(REST + 4, target)} class="hr-arc" />
                  <g transform={`rotate(${-target} ${P.x} ${P.y})`}><rect x={P.x + 10} y={P.y - 7} width={L - 3} height="14" rx="7" class="hr-ghostarm" /></g>
                </g>
              )}

              {/* the arm: a wooden stick screwed to the servo horn */}
              <g ref={g.armSh} transform={`translate(4 5) rotate(${-REST} ${P.x} ${P.y})`} class="hr-sh">
                <rect x={P.x - 12} y={P.y - 8} width={L + 19} height="16" rx="8" />
              </g>
              <g ref={g.arm} transform={`rotate(${-REST} ${P.x} ${P.y})`}>
                <rect x={P.x - 12} y={P.y - 6} width="46" height="12" rx="6" class="hr-horn" />
                <rect x={P.x + 10} y={P.y - 7} width={L - 3} height="14" rx="7" class="hr-stick" />
                <path d={`M${P.x + 46} ${P.y - 1.5} H${P.x + L - 14}`} class="hr-grain" />
                <circle cx={P.x + 20} cy={P.y} r="2.6" class="hr-metal3" />
                <circle cx={P.x + 30} cy={P.y} r="2.6" class="hr-metal3" />
                <circle cx={P.x} cy={P.y} r="10" class="hr-horn" />
                <circle cx={P.x} cy={P.y} r="3.2" class="hr-metal3" />
              </g>
            </g>
          </svg>
          <p class={`hr-card${asking ? ' ai' : ''}${card ? '' : ' gone'}`} aria-live="polite">
            {asking && <span class="tape" style="--r:-3deg">AI</span>}
            <span class="hr-say">{SAY[phase]}</span>
          </p>
          <p class="note hr-note" aria-hidden="true">my coffee</p>
        </div>
      </div>
      <div class="hr-bar">
        {asking ? (
          <>
            <button type="button" class="btn" onClick={() => void approve()} disabled={busy}>Approve</button>
            <button type="button" class="btn quiet" onClick={() => void deny()} disabled={busy}>Deny</button>
          </>
        ) : (
          <button type="button" class="btn" onClick={() => void again()} disabled={busy}>{phase === 'spilled' ? 'Clean up and try again' : 'Start again'}</button>
        )}
      </div>
    </div>
  );
}
