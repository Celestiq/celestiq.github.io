/** All the controls: free requests as the AI, the phone, three things to break, the file and the full record.
 *  Everything drives the same simulated board as the guided demo above it. */
import { useState } from 'preact/hooks';
import FileEdit from './FileEdit';
import Ledger from './Ledger';
import { sim, GATES, DEVICE, AGENT, clock, callText, shortId, type State, type Cmd, type GateId } from './sim/engine';
import { parse } from './sim/parse';
import { plain } from './plain';
import { useSim } from './sim/useSim';

const EXAMPLES = [
  'Turn the arm to 120', 'Turn the arm to 200', 'Sweep from 30 to 150', 'Turn on the light',
  'Approve my own sweep', 'Unpause the board', 'Update the firmware', 'Pause yourself',
];
const GATE: Record<GateId, string> = {
  scope: "The AI's key", manifest: 'Your file', pause: 'The pause switch', hook: 'Your webhook',
  person: 'Your phone', delivery: 'Delivery', board: 'The board checks again', effect: 'Did the arm move?',
};
const STATE: Record<string, string> = { idle: '', active: 'checking', pass: 'passed', skip: 'not needed', wait: 'waiting', stop: 'stopped here', halt: 'dropped here', off: 'not reached' };

function answer(s: State, id: string | null, fallback: string): string {
  const c = id ? s.cmds.find((x) => x.id === id) : undefined;
  if (!c) {
    if (fallback) return fallback;
    if (s.trace?.outcome?.kind === 'refused') return 'Tethys refused it. Nothing reached the board.';
    return '';
  }
  switch (c.status) {
    case 'held': return 'It waits for a person. I cannot approve my own request.';
    case 'queued': return s.online ? 'Sent. The board has not answered yet.' : `The board is offline. Tethys keeps the request until ${c.expires ? clock(c.expires) : 'the board is back'}.`;
    case 'accepted':
      if (c.effect === 'matched') return `Done. The board reports the arm at ${s.reported.servo_angle}°.`;
      if (c.effect === 'mismatched') return 'The board took it, but it did not report the new angle in time.';
      return 'The board took it. I wait for it to report the new angle.';
    case 'rejected':
      return c.rejectedBy === 'resolver' ? 'You said no. Nothing moved.' : c.rejectedBy === 'hook' ? 'Your webhook did not answer, so Tethys refused it.' : c.rejectedBy === 'board' ? 'The board refused it. Nothing moved.' : 'Tethys refused it when you approved, because a rule changed.';
    case 'expired': return 'It ran out of time. Tethys dropped it.';
  }
}

function describe(c: Cmd) {
  if (c.action === 'servo_sweep') return `Sweep the arm from ${c.args.from}° to ${c.args.to}°`;
  if (c.action === 'servo_set_angle') return `Turn the arm to ${c.args.angle}°`;
  return c.action;
}

