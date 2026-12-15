/**
 * All the controls: pick both networks, step through every packet, read its bytes, rename device B,
 * watch the router tables fill, and run any of the 16 network pairs. Loaded only on request.
 */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import Scene from './Scene';
import Inspector from './Inspector';
import type { GoApi } from './go';
import { build, message, outcomeOf, type Dev, type Packet, type Snapshot, type Trace } from './scenario';
import { NETS, NET_ORDER, type NetKind } from './nat';
import { ROUTES, RELAY_AB, rev, wait, type Pt } from './geo';
import { fly, fadeTrail, lenOf } from './fly';
import type { Cfg } from './cfg';

const NAME_A = 'device-a';
const SERVERS = '192.0.2.';
const upLen = lenOf(ROUTES.upA), relUp = lenOf(ROUTES.relA), relIn = lenOf(ROUTES.inRelay);

/** Where a packet goes on the drawing, and where it stops if a router drops it. */
function routeOf(p: Packet): { pts: Pt[]; hide?: [number, number]; x?: Pt } {
  const dev = (p.from === 'A' || p.from === 'B' ? p.from : p.to) as Dev;
  if (p.lane === 'rs' || p.lane === 'turn') {
    const up = p.lane === 'rs' ? (dev === 'A' ? ROUTES.upA : ROUTES.upB) : (dev === 'A' ? ROUTES.relA : ROUTES.relB);
    const end = p.lane === 'rs' ? upLen : relUp;
    return p.from === dev ? { pts: up, hide: [end - 4, 1e9] } : { pts: rev(up) };
  }
  if (p.lane === 'relay') {
    const pts = p.from === 'A' ? RELAY_AB : rev(RELAY_AB);
    return { pts, hide: [relUp, relUp + relIn] };
  }
  const fromA = p.from === 'A';
  const pts = fromA ? ROUTES.direct : rev(ROUTES.direct);
  if (!p.drop) return { pts };
  const atTarget = p.drop.at === (fromA ? 'natB' : 'natA');
  const stop: Pt = atTarget ? [fromA ? 262 : 138, 392] : [200, 392];
  return { pts: [pts[0], pts[1], stop], x: stop };
}

