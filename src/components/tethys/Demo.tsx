/** "Be the AI": five guided requests through the shared simulation, then the full controls on request. */
import { useRef, useState } from 'preact/hooks';
import Guide, { type Step } from '../bench/Guide';
import Stations, { type FileMark, type Slip, type StationId } from './Stations';
import Strip, { type StripState } from './Strip';
import Playground from './Playground';
import { sim, GATES, type GateId, type Trace } from './sim/engine';
import { verify } from './sim/chain';
import { STORY, forge, say } from './record';
import { useSim } from './sim/useSim';

const AT: Record<GateId, StationId> = { scope: 'ai', manifest: 'file', pause: 'file', hook: 'phone', person: 'phone', delivery: 'board', board: 'board', effect: 'board' };

function slipOf(t: Trace, text: string): Slip {
  let at: StationId = 'ai', mark: Slip['mark'] = 'go';
  for (const g of GATES) {
    const x = t.gates[g.id].s;
    if (x === 'idle' || x === 'off' || x === 'skip') continue;
    at = AT[g.id];
    mark = x === 'stop' ? 'stop' : x === 'halt' ? 'drop' : x === 'wait' && g.id !== 'effect' ? 'wait' : 'go';
  }
  if (t.gates.effect.s === 'pass') mark = 'ok';
  return { text, at, mark };
}

/** Resolves when test() is true, checked on every change of the simulation. */
function until(test: () => boolean, ms = 15000) {
  return new Promise<void>((done) => {
    if (test()) { done(); return; }
    const off = sim.subscribe(() => { if (test()) { off(); clearTimeout(t); done(); } });
    const t = setTimeout(() => { off(); done(); }, ms);
  });
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? Math.min(ms, 120) : ms));
const settled = (t: Trace) => ['pass', 'stop', 'halt'].includes(t.gates.effect.s) || t.outcome?.kind === 'refused' || t.outcome?.kind === 'stopped';

interface View { ask: string; slipText: string; trace: Trace | null; line: 0 | 1 | 2; held: string | null; waitFor: string | null; strip: StripState | null }
const blank: View = { ask: '', slipText: '', trace: null, line: 0, held: null, waitFor: null, strip: null };

function Choice({ id, done }: { id: string; done: (r?: string) => void }) {
  const [busy, setBusy] = useState(false);
  const pick = async (answer: 'approve' | 'reject') => {
    setBusy(true);
    await sim.resolve(id, answer);
    if (answer === 'approve') {
      await until(() => !!sim.s.trace && settled(sim.s.trace));
      done('You approved. The arm swept from side to side.');
    } else done('You denied it. The arm stayed still.');
  };
  return (
    <>
      <button type="button" class="btn" disabled={busy} onClick={() => void pick('approve')}>Approve</button>
      <button type="button" class="btn quiet" disabled={busy} onClick={() => void pick('reject')}>Deny</button>
    </>
  );
}

