/** One more thing: two workers (charts, music) feed one machine that saves the video.
 *  Without a join the machine fires for each worker and saves twice. With the fix, a gate waits for both.
 *  A drawing of LangGraph's rule with made-up timings; the scene is a pure function of (mode, t). */
import { useEffect, useRef, useState } from 'preact/hooks';
import Guide, { type Step } from '../bench/Guide';

type Mode = 'idle' | 'bug' | 'fix';
const END = { idle: 0, bug: 5.2, fix: 6.2 };
const clamp = (v: number) => Math.max(0, Math.min(1, v));
const ease = (v: number) => 1 - Math.pow(1 - clamp(v), 3);
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

function Note({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g class="br-note" transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M2 4v-15l10-3v15" />
      <ellipse cx="-1" cy="4" rx="4" ry="3" /><ellipse cx="9" cy="1" rx="4" ry="3" />
    </g>
  );
}

function Card({ x, y, charts, music, rot = 0, fade = 1 }: { x: number; y: number; charts: boolean; music: boolean; rot?: number; fade?: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) scale(1.3)`} style={`opacity:${fade}`}>
      <rect class="br-card" x="-19" y="-60" width="38" height="60" rx="6" />
      <rect class="br-cscr" x="-14" y="-54" width="28" height="44" rx="3" />
      {charts && <g class="br-cbars"><rect x="-10" y="-26" width="5" height="12" /><rect x="-3" y="-34" width="5" height="20" /><rect x="4" y="-22" width="5" height="8" /></g>}
      {music && <Note x={-2} y={-38} s={0.55} />}
    </g>
  );
}

function Tape({ x, y, w, text, r = -2 }: { x: number; y: number; w: number; text: string; r?: number }) {
  return (
    <g transform={`rotate(${r} ${x + w / 2} ${y})`}>
      <path class="br-tape" d={`M${x} ${y - 12}h${w}l-2 6 2 6 -2 6 2 6h${-w}l2 -6 -2 -6 2 -6z`} />
      <text class="br-tapet" x={x + w / 2} y={y + 6}>{text}</text>
    </g>
  );
}

function Scene({ mode, t }: { mode: Mode; t: number }) {
  const fix = mode === 'fix';
  const o = fix ? 0.6 : 0;            // the gate drops in first
  const T = mode === 'idle' ? -1 : t - o;
  // Charts: four cards drawn one by one, then carried along the top belt.
  const made = mode === 'idle' ? 0 : [0.5, 1.1, 1.7, 2.3].filter((at) => T >= at).length;
  const cGo = ease((T - 2.5) / 1.0);
  const music = T >= 0.2 && mode !== 'idle';
  const mGo = ease((T - 0.3) / 1.0);
  // Where each parcel is. Bug: each goes straight in. Fix: each waits at the gate until both are there.
  const gateUp = fix ? ease((T - 3.6) / 0.3) : 0;
  const cIn = fix ? ease((T - 3.9) / 0.3) : ease((T - 3.5) / 0.25);
  const mIn = fix ? ease((T - 3.9) / 0.3) : ease((T - 1.3) / 0.25);
  const waiting = fix && T > 1.3 && T < 3.9;
  const hop = waiting ? -Math.abs(Math.sin(T * 9)) * 5 : 0;
  const cx = lerp(lerp(86, 196, cGo), 252, cIn), cy = lerp(lerp(70, 112, cGo), 136, cIn);
  const mx = lerp(lerp(86, 196, mGo), 252, mIn), my = lerp(lerp(214, 172, mGo), 150, mIn) + hop;
  // Saves: when the machine fires, it shakes, the lamp lights, and a card drops into the tray.
  const saves = fix ? [{ at: 4.2, charts: true, music: true }] : [{ at: 1.5, charts: false, music: true }, { at: 3.7, charts: true, music: true }];
  const fired = saves.filter((s) => T >= s.at);
  const shaking = saves.some((s) => T >= s.at && T < s.at + 0.5);
  const shake = shaking ? Math.sin(T * 70) * 2.2 : 0;
  const lamp = shaking;
  const gateIn = fix ? ease(t / 0.5) : 0;
  const arrivedC = fix && cGo >= 1, arrivedM = fix && mGo >= 1;
  const pen = made < 4 && mode !== 'idle' ? Math.sin(T * 7) * 16 : 0;
  const spin = mode === 'idle' ? 0 : (T * 240) % 360;

  return (
    <svg class="br-svg" viewBox="0 0 360 312" role="img" aria-label={mode === 'idle' ? 'Two workers, charts and music, feed one machine that saves the video. Nothing has run yet.'
      : fix ? 'A gate holds the music until the charts arrive. The machine saves one video, with charts and music.'
      : 'The music arrives first, and the machine saves a video with no charts. Then the charts arrive, and it saves a second video on top of the first.'}>
      {/* belts */}
      <g class="br-belt"><path d="M84 78 204 120" /><path d="M84 222 204 180" /></g>
      <g class="br-roll">{[0, 1, 2, 3].map((i) => <><circle cx={lerp(92, 196, i / 3)} cy={lerp(81, 117, i / 3)} r="3" /><circle cx={lerp(92, 196, i / 3)} cy={lerp(219, 183, i / 3)} r="3" /></>)}</g>

      {/* charts worker: a little plotter at a desk */}
      <rect class="br-sh" x="17" y="45" width="76" height="62" rx="6" />
      <rect class="br-obj" x="12" y="40" width="76" height="62" rx="6" />
      <rect class="br-paper" x="22" y="52" width="40" height="40" rx="2" />
      <path class="br-arm" d={`M50 44 L${42 + pen} 70`} /><circle class="br-tip" cx={42 + pen} cy="70" r="3.5" />
      <Tape x={14} y={28} w={66} text="Charts" />

      {/* music worker: a record player */}
      <rect class="br-sh" x="17" y="193" width="76" height="62" rx="6" />
      <rect class="br-obj" x="12" y="188" width="76" height="62" rx="6" />
      <g transform={`rotate(${spin} 44 219)`}><circle class="br-rec" cx="44" cy="219" r="22" /><path class="br-groove" d="M44 203a16 16 0 0 1 16 16" /><circle class="br-paper" cx="44" cy="219" r="6" /></g>
      <path class="br-arm" d="M78 196 L72 226" />
      <Tape x={14} y={270} w={58} text="Music" r={2} />

      {/* the parcels */}
      {made > 0 && cIn < 1 && (
        <g transform={`translate(${cx} ${cy})`}>
          {Array.from({ length: made }, (_, i) => <rect class="br-chart" x={-16 + i * 2} y={-14 - i * 3} width="30" height="22" rx="2" />)}
          {made > 0 && (() => { const tx = -16 + (made - 1) * 2, ty = -14 - (made - 1) * 3; return <g class="br-cbars"><rect x={tx + 6} y={ty + 10} width="4" height="8" /><rect x={tx + 13} y={ty + 5} width="4" height="13" /><rect x={tx + 20} y={ty + 12} width="4" height="6" /></g>; })()}
        </g>
      )}
      {music && mIn < 1 && (
        <g transform={`translate(${mx} ${my})`}><rect class="br-box" x="-17" y="-16" width="34" height="30" rx="3" /><Note x={-3} y={5} s={0.85} /></g>
      )}

      {/* the gate (only after the fix) */}
      {fix && (
        <g style={`opacity:${gateIn}`}>
          <g transform={`translate(0 ${-92 * gateUp + (1 - gateIn) * -30})`}>
            <rect class="br-gate" x="207" y="98" width="10" height="98" rx="2" />
            {[0, 1, 2, 3, 4].map((i) => <rect class="br-stripe" x="207" y={104 + i * 19} width="10" height="9" />)}
          </g>
          <circle class={arrivedC ? 'br-light on' : 'br-light'} cx="212" cy="88" r="6" />
          <circle class={arrivedM ? 'br-light on' : 'br-light'} cx="212" cy="208" r="6" />
        </g>
      )}

      {/* the machine that saves the video */}
      <g transform={`translate(${shake} 0)`}>
        <rect class="br-sh" x="227" y="93" width="100" height="112" rx="8" />
        <rect class="br-mach" x="222" y="88" width="100" height="112" rx="8" />
        <rect class="br-mouth" x="222" y="112" width="10" height="64" />
        <circle class={lamp ? 'br-lamp on' : 'br-lamp'} cx="300" cy="104" r="7" />
        <text class="br-count" x="244" y="150">Saves: {fired.length}</text>
        <rect class="br-slot" x="250" y="190" width="44" height="6" rx="2" />
        <Tape x={226} y={78} w={100} text="Save video" r={1.5} />
      </g>

      {/* the tray where saved videos land */}
      <path class="br-tray" d="M236 300 v-62 h72 v62 z" />
      {fired.map((s, i) => {
        const drop = ease((T - s.at - 0.15) / 0.35);
        // A later save lands on top and knocks this one out of the tray: it is gone from the disk.
        const k = fired.length > i + 1 ? ease((T - fired[i + 1].at - 0.45) / 0.35) : 0;
        return <Card key={i} x={lerp(272, 214, k)} y={lerp(204, 292, drop) + 10 * k} rot={-32 * k} fade={1 - 0.5 * k} charts={s.charts} music={s.music} />;
      })}
      {!fix && fired.length === 2 && T > 4.15 && T < 5 && (
        <g class="br-poof"><path d="M250 236l-8-8M262 230l-2-11M294 236l8-8M282 230l2-11" /></g>
      )}
    </svg>
  );
}

export default function BugRace() {
  const [mode, setMode] = useState<Mode>('idle');
  const [t, setT] = useState(0);
  const raf = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const play = (m: Mode) => new Promise<void>((done) => {
    // Keep the whole scene in view while it runs: its top below the nav bar.
    const g = box.current?.closest('.guide');
    if (g) {
      const r = g.getBoundingClientRect(), nav = 72;
      const shift = r.top < nav || r.bottom > innerHeight ? Math.min(r.top - nav, Math.max(0, r.bottom - innerHeight + 12)) : 0;
      if (r.top < nav) window.scrollBy({ top: r.top - nav, behavior: reduced() ? 'auto' : 'smooth' });
      else if (shift > 0) window.scrollBy({ top: shift, behavior: reduced() ? 'auto' : 'smooth' });
    }
    cancelAnimationFrame(raf.current);
    setMode(m);
    if (reduced()) { setT(END[m]); done(); return; }
    let last = performance.now(), now = 0;
    setT(0);
    const tick = (ts: number) => {
      now = Math.min(END[m], now + Math.min(0.05, (ts - last) / 1000)); last = ts;
      setT(now);
      if (now < END[m]) raf.current = requestAnimationFrame(tick); else done();
    };
    raf.current = requestAnimationFrame(tick);
  });
  useEffect(() => () => cancelAnimationFrame(raf.current), []);
  const steps: Step[] = [
    { press: 'Run it', run: () => play('bug'), result: 'It saved twice. The first video has no charts.' },
    { press: 'Apply the fix', run: () => play('fix'), result: 'One line of code makes it wait for both.' },
  ];
  return (
    <Guide steps={steps} start="Two workers feed one machine. The machine saves the video." onReset={() => { cancelAnimationFrame(raf.current); setMode('idle'); setT(0); }}>
      <div class="br" ref={box}><Scene mode={mode} t={t} /></div>
    </Guide>
  );
}