export default function Engineer({ go, cfg }: { go: GoApi | null; cfg: Cfg }) {
  const [nets, setNets] = useState<Record<Dev, NetKind>>({ A: 'home', B: 'home' });
  const [nameB, setNameB] = useState('device-b');
  const [usedB, setUsedB] = useState('device-b');
  const [nameErr, setNameErr] = useState('');
  const [trace, setTrace] = useState<Trace | null>(null);
  const [step, setStep] = useState(0);
  const [sel, setSel] = useState<number | null>(null);
  const [msgs, setMsgs] = useState<Packet[]>([]);
  const [msgSnap, setMsgSnap] = useState<Snapshot | null>(null);
  const [err, setErr] = useState('');
  const [xAt, setXAt] = useState<Pt | null>(null);
  const [said, setSaid] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const play = useRef(0);
  const gen = useRef(0);
  const matrix = useMemo(() => NET_ORDER.map((a) => NET_ORDER.map((b) => outcomeOf(a, b))), []);
  const relays = matrix.flat().filter((o) => o === 'relay').length;
  const names: Record<string, string> = { A: NAME_A, B: usedB, rs: 'the PeerLink server', turn: 'coturn' };

  const rebuild = async (n: Record<Dev, NetKind>, name: string, at: 'keep' | 'start' | 'end') => {
    if (!go) return;
    const my = ++gen.current;
    try {
      const t = await build(go, { netA: n.A, netB: n.B, nameA: NAME_A, nameB: name, ...cfg });
      if (my !== gen.current) return;
      setTrace(t); setUsedB(name); setMsgs([]); setMsgSnap(null); setErr('');
      const s = at === 'end' ? t.steps.length - 1 : at === 'start' ? 0 : Math.min(step, t.steps.length - 1);
      setStep(s); setSel(t.steps[s].packets[0]?.id ?? null);
    } catch (e) { if (my === gen.current) setErr((e as Error).message); }
  };
  useEffect(() => { rebuild(nets, nameB, 'end'); }, []);

  const steps = trace?.steps ?? [];
  const cur = steps[step];
  const last = steps.length - 1;
  const snap = msgSnap ?? cur?.snap ?? null;
  const connected = step === last && cur?.snap.state.A === 'CONNECTED';

  /** Play a list of packets one after another on the scene. */
  const animate = async (ps: Packet[]) => {
    const my = ++play.current;
    const svg = box.current?.querySelector('svg');
    if (!svg) return;
    const e1 = svg.querySelector<SVGGElement>('[data-env]')!, t1 = svg.querySelector<SVGPathElement>('[data-trail]');
    setXAt(null);
    for (const p of ps) {
      if (my !== play.current) return;
      const r = routeOf(p);
      await fly(svg, e1, t1, r.pts, { hide: r.hide, pause: 200, speed: 520, flight: { get cancelled() { return my !== play.current; } } });
      if (my !== play.current) return;
      if (r.x) setXAt(r.x);
      await wait(r.x ? 650 : 250);
      fadeTrail(t1, 200); e1.style.opacity = '0';
      if (my === play.current) setXAt(null);
    }
  };
  useEffect(() => { if (cur) { animate(cur.packets); setSaid(`Step ${step} of ${last}. ${cur.title}. ${cur.text}`); } }, [trace, step]);

  const goStep = (s: number) => { if (!trace) return; const n = Math.max(0, Math.min(last, s)); setMsgSnap(null); setStep(n); setSel(steps[n].packets[0]?.id ?? null); };
  const pickNet = (d: Dev, k: NetKind) => { const n = { ...nets, [d]: k }; setNets(n); rebuild(n, usedB, 'end'); };
  const pickPair = (a: NetKind, b: NetKind) => { const n = { A: a, B: b }; setNets(n); rebuild(n, usedB, 'end'); };

  const nameTimer = useRef(0);
  const onName = (v: string) => {
    setNameB(v);
    clearTimeout(nameTimer.current);
    nameTimer.current = window.setTimeout(async () => {
      if (!go || !trace) return;
      if (v === NAME_A) { setNameErr(`The server keeps one device for each name, and "${NAME_A}" is taken.`); return; }
      try {
        await go.call('encode', { type: 'REGISTER', device_id: trace.ids.B, name: v });
        setNameErr('');
        rebuild(nets, v, 'keep');
      } catch (e) { setNameErr(`My Go codec refuses it: ${(e as Error).message}`); }
    }, 250);
  };

  const send = () => {
    if (!trace || !connected) return;
    const id = 10_000 + msgs.length;
    const { packet, snap: s } = message(trace, msgSnap ?? cur!.snap, 'A', `hello from ${NAME_A}`, id, { A: NAME_A, B: usedB });
    setMsgs((m) => [...m, packet]); setMsgSnap(s); setSel(id);
    animate([packet]);
  };

  const all = [...steps.slice(0, step + 1).flatMap((s) => s.packets), ...msgs];
  const selected = all.find((p) => p.id === sel) ?? all[all.length - 1] ?? null;
  const doorOpen = (d: Dev) => nets[d] !== 'open' && !!snap && (d === 'A' ? snap.natA : snap.natB).allow.some((a) => !a.from.startsWith(SERVERS));
  const cls = ['relay-on',
    nets.A === 'open' ? 'a-none' : doorOpen('A') ? 'a-open' : '', nets.B === 'open' ? 'b-none' : doorOpen('B') ? 'b-open' : '',
    nets.A === 'strict' ? 'a-strict' : '', nets.B === 'strict' ? 'b-strict' : '',
    connected && trace?.outcome === 'direct' ? 'link-on cloud-dim' : connected ? 'cloud-dim' : ''].join(' ');
  const short = (s: string) => (s.length > 14 ? `${s.slice(0, 13)}…` : s);
  const who = (e: string) => (e === 'rs' ? 'server' : e === 'turn' ? 'coturn' : e === 'A' ? NAME_A : usedB);

  if (!go) return <div class="pl-full mat"><p class="pl-paper">The full controls need my Go code, and it did not load. Reload the page to try again.</p></div>;

  return (
    <div class="pl-full mat">
      <div class="pl-nets pl-paper">
        {(['A', 'B'] as Dev[]).map((d) => (
          <fieldset key={d}>
            <legend>{d === 'A' ? NAME_A : short(usedB)} sits behind</legend>
            <div class="pl-seg">
              {NET_ORDER.map((k) => (
                <label key={k} class={nets[d] === k ? 'on' : ''}>
                  <input type="radio" name={`pl-net-${d}`} checked={nets[d] === k} onChange={() => pickNet(d, k)} />{NETS[k].label}
                </label>
              ))}
            </div>
            <p class="pl-says">{NETS[nets[d]].says}</p>
          </fieldset>
        ))}
      </div>

      <div class="pl-stage">
        <div ref={box}>
          <Scene cls={cls} label={`${NAME_A} behind ${NETS[nets.A].label.toLowerCase()}, ${usedB} behind ${NETS[nets.B].label.toLowerCase()}. The PeerLink server is above them, and coturn sits between them.`}>
            <text class="tag" x={164} y={52} text-anchor="end">server</text>
            <text class="tag" x={230} y={262}>coturn</text>
            <text class="tag" x={82} y={450} text-anchor="middle">{NAME_A}</text>
            <text class="tag" x={318} y={450} text-anchor="middle">{short(usedB)}</text>
            {xAt && <path class="xmark" style={{ opacity: 1 }} d={`M${xAt[0] - 7} ${xAt[1] - 7}l14 14m0-14-14 14`} />}
          </Scene>
        </div>
        <div class="pl-paper">
          <div class="pl-stepbar">
            <button type="button" class="btn quiet" onClick={() => goStep(step - 1)} disabled={!trace || step === 0}>Back</button>
            <p>{trace ? `Step ${step} of ${last}` : 'Running my Go code'}</p>
            <button type="button" class="btn" onClick={() => goStep(step + 1)} disabled={!trace || step === last}>Next</button>
          </div>
          <div class="pl-now">
            {cur && <><h4>{cur.title}</h4><p>{cur.text}</p></>}
            {err && <p class="pl-err">My Go server stopped the run: {err}</p>}
          </div>
          <button type="button" class="btn quiet" onClick={send} disabled={!connected}>{connected ? `Send a message from ${NAME_A}` : 'Send a message (at the last step)'}</button>
          <p class="sr-only" aria-live="polite">{said}</p>
        </div>
      </div>

      <div class="pl-side2">
        <div class="pl-paper pl-plist">
          <h4>Packets so far</h4>
          <ol>{all.map((p) => (
            <li key={p.id}><button type="button" class={p === selected ? 'on' : ''} aria-pressed={p === selected} onClick={() => { setSel(p.id); animate([p]); }}>
              <span class="lab">{p.label}</span>
              <span>{who(p.from)} to {who(p.to)}{p.drop && <span class="drop">, dropped</span>}</span>
              <span class="n">{(p.frame || p.payload) ? `${(p.frame?.hex ?? p.payload!).length / 2} B` : ''}</span>
            </button></li>
          ))}</ol>
        </div>
        <div class="pl-paper"><Inspector packet={selected} names={names} /></div>
        <div class="pl-paper pl-rename">
          <label for="pl-name-b"><h4>Rename device B</h4></label>
          <input id="pl-name-b" type="text" value={nameB} spellcheck={false} autocomplete="off" maxLength={40} onInput={(e) => onName((e.target as HTMLInputElement).value)} aria-describedby="pl-name-help" />
          <p id="pl-name-help" class={nameErr ? 'err' : ''} aria-live="polite">{nameErr || 'The name goes into REGISTER and CONNECT_REQUEST. Change it, and the bytes change.'}</p>
        </div>
      </div>

      <div class="pl-tables">
        {(['A', 'B'] as Dev[]).map((d) => {
          const r = d === 'A' ? snap?.natA : snap?.natB;
          return (
            <div class="pl-paper" key={d}>
              <h4>Router {d}: {NETS[nets[d]].label.toLowerCase()}</h4>
              {nets[d] === 'open' ? <p>No router. Any packet reaches the device.</p> : <>
                <p class="pl-says">Each packet that goes out writes a row here.</p>
                <div class="pl-t-wrap"><table class="pl-t">
                  <thead><tr><th>Inside</th><th>Outside</th><th>Towards</th></tr></thead>
                  <tbody>{r?.maps.length ? r.maps.map((m, i) => <tr key={i} class={m.step === step && !msgSnap ? 'new' : ''}><td>{m.inside}</td><td>{m.outside}</td><td>{m.towards === 'anyone' ? 'any address' : m.towards}</td></tr>)
                    : <tr><td class="word" colSpan={3}>Empty. No packet has gone out.</td></tr>}</tbody>
                </table></div>
                <p class="pl-says">A packet gets in only from an address on this list.</p>
                <div class="pl-t-wrap"><table class="pl-t">
                  <thead><tr><th>Outside port</th><th>From</th></tr></thead>
                  <tbody>{r?.allow.length ? r.allow.map((a, i) => <tr key={i} class={a.step === step && !msgSnap ? 'new' : ''}><td>{a.outside}</td><td>{a.from}</td></tr>)
                    : <tr><td class="word" colSpan={2}>Empty. The router drops every packet from outside.</td></tr>}</tbody>
                </table></div>
              </>}
            </div>
          );
        })}
      </div>

      <div class="pl-grid pl-paper">
        <h4>All 16 pairs of networks</h4>
        <p>Rows are {NAME_A}, columns are device B. Choose a pair to run it. In this model, {relays} of the 16 pairs need the relay.</p>
        <div class="pl-t-wrap">
          <table>
            <thead><tr><th scope="col"><span class="sr-only">{NAME_A} behind, device B behind</span></th>{NET_ORDER.map((b) => <th key={b} scope="col">{NETS[b].short}</th>)}</tr></thead>
            <tbody>{NET_ORDER.map((a, i) => (
              <tr key={a}><th scope="row">{NETS[a].short}</th>{NET_ORDER.map((b, j) => {
                const on = nets.A === a && nets.B === b;
                return <td key={b}><button type="button" class={`${matrix[i][j]}${on ? ' on' : ''}`} aria-pressed={on} aria-label={`${NETS[a].label} and ${NETS[b].label}: ${matrix[i][j]}`} onClick={() => pickPair(a, b)}>{matrix[i][j] === 'direct' ? 'Direct' : 'Relay'}</button></td>;
              })}</tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
