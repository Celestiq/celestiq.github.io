/**
 * The guided demo: three presses on the two-home scene. Each press runs the Go module (server and codec, compiled to
 * WebAssembly) through scenario.ts, then plays the result as pictures. The full controls load on request.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import Guide, { type Step } from '../bench/Guide';
import Scene from './Scene';
import { loadGo, WASM_GZ_BYTES, type GoApi } from './go';
import { build, type Trace } from './scenario';
import type { Addr, NetKind } from './nat';
import { ROUTES, RELAY_AB, rev, wait, type Pt } from './geo';
import { fly, fadeTrail, lenOf } from './fly';
import saved from './fallback.json';

type Load = { s: 'idle' | 'ready' | 'error' } | { s: 'loading'; got: number; total: number };
const BEATS = ['Both devices sign in.', 'The server shares their addresses.', 'Both call at the same time.', 'The path is open.'];
const SEND = ['device-a sends a message.', 'device-b has it. The server is not on the path.'];
const STRICT = ["device-b's router is stricter.", 'Both call at the same time.', 'The stricter router blocks the calls.', 'The relay passes the message on.'];
import { newCfg, type Cfg } from './cfg';
/** What the pictures need from a run: the public address each device is told about the other, and the outcome. */
interface Mini { pub: Record<'A' | 'B', Addr>; outcome: 'direct' | 'relay' }
const srflx = (lines: string[]): Addr => { const m = lines.find((l) => l.includes('typ srflx'))!.split(' '); return { ip: m[4], port: +m[5] }; };

const upLen = lenOf(ROUTES.upA);
const relUp = lenOf(ROUTES.relA), relIn = lenOf(ROUTES.inRelay);
const toDoor = (p: Pt[]) => rev(p).slice(0, -1) as Pt[]; // from the top down to the door, stopping before the device