export default function Demo() {
  const [s, ref] = useSim<HTMLDivElement>();
  const [v, setV] = useState<View>(blank);
  const [full, setFull] = useState(false);
  const view = useRef(v);
  const set = (p: Partial<View>) => { view.current = { ...view.current, ...p }; setV(view.current); };
  const picked = useRef<((seq: number) => void) | null>(null);
  const pg = useRef<HTMLDivElement>(null);

  async function send(ask: string, slipText: string, line: 0 | 1 | 2, action: string, args: Record<string, number>) {
    set({ ask, slipText, line, trace: null, held: null, waitFor: null, strip: null });
    await pause(150);
    const p = sim.sendCommand(action, args);
    set({ trace: sim.s.trace });
    await p;
    return sim.s.trace;
  }

  const steps: Step[] = [
    {
      press: 'Turn the arm to 90°', result: 'Allowed. Your file says the AI may turn the arm.', doing: 'Tethys checks the request against your file.',
      run: async () => { const t = await send('Turn the arm to 90°.', '90°', 0, 'servo_set_angle', { angle: 90 }); if (t) await until(() => settled(t)); await pause(300); },
    },
    {
      press: 'Turn the arm to 270°', result: 'Refused. Your file sets the limit at 180°.', doing: 'Tethys checks the request against your file.',
      run: async () => { await send('Turn the arm to 270°.', '270°', 0, 'servo_set_angle', { angle: 270 }); await pause(400); },
    },
    {
      press: 'Sweep the arm from side to side', result: 'On hold. Your file marks this move as risky, so your phone asks you.', doing: 'Tethys checks the request against your file.',
      run: async () => { const t = await send('Sweep the arm from side to side.', 'sweep', 1, 'servo_sweep', { from: 0, to: 180 }); set({ held: t?.cmd ?? null }); },
      ask: (done) => <Choice id={view.current.held ?? ''} done={done} />,
    },
    {
      press: 'Pull the plug, then ask again', result: 'The board is offline. Tethys keeps the request for 30 seconds, then drops it.', doing: 'The board is unplugged. The AI asks again.',
      run: async () => {
        set({ ask: '', trace: null, held: null, strip: null });
        sim.setOnline(false);
        const step = sim.step;
        sim.step = 150;   // the checks run faster here, so the wait is the thing you see
        await pause(350);
        const t = await send('Turn the arm to 90°.', '90°', 2, 'servo_set_angle', { angle: 90 });
        set({ waitFor: t?.cmd ?? null });
        // The board's clock already runs 6 times faster while it waits. Add 4 more, so 30 seconds pass in 3.
        const extra = setInterval(() => { if (sim.s.cmds.some((c) => c.status === 'queued')) sim.s.now += 200; }, 50);
        if (t) await until(() => settled(t), 12000);
        clearInterval(extra);
        sim.step = step;
        await pause(600);
      },
    },
    {
      press: 'Change the record', result: 'Tethys found the change. Each line carries a fingerprint of the line before it.', doing: 'Tap a line to change it.',
      run: async () => {
        sim.setOnline(true);
        set({ ask: '', trace: null, waitFor: null });
        await until(() => sim.s.log.every((e) => e.hash));
        const seqs = sim.s.log.filter((e) => STORY.includes(e.kind)).slice(-5).map((e) => e.seq);
        set({ strip: { seqs, picked: null, before: null, checked: 0, broken: null, recomputed: null } });
        requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.rs button:not([disabled])')?.focus({ preventScroll: true }));
        const seq = await new Promise<number>((r) => { picked.current = r; });
        const e = sim.s.log.find((x) => x.seq === seq)!;
        const before = say(e);
        sim.tamper(seq, forge(e));
        set({ strip: { ...view.current.strip!, picked: seq, before } });
        await pause(700);
        const r = await verify(sim.s.log, async (n) => {
          if (view.current.strip!.seqs.includes(n)) { set({ strip: { ...view.current.strip!, checked: n - 1 } }); await pause(260); }
        });
        if (!r.ok) set({ strip: { ...view.current.strip!, checked: r.broken - 1, broken: r.broken, recomputed: r.recomputed ?? null } });
        await pause(500);
      },
    },
  ];

  const reset = () => { picked.current = null; sim.reset(); set(blank); };
  const open = () => { setFull(true); requestAnimationFrame(() => pg.current?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' })); };

  const t = v.trace;
  const slip = t ? slipOf(t, v.slipText) : null;
  let file: FileMark | null = null;
  if (t && t.gates.manifest.s === 'stop') file = { line: v.line, how: 'stop' };
  else if (t && t.gates.manifest.s === 'pass') file = { line: v.line, how: v.line === 0 ? 'ok' : 'mark' };
  const held = v.held ? s.cmds.find((c) => c.id === v.held) : undefined;
  const phone = !held ? 'idle' : held.status === 'held' ? 'ask' : held.rejectedBy === 'resolver' ? 'no' : 'yes';
  const waiting = v.waitFor ? s.cmds.find((c) => c.id === v.waitFor) : undefined;
  const clock = waiting && waiting.status === 'queued' && waiting.expires !== null ? (waiting.expires - s.now) / 1000 : null;

  return (
    <div class="tx-demo" ref={ref}>
      <Guide steps={steps} start="Send a request. See what Tethys does with it." onReset={reset} full={{ label: 'Open all the controls', open }}>
        <Stations ask={v.ask} slip={slip} file={file} phone={phone} arm={s.arm} online={s.online} clock={clock}>
          {v.strip && <Strip log={s.log} st={v.strip} onPick={(n) => picked.current?.(n)} />}
        </Stations>
      </Guide>
      {full && <div ref={pg} class="pg-wrap"><Playground /></div>}
    </div>
  );
}
