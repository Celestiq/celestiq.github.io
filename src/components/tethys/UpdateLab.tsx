/** Six update cases on one board. The steps, their order and what the board reports follow the firmware.
 *  The trial clock runs 10 times faster here. */
import { useEffect, useRef, useState } from 'preact/hooks';
import Slots, { type SlotView, type Call } from './Slots';

type Build = 'good' | 'crash' | 'silent' | 'tampered' | 'older' | 'wrongkey';
type St = 'idle' | 'active' | 'pass' | 'wait' | 'stop' | 'halt' | 'off';
type StageId = 'sign' | 'upload' | 'accept' | 'download' | 'check' | 'safe' | 'restart' | 'trial';

const BUILDS: { id: Build; name: string }[] = [
  { id: 'good', name: 'A good update' },
  { id: 'crash', name: 'One that crashes' },
  { id: 'silent', name: 'One that cannot call home' },
  { id: 'tampered', name: 'A changed file' },
  { id: 'older', name: 'An older version' },
  { id: 'wrongkey', name: 'A stranger’s signature' },
];
const STAGES: { id: StageId; name: string }[] = [
  { id: 'sign', name: 'Signed on my laptop' },
  { id: 'upload', name: 'The server checks it' },
  { id: 'accept', name: 'The board takes it' },
  { id: 'download', name: 'Download to slot B' },
  { id: 'check', name: 'The board checks it' },
  { id: 'safe', name: 'A safe moment' },
  { id: 'restart', name: 'Restart into slot B' },
  { id: 'trial', name: 'Trial, then confirm' },
];

interface View {
  stages: Record<StageId, { s: St; note: string }>;
  a: SlotView; b: SlotView; boot: 'A' | 'B'; call: Call; restarting: boolean;
  reports: { t: number; text: string }[]; trial: number | null; busy: string | null;
  outcome: { kind: 'ok' | 'refused' | 'stopped'; text: string } | null; running: boolean;
}
const fresh = (): View => ({
  stages: Object.fromEntries(STAGES.map((s) => [s.id, { s: 'idle' as St, note: '' }])) as View['stages'],
  a: { state: 'Version 7, running', fill: 1, tone: 'run' }, b: { state: 'Empty', fill: 0, tone: 'idle' },
  boot: 'A', call: 'ok', restarting: false, reports: [], trial: null, busy: null, outcome: null, running: false,
});