export default function Demo() {
  const [load, setLoad] = useState<Load>({ s: 'idle' });
  const api = useRef<GoApi | null>(null);
  const loading = useRef<Promise<GoApi | null> | null>(null);
  const cfg = useMemo(newCfg, []);
  const svgBox = useRef<HTMLDivElement>(null);
  const [cls, setCls] = useState('');
  const [beat, setBeat] = useState(-1);
  const [list, setList] = useState(BEATS);
  const [tags, setTags] = useState(false);
  const [cards, setCards] = useState<Record<'A' | 'B', Addr> | null>(null);
  const [x, setX] = useState<'' | 'both'>('');
  const [boom, setBoom] = useState(false);
  const [full, setFull] = useState(false);
  const [Eng, setEng] = useState<null | ((p: { go: GoApi | null; cfg: Cfg }) => any)>(null);
  const [savedRun, setSavedRun] = useState(false);
  const run = useRef(0);

  const start = () => {
    if (loading.current) return loading.current;
    setLoad({ s: 'loading', got: 0, total: WASM_GZ_BYTES });
    loading.current = loadGo((got, total) => setLoad({ s: 'loading', got, total }))
      .then((g) => { api.current = g; setLoad({ s: 'ready' }); return g; })
      .catch(() => { setLoad({ s: 'error' }); return null; });
    return loading.current;
  };
  useEffect(() => { start(); }, []); // this island hydrates when the demo scrolls into view

  const el = () => {
    const svg = svgBox.current!.querySelector('svg')!;
    return { svg, e1: svg.querySelector<SVGGElement>('[data-env]')!, e2: svg.querySelector<SVGGElement>('[data-env2]')!, t1: svg.querySelector<SVGPathElement>('[data-trail]'), t2: svg.querySelector<SVGPathElement>('[data-trail2]') };
  };
  const hideEnv = () => { const { e1, e2, t1, t2 } = el(); e1.style.opacity = '0'; e2.style.opacity = '0'; fadeTrail(t1, 250); fadeTrail(t2, 250); };

  const trace = async (netB: NetKind): Promise<Mini> => {
    const g = await start();
    if (g) {
      try {
        const t: Trace = await build(g, { netA: 'home', netB, nameA: 'device-a', nameB: 'device-b', ...cfg });
        const c = t.steps[t.steps.length - 1].snap.cands;
        return { pub: { A: srflx(c.B), B: srflx(c.A) }, outcome: t.outcome };
      } catch { /* fall through to the saved run */ }
    }
    setSavedRun(true);
    return (netB === 'strict' ? saved.strict : saved.home) as Mini;
  };

  const reset = (c = '') => { run.current++; setCls(c); setBeat(-1); setTags(false); setCards(null); setX(''); setBoom(false); hideEnv(); };

  /** The four beats of step 1. */
  const beats = async (t: Mini, strict: boolean, fast = false) => {
    const { svg, e1, e2, t1, t2 } = el();
    const speed = fast ? 560 : 300;
    setBeat(0);
    await Promise.all([fly(svg, e1, t1, ROUTES.upA, { speed, hide: [upLen - 4, 1e9] }), fly(svg, e2, t2, ROUTES.upB, { speed, hide: [upLen - 4, 1e9] })]);
    setTags(true);
    await wait(fast ? 250 : 550);
    fadeTrail(t1); fadeTrail(t2);
    setBeat(1);
    await Promise.all([fly(svg, e1, t1, toDoor(ROUTES.upA), { speed }), fly(svg, e2, t2, toDoor(ROUTES.upB), { speed })]);
    setCards({ A: t.pub.A, B: t.pub.B });
    e1.style.opacity = '0'; e2.style.opacity = '0'; fadeTrail(t1); fadeTrail(t2);
    await wait(fast ? 600 : 1100);
    setBeat(2);
    setCls(strict ? 'a-open b-strict knock' : 'a-open b-open knock');
    await wait(450);
    const mid = strict ? 276 : 200;
    await Promise.all([
      fly(svg, e1, null, [ROUTES.direct[0], ROUTES.direct[1], [mid - 12, 392]], { speed: 420 }),
      strict ? fly(svg, e2, null, [ROUTES.direct[3], [290, 392]], { speed: 420 }) : fly(svg, e2, null, [ROUTES.direct[3], ROUTES.direct[2], [mid + 12, 392]], { speed: 420 }),
    ]);
    if (strict) { setX('both'); await wait(900); e1.style.opacity = '0'; e2.style.opacity = '0'; return; }
    setBoom(true);
    e1.style.opacity = '0'; e2.style.opacity = '0';
    await wait(260);
    setBeat(3);
    setCls('a-open b-open link-on cloud-dim led-a led-b');
    await wait(700);
    setCls('a-open b-open link-on cloud-dim');
  };

  const steps: Step[] = [
    {
      press: 'Connect',
      run: async () => { reset(); setList(BEATS); setSavedRun(false); const t = await trace('home'); await beats(t, false); },
      result: 'The path is open.',
    },
    {
      press: 'Send a message',
      run: async () => {
        const { svg, e1, t1 } = el();
        setCards(null); setTags(false); setBoom(false);
        setList(SEND); setBeat(0);
        await fly(svg, e1, t1, ROUTES.direct, {});
        setBeat(1);
        setCls('a-open b-open link-on cloud-dim led-b');
        await wait(700);
        fadeTrail(t1); e1.style.opacity = '0';
        setCls('a-open b-open link-on cloud-dim');
      },
      result: 'It went straight across. The server saw nothing.',
    },
    {
      press: 'Try a stricter router',
      run: async () => {
        reset('b-strict');
        setList(STRICT); setBeat(0);
        const t0 = wait(500);
        await trace('strict'); // the Go server runs the whole exchange; the pictures show its outcome
        await t0;
        const { svg, e1, e2, t1 } = el();
        setBeat(1);
        setCls('a-open b-strict knock');
        await wait(400);
        await Promise.all([
          fly(svg, e1, null, [ROUTES.direct[0], ROUTES.direct[1], [262, 392]], { speed: 520 }),
          fly(svg, e2, null, [ROUTES.direct[3], [290, 392]], { speed: 520 }),
        ]);
        setX('both'); setBeat(2);
        await wait(700);
        e1.style.opacity = '0'; e2.style.opacity = '0'; setX('');
        setBeat(3);
        setCls('a-open b-strict relay-on cloud-dim');
        await wait(350);
        await fly(svg, e1, t1, RELAY_AB, { hide: [relUp, relUp + relIn], pause: 200, speed: 460 });
        setCls('a-open b-strict relay-on cloud-dim led-b');
        await wait(450);
        e1.style.opacity = '0';
      },
      result: 'This router blocks direct calls. PeerLink uses a relay, a server that passes messages on.',
    },
  ];

  const openFull = () => {
    setFull(true);
    import('./Engineer').then((m) => setEng(() => m.default));
  };
  useEffect(() => { if (Eng) document.getElementById('pl-full')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [Eng]);

  const pct = load.s === 'loading' ? Math.round((load.got / load.total) * 100) : 0;
  const loadLine = load.s === 'loading' ? `Loading my Go code, about 1 MB: ${pct}%`
    : load.s === 'error' || savedRun ? 'My Go code did not load. You see a saved run.'
      : load.s === 'ready' ? 'My Go code runs in this tab.' : 'My Go code loads when you reach this part.';

  const nameTag = tags && <g class="tags"><text class="tag" x={160} y={56} text-anchor="end">device-a</text><text class="tag" x={240} y={56}>device-b</text></g>;
  const card = (d: 'A' | 'B', a: Addr) => {
    const cx = d === 'A' ? 82 : 318;
    return (
      <g class="card" key={d}>
        <rect x={cx - 72} y={128} width={144} height={88} rx={4} />
        <text class="cap" x={cx} y={152} text-anchor="middle">{d === 'A' ? 'device-b is at' : 'device-a is at'}</text>
        <text x={cx} y={178} text-anchor="middle">{a.ip}</text>
        <text x={cx} y={202} text-anchor="middle">port {a.port}</text>
      </g>
    );
  };

  return (
    <>
      <div class="pl-demo"><Guide steps={steps} start="Two homes, two routers. Press Connect." onReset={() => reset()} full={{ label: 'Open all the controls', open: openFull }}>
        <div class="pl-g">
          <div class="pl-side">
            <ol class="pl-beats" aria-hidden="true">{list.map((b, i) => <li key={b} class={i < beat ? 'done' : i === beat ? 'now' : ''}>{b}</li>)}</ol>
            <p class="pl-load">{loadLine}{load.s === 'loading' && <progress max={100} value={pct} aria-hidden="true" />}</p>
          </div>
          <div ref={svgBox}>
            <p class="pl-beat" aria-hidden="true">{beat >= 0 ? list[beat] : ''}</p>
            <p class="sr-only" aria-live="polite">{beat >= 0 ? list[beat] : ''}</p>
            <Scene cls={cls} label="Two homes with a router for a door. A server sits in the cloud above them.">
              {nameTag}
              {cards && card('A', cards.A)}{cards && card('B', cards.B)}
              {boom && <circle class="boom pop" cx={200} cy={392} r={8} />}
              {x && <g><path class="xmark" style={{ opacity: 1 }} d="M266 380l14 14m0-14-14 14" /></g>}
            </Scene>
          </div>
        </div>
      </Guide></div>
      {full && <div id="pl-full">{Eng ? <Eng go={api.current} cfg={cfg} /> : <p class="pl-load">Loading the controls.</p>}</div>}
    </>
  );
}