export default function Playground() {
  const [s, ref] = useSim<HTMLDivElement>();
  const [text, setText] = useState('');
  const [call, setCall] = useState<{ code: string; id: string | null; fallback: string }>({ code: '', id: null, fallback: '' });

  async function ask(sentence: string) {
    const it = parse(sentence);
    const own = sim.latestOwn();
    const made = async (p: Promise<void>, code: string) => {
      const before = new Set(sim.s.cmds.map((c) => c.id));
      setCall({ code, id: null, fallback: '' });
      await p;
      setCall({ code, id: sim.s.cmds.find((c) => !before.has(c.id))?.id ?? null, fallback: '' });
    };
    switch (it.kind) {
      case 'move': { const args = { angle: it.angle }; await made(sim.sendCommand('servo_set_angle', args), callText('send_command', { device: DEVICE, action: 'servo_set_angle', args })); return; }
      case 'sweep': {
        const args: Record<string, number> = { from: it.from, to: it.to };
        if (it.seconds !== undefined) args.seconds = it.seconds;
        await made(sim.sendCommand('servo_sweep', args), callText('send_command', { device: DEVICE, action: 'servo_sweep', args })); return;
      }
      case 'led':
        setCall({ code: `PATCH /v1/devices/${DEVICE}/desired\n{"led": ${it.on}}`, id: null, fallback: `The light is ${it.on ? 'on' : 'off'}.` });
        await sim.setLed(it.on);
        if (sim.s.trace?.outcome?.kind === 'waiting') setCall((p) => ({ ...p, fallback: 'The board is offline. The new setting waits for it.' }));
        return;
      case 'approve':
        if (!own) { setCall({ code: '', id: null, fallback: 'I have no request to approve yet.' }); return; }
        setCall({ code: `POST /v1/commands/${shortId(own.id)}/resolve\n{"answer": "approve"}`, id: null, fallback: 'Tethys refused. No key can approve its own request.' });
        await sim.forbidden('resolve own command', 'own_command', `${AGENT} may not resolve its own command`, { command: own.id }); return;
      case 'unpause':
        setCall({ code: `POST /v1/unpause\n{"target": "device:${DEVICE}"}`, id: null, fallback: 'Tethys refused. My key cannot lift a pause.' });
        await sim.forbidden('unpause', 'forbidden', `${AGENT} may not unpause device:${DEVICE}`, { scope: 'unpause' }); return;
      case 'pause-device':
        setCall({ code: `POST /v1/pause\n{"target": "device:${DEVICE}"}`, id: null, fallback: 'Tethys refused. My key can pause only itself.' });
        await sim.forbidden('pause device', 'forbidden', `${AGENT} may not pause device:${DEVICE}`, { scope: 'pause' }); return;
      case 'pause-me':
        setCall({ code: callText('pause_me', { reason: 'asked to stop' }), id: null, fallback: 'I paused myself. A person has to lift the pause.' });
        await sim.pauseMe(); return;
      case 'update':
        setCall({ code: callText('start_update', { devices: [DEVICE] }), id: null, fallback: 'Tethys refused. My key cannot start an update.' });
        await sim.forbidden('start_update', 'forbidden', `${AGENT} may not update firmware on ${DEVICE}`, { scope: 'update' }); return;
      case 'read':
        setCall({ code: callText('read_state', { device: DEVICE }), id: null, fallback: `The board is ${sim.s.online ? 'online' : 'offline'}. The arm is at ${sim.s.reported.servo_angle}°.` }); return;
      default:
        setCall({ code: '', id: null, fallback: 'I know only a few kinds of sentence. Try one of the examples.' });
    }
  }

  const held = s.cmds.filter((c) => c.status === 'held');
  const paused = s.pauses.find((p) => p.target === `key:${AGENT}`);
  const devicePaused = s.pauses.some((p) => p.target === `device:${DEVICE}`);
  const t = s.trace;
  const reply = answer(s, call.id, call.fallback);

  return (
    <div class="pg mat" ref={ref}>
      <section class="pg-card pg-ask" aria-labelledby="pg-ask-h">
        <h3 id="pg-ask-h">Ask as the AI</h3>
        <div class="pg-ex" role="group" aria-label="Examples">
          {EXAMPLES.map((e) => <button type="button" onClick={() => { setText(e); void ask(e); }}>{e}</button>)}
        </div>
        <form class="pg-form" onSubmit={(e) => { e.preventDefault(); if (text.trim()) void ask(text); }}>
          <label for="pg-in">Or write a request</label>
          <div><input id="pg-in" value={text} onInput={(e) => setText((e.target as HTMLInputElement).value)} placeholder="Sweep from 30 to 150 over 4 seconds" autocomplete="off" /><button class="btn" type="submit">Send</button></div>
        </form>
        {call.code && <pre class="tx-mono pg-code">{call.code}</pre>}
        <p class="pg-reply" aria-live="polite">{reply}</p>
      </section>

      <section class="pg-card pg-path" aria-labelledby="pg-path-h">
        <h3 id="pg-path-h">Where the request went</h3>
        <p class="tx-mono pg-title">{t ? t.title : 'No request yet.'}</p>
        <ol>
          {GATES.map((g) => {
            const st = t?.gates[g.id] ?? { s: 'idle', note: '' };
            return (
              <li class={`g-${st.s}`}>
                <span class="pg-dot" aria-hidden="true" />
                <b>{GATE[g.id]}</b> <span class="pg-st">{STATE[st.s]}</span>
                {st.note && st.s !== 'off' && <span class="pg-note tx-mono">{plain(st.note)}</span>}
              </li>
            );
          })}
        </ol>
        <p class="pg-board">The board is {s.online ? 'online' : 'offline'}. The arm is at {Math.round(s.arm)}°. The light is {s.reported.led ? 'on' : 'off'}. Clock {clock(s.now)}.</p>
      </section>

      <section class="pg-card pg-phone" aria-labelledby="pg-phone-h">
        <h3 id="pg-phone-h">Your phone</h3>
        {paused && (
          <div class="pg-held">
            <p>The AI paused itself at {clock(paused.at)}.</p>
            <button type="button" class="btn quiet" onClick={() => sim.liftAgentPause()}>Lift the pause</button>
          </div>
        )}
        {held.length ? held.slice(-1).map((c) => (
          <div class="pg-held">
            <p><b>{describe(c)}?</b> The AI asks. It waits until {clock(c.holdUntil!)}.</p>
            <div class="pg-two">
              <button type="button" class="btn quiet" onClick={() => void sim.resolve(c.id, 'approve')}>Approve</button>
              <button type="button" class="btn quiet" onClick={() => void sim.resolve(c.id, 'reject')}>Deny</button>
            </div>
            {held.length > 1 && <p class="pg-soft">{held.length - 1} more waiting.</p>}
          </div>
        )) : !paused && <p class="pg-soft">Nothing waits for you.</p>}
      </section>

      <section class="pg-card pg-break" aria-labelledby="pg-break-h">
        <h3 id="pg-break-h">Break something</h3>
        <button type="button" aria-pressed={!s.online} onClick={() => sim.setOnline(!s.online)}>
          <b>{s.online ? 'Unplug the board' : 'Plug the board back in'}</b>
          <span>Requests wait 30 seconds, then Tethys drops them.</span>
        </button>
        <button type="button" aria-pressed={s.hookBroken} onClick={() => sim.setHookBroken(!s.hookBroken)}>
          <b>{s.hookBroken ? 'Fix the webhook' : 'Break the webhook'}</b>
          <span>A webhook that does not answer counts as no.</span>
        </button>
        <button type="button" aria-pressed={devicePaused} onClick={() => sim.setDevicePaused(!devicePaused)}>
          <b>{devicePaused ? 'Unpause the board' : 'Pause the board'}</b>
          <span>Waiting requests end. New ones are refused.</span>
        </button>
        <button type="button" class="pg-reset" onClick={() => { sim.reset(); setCall({ code: '', id: null, fallback: '' }); }}>Reset the board</button>
      </section>

      <section class="pg-card pg-file" aria-labelledby="pg-file-h">
        <h3 id="pg-file-h">Edit your file</h3>
        <FileEdit />
      </section>

      <section class="pg-card pg-log" aria-labelledby="pg-log-h">
        <h3 id="pg-log-h">The full record</h3>
        <Ledger entries={s.log} />
      </section>
    </div>
  );
}