export default function UpdateLab() {
  const [build, setBuild] = useState<Build>('crash');
  const [busyFirst, setBusyFirst] = useState(true);
  const [v, setV] = useState<View>(fresh);
  const view = useRef(v), run = useRef(0), root = useRef<HTMLDivElement>(null), visible = useRef(true);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => (visible.current = e.isIntersecting));
    if (root.current) io.observe(root.current);
    return () => { io.disconnect(); run.current++; };
  }, []);
  const set = (f: (x: View) => void) => { const n = structuredClone(view.current); f(n); view.current = n; setV(n); };
  const fast = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  async function start() {
    const id = ++run.current;
    view.current = { ...fresh(), running: true };
    setV(view.current);
    const t0 = performance.now();
    const sleep = async (ms: number) => {
      let left = fast() ? Math.min(ms, 150) : ms;
      while (left > 0) {
        if (run.current !== id) throw new Error('stopped');
        const step = Math.min(50, left);
        await new Promise((r) => setTimeout(r, step));
        if (!document.hidden && visible.current) left -= step;
      }
    };
    const stage = (g: StageId, s: St, note: string) => set((x) => { x.stages[g] = { s, note }; });
    const report = (text: string) => set((x) => { x.reports = [{ t: Math.round((performance.now() - t0) / 100) / 10, text }, ...x.reports]; });
    const offRest = (from: StageId) => set((x) => {
      const i = STAGES.findIndex((s) => s.id === from);
      STAGES.slice(i + 1).forEach((s) => { if (x.stages[s.id].s === 'idle') x.stages[s.id] = { s: 'off', note: '' }; });
    });
    const finish = (o: View['outcome']) => set((x) => { x.outcome = o; x.running = false; x.busy = null; });
    const label = build === 'older' ? 'Version 1' : 'Version 8';
    try {
      const sweepMs = 8000, sweepEnd = performance.now() + sweepMs;
      if (busyFirst) set((x) => { x.busy = 'The arm is moving.'; });

      stage('sign', 'active', ''); await sleep(500);
      stage('sign', 'pass', build === 'wrongkey' ? 'Signed with a key the board does not trust.' : build === 'tampered' ? 'Signed with my key. Then one byte changed.' : 'Signed with my key. The server does not hold it.');

      stage('upload', 'active', ''); await sleep(700);
      if (build === 'tampered' || build === 'wrongkey') {
        stage('upload', 'stop', 'The server refuses it. For the test, it goes into the store anyway, as an attacker could do.');
        await sleep(1200);
      } else stage('upload', 'pass', 'The signature is good and the file is unchanged.');

      stage('accept', 'active', ''); await sleep(600);
      if (build === 'older') {
        stage('accept', 'stop', 'The board runs version 7. Version 1 is older.');
        report('update rejected: not_newer: runs 7, image is 1');
        offRest('accept');
        finish({ kind: 'refused', text: 'Refused before the download. An old version could bring back old bugs.' });
        return;
      }
      stage('accept', 'pass', 'Version 8 is newer than version 7.');
      report('downloading');

      stage('download', 'active', '');
      for (let k = 0; k <= 1.001; k += 0.05) { set((x) => { x.b = { state: `${label}, downloading`, fill: Math.min(1, k), tone: 'new' }; }); await sleep(130); }
      set((x) => { x.b = { state: `${label}, not trusted yet`, fill: 1, tone: 'new' }; });
      stage('download', 'pass', 'Written next to the old version. Slot A keeps running.');

      stage('check', 'active', ''); await sleep(800);
      if (build === 'tampered' || build === 'wrongkey') {
        const why = build === 'tampered' ? 'bad_signature' : 'unknown_key';
        stage('check', 'stop', build === 'tampered' ? 'The file changed after signing.' : 'The key is not on the board’s list.');
        report(`refused: ${why}`);
        set((x) => { x.b = { state: `${label}, refused`, fill: 1, tone: 'bad' }; });
        offRest('check');
        finish({ kind: 'refused', text: 'The board refused it before any restart. It kept running slot A.' });
        return;
      }
      stage('check', 'pass', 'The signature, the key and the version are all good.');
      report('ready');

      stage('safe', 'active', '');
      if (busyFirst && performance.now() < sweepEnd) {
        report('waiting: the device says not now; asking again every 10 s');
        stage('safe', 'wait', 'The arm is moving. The board waits until it stops.');
        while (performance.now() < sweepEnd) await sleep(100);
        await sleep(300);
      }
      set((x) => { x.busy = null; });
      stage('safe', 'pass', 'Nothing is moving. The board and the server both say go.');
      report('installing');

      stage('restart', 'active', '');
      set((x) => { x.restarting = true; x.call = 'idle'; x.boot = 'B'; x.a = { ...x.a, state: 'Version 7, kept' , tone: 'kept' }; x.b = { ...x.b, state: `${label}, starting` }; });
      await sleep(1000);
      set((x) => { x.restarting = false; });
      stage('restart', 'pass', 'The board starts from slot B. Slot A stays as it was.');

      stage('trial', 'wait', 'The new version must call home within 60 seconds.');
      set((x) => { x.b = { ...x.b, state: `${label}, on trial`, tone: 'run' }; x.trial = 60; x.call = 'try'; });
      const countdown = async (until: number) => { for (let s = 60; s > until; s--) { set((x) => { x.trial = s; }); await sleep(100); } set((x) => { x.trial = until; }); };
      if (build === 'good') {
        await countdown(52);
        set((x) => { x.call = 'ok'; }); report('trial'); await sleep(700);
        set((x) => { x.b = { ...x.b, state: `${label}, running` }; x.a = { ...x.a, state: 'Version 7, kept as a spare' }; x.trial = null; });
        stage('trial', 'pass', 'It called home and got its settings back. Confirmed.');
        report('confirmed');
        finish({ kind: 'ok', text: 'Confirmed after it called home. So the next update can reach it too.' });
        return;
      }
      if (build === 'crash') {
        await countdown(49);
        stage('trial', 'halt', 'It crashed during the trial.');
        set((x) => { x.b = { ...x.b, state: `${label}, crashed`, tone: 'bad' }; x.trial = null; x.call = 'fail'; });
      } else {
        await countdown(0);
        stage('trial', 'halt', 'It started, and it did not call home in 60 seconds.');
        set((x) => { x.trial = null; x.call = 'fail'; });
      }
      await sleep(900);
      set((x) => { x.restarting = true; x.boot = 'A'; x.b = { ...x.b, state: `${label}, failed`, tone: 'bad' }; });
      await sleep(700);
      set((x) => { x.restarting = false; x.a = { ...x.a, state: 'Version 7, running', tone: 'run' }; x.call = 'ok'; });
      const why = build === 'crash' ? 'restarted or crashed during the trial; back on the old firmware' : 'not confirmed within 60 s (not back on Tethys); back on the old firmware';
      report(`rolled_back: ${why}`);
      finish({ kind: 'stopped', text: 'The board went back to version 7 by itself. It is online and it reports why.' });
    } catch { /* a newer run took over */ }
  }

  const now = STAGES.map((s) => ({ ...s, ...v.stages[s.id] })).filter((s) => s.s !== 'idle' && s.s !== 'off');
  const last = now[now.length - 1];

  return (
    <div class="ul" ref={root}>
      <fieldset class="ul-pick" disabled={v.running}>
        <legend>Pick an update</legend>
        <div class="ul-builds">
          {BUILDS.map((b) => (
            <label class={build === b.id ? 'on' : ''}><input type="radio" name="build" value={b.id} checked={build === b.id} onChange={() => setBuild(b.id)} /> {b.name}</label>
          ))}
        </div>
        <label class="ul-busy"><input type="checkbox" checked={busyFirst} onChange={(e) => setBusyFirst((e.target as HTMLInputElement).checked)} /> Keep the arm moving when the update arrives</label>
      </fieldset>
      <div class="ul-bench mat">
        <Slots a={v.a} b={v.b} boot={v.boot} call={v.call} restarting={v.restarting} busy={v.busy} />
        <div class="ul-now" aria-live="polite">
          {v.outcome ? <p class={`ul-out k-${v.outcome.kind}`}>{v.outcome.text}</p>
            : last ? <><h3>{last.name}</h3><p>{last.note || '…'}</p></>
            : <p class="ul-idle">Pick an update, then send it.</p>}
          {v.trial !== null && <p class="ul-trial tx-mono">Trial: {v.trial} s left</p>}
        </div>
        <button type="button" class="btn" disabled={v.running} onClick={() => void start()}>Send this update</button>
      </div>
      <div class="ul-log">
        <ol class="ul-steps">
          {now.map((s) => <li class={`s-${s.s}`}><b>{s.name}</b> <span>{s.note}</span></li>)}
        </ol>
        <div>
          <h3>What the board reports</h3>
          <ol class="tx-mono ul-reports">{v.reports.length ? v.reports.map((r) => <li>{r.t.toFixed(1)} s  {r.text}</li>) : <li>Nothing yet.</li>}</ol>
        </div>
      </div>
    </div>
  );
}
