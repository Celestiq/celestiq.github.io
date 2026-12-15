/**
 * One more thing: pull the server's plug (drag it, or press the button). The server goes dark; the two homes keep talking.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import Scene from './Scene';
import { ROUTES, rev, tween, type Pt } from './geo';
import { fly, fadeTrail, watch, type Flight } from './fly';
import { loadGo } from './go';
import { build } from './scenario';
import { newCfg } from './cfg';

/** Pulling the plug runs the Go server's own shutdown: two devices register, then every connection closes. */
async function stopServer(): Promise<string[] | null> {
  try {
    const g = await loadGo(() => {});
    await build(g, { netA: 'home', netB: 'home', nameA: 'device-a', nameB: 'device-b', ...newCfg() });
    const r = await g.call<{ log: string[] | null }>('unplug');
    return (r.log ?? []).map((l) => { try { const j = JSON.parse(l); return `${j.msg}: ${j.name}`; } catch { return l; } });
  } catch { return null; }
}

const SOCKET: Pt = [52, 150];          // centre of the wall socket
const HOME: Pt = [60, 150];            // the plug when it is in: it covers the socket
const REST: Pt = [122, 198];           // where it lands when pulled out
const PULL = 58;                       // how far the plug must travel before it comes out
const CORD: Pt = [172, 82];            // where the cord leaves the server

const cordD = (p: Pt, slack: number) => {
  const mx = (p[0] + 12 + CORD[0]) / 2, my = Math.max(p[1], CORD[1]) + 24 + slack;
  return `M${CORD[0]} ${CORD[1]}Q${mx} ${my} ${p[0] + 12} ${p[1]}`;
};

export default function Unplug() {
  const [plug, setPlug] = useState<Pt>(HOME);
  const [out, setOut] = useState(false);
  const [spark, setSpark] = useState(0);
  const [drag, setDrag] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const outRef = useRef(false);
  const busy = useRef(false);
  const [log, setLog] = useState<string[] | null>(null);

  // Messages cross the direct line the whole time, whether the server is on or off.
  useEffect(() => {
    loadGo(() => {}).catch(() => {}); // fetch the Go module early, so the pull feels instant
    const svg = box.current!.querySelector('svg')!;
    watch(svg);
    const e1 = svg.querySelector<SVGGElement>('[data-env]')!, t1 = svg.querySelector<SVGPathElement>('[data-trail]');
    let alive = true, ab = true;
    const flight: Flight = { cancelled: false };
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    (async () => {
      while (alive) {
        await fly(svg, e1, t1, ab ? ROUTES.direct : (rev(ROUTES.direct) as Pt[]), { flight });
        if (!alive || reduced) return;
        svg.classList.add(ab ? 'led-b' : 'led-a');
        await new Promise((r) => setTimeout(r, 600));
        svg.classList.remove('led-a', 'led-b');
        fadeTrail(t1, 300); e1.style.opacity = '0';
        await new Promise((r) => setTimeout(r, 380));
        ab = !ab;
      }
    })();
    return () => { alive = false; flight.cancelled = true; };
  }, []);

  const toSvg = (e: PointerEvent): Pt => {
    const svg = box.current!.querySelector('svg')!;
    const m = svg.getScreenCTM()!.inverse();
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m);
    return [p.x, p.y];
  };

  const popOut = async (from: Pt) => {
    outRef.current = true; setOut(true); setSpark((s) => s + 1);
    stopServer().then(setLog);
    navigator.vibrate?.(18);
    // the plug jumps a little past where it was let go, then drops to the mat with a small bounce
    const kick: Pt = [from[0] + 26, from[1] - 18];
    await tween(160, (t) => setPlug([from[0] + (kick[0] - from[0]) * t, from[1] + (kick[1] - from[1]) * t]));
    await tween(520, (t) => {
      const b = t < 0.72 ? (t / 0.72) ** 2 : 1 - Math.sin(((t - 0.72) / 0.28) * Math.PI) * 0.08;
      setPlug([kick[0] + (REST[0] - kick[0]) * Math.min(1, t * 1.2), kick[1] + (REST[1] - kick[1]) * b]);
    });
    setPlug(REST);
  };

  const down = (e: PointerEvent) => {
    if (busy.current) return;
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = toSvg(e);
    grab.current = { dx: plug[0] - p[0], dy: plug[1] - p[1] };
    setDrag(true);
  };
  const move = (e: PointerEvent) => {
    if (!grab.current) return;
    const p = toSvg(e);
    const want: Pt = [p[0] + grab.current.dx, p[1] + grab.current.dy];
    if (outRef.current) { setPlug(want); return; }
    const dx = want[0] - HOME[0], dy = want[1] - HOME[1], d = Math.hypot(dx, dy);
    if (d > PULL) { grab.current = null; setDrag(false); popOut([HOME[0] + (dx / d) * 16, HOME[1] + (dy / d) * 16]); return; }
    const k = (d / PULL) * 16 / (d || 1); // the socket holds on: the plug moves a little, then lets go
    setPlug([HOME[0] + dx * k, HOME[1] + dy * k]);
  };
  const up = () => {
    if (!grab.current) return;
    grab.current = null; setDrag(false);
    if (!outRef.current) tween(180, (t) => setPlug((p) => [p[0] + (HOME[0] - p[0]) * t, p[1] + (HOME[1] - p[1]) * t]));
    else tween(300, (t) => setPlug((p) => [p[0] + (REST[0] - p[0]) * t, p[1] + (REST[1] - p[1]) * t]));
  };

  /** The button does the same pull, for anyone who would rather tap. */
  const pull = async () => {
    if (busy.current) return;
    busy.current = true;
    if (outRef.current) {
      await tween(420, (t) => setPlug([REST[0] + (HOME[0] - REST[0]) * t, REST[1] + (HOME[1] - REST[1]) * t]));
      setPlug(HOME); outRef.current = false; setOut(false); setLog(null);
    } else {
      await tween(380, (t) => setPlug([HOME[0] + 16 * Math.sin(t * Math.PI / 2), HOME[1] + Math.sin(t * 40) * 1.2]));
      await popOut([HOME[0] + 16, HOME[1]]);
    }
    busy.current = false;
  };
  const key = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pull(); } };

  return (
    <div class="pl-unplug-wrap mat">
      <div class="pl-unplug" ref={box}>
        <Scene cls={`a-open b-open link-on cloud-dim ${out ? 'srv-off' : ''}`} label={out ? 'The server is unplugged and dark. Messages still cross between the two homes.' : 'The server is plugged into the wall. Messages cross straight between the two homes.'}>
          <rect class="o socket" x={SOCKET[0] - 22} y={SOCKET[1] - 26} width={44} height={52} rx={6} />
          <rect class="hole" x={SOCKET[0] - 2} y={SOCKET[1] - 12} width={5} height={9} rx={1} /><rect class="hole" x={SOCKET[0] - 2} y={SOCKET[1] + 4} width={5} height={9} rx={1} />
          <path class="cable" d={cordD(plug, out ? 26 : 0)} />
          <g key={spark} class={`spark-g${spark && out ? ' go' : ''}`}>
            {spark > 0 && out && <path class="spark" d={`M${SOCKET[0] + 24} ${SOCKET[1] - 8}l10 -8M${SOCKET[0] + 26} ${SOCKET[1] + 2}l13 0M${SOCKET[0] + 24} ${SOCKET[1] + 12}l10 8`} />}
          </g>
          <g class="plug" role="button" tabIndex={0} aria-label={out ? 'Plug the server back in' : 'Pull the server plug'} transform={`translate(${plug[0]} ${plug[1]})`}
            onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onKeyDown={key}>
            <circle class="hit" r={30} />
            <path class="o" d="M-12 -6h-10M-12 6h-10" style={{ strokeWidth: 3.5 }} />
            <rect class="o f-paper" x={-12} y={-14} width={26} height={28} rx={4} />
            <path class="o thin" d="M-4 -8v16M4 -8v16" />
          </g>
          {!out && !drag && <text class="hint" x={36} y={206} aria-hidden="true">pull the plug</text>}
        </Scene>
      </div>
      <div class="pl-unplug-bar">
        <button type="button" class={out ? 'btn quiet' : 'btn'} onClick={pull}>{out ? 'Plug it back in' : 'Unplug it'}</button>
        <p aria-live="polite">{out ? 'They keep talking.' : ''}</p>
      </div>
      {out && log && log.length > 0 && <pre class="pl-log" aria-label="My Go server's log">{log.join('\n')}</pre>}
    </div>
  );
}
