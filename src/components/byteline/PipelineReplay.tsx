import { useEffect, useRef, useState } from 'preact/hooks';
import { STEPS, type Step } from './replay';

type State = 'pending' | 'running' | 'waiting' | 'recording' | 'done' | 'pass' | 'reject' | 'repair' | 'dropped' | 'unknown';
interface Cell { state: State; label: string; }
type Board = Record<string, Cell>;

const FINAL: Board = Object.fromEntries(STEPS.map((s) => [s.id, {
  state: s.outcome === 'human' ? 'done' : s.outcome === 'reject' ? 'done' : (s.outcome as State),
  label: { done: 'done', human: 'recording received', pass: 'check passed', reject: '', dropped: 'dropped after 3 checks', unknown: 'not in the traces' }[s.outcome],
}]));
const EMPTY: Board = Object.fromEntries(STEPS.map((s) => [s.id, { state: 'pending' as State, label: '' }]));

interface Ev { at: number; id: string; state: State; label: string; }
const ev = (at: number, id: string, state: State, label = ''): Ev => ({ at, id, state, label });

// Before the human checkpoint.
const PART1: Ev[] = [
  ev(0, 'preprocess', 'running', 'cutting into blocks'), ev(700, 'preprocess', 'done', 'done'),
  ev(900, 'vizdir', 'running', 'planning charts'), ev(900, 'script', 'running', 'writing'),
  ev(2100, 'script', 'done', 'done'), ev(2600, 'vizdir', 'done', '9 proposed, 8 kept'),
  ev(2900, 'await', 'waiting', 'waiting for the recording'),
];
// After it. Times restart at the moment the visitor presses record.
const PART2: Ev[] = [
  ev(0, 'await', 'recording', 'recording'), ev(1700, 'await', 'done', 'recording received'),
  ev(1800, 'audio', 'running', 'extracting'), ev(2300, 'audio', 'done', 'done'),
  ev(2400, 'transcribe', 'running', 'whisper-1'), ev(3100, 'transcribe', 'done', 'done'),
  ev(3300, 'maindir', 'running', 'planning cues'), ev(3300, 'music', 'running', 'writing a music prompt'),
  ev(4600, 'music', 'done', 'music ready'), ev(5200, 'maindir', 'done', '6 cues'),
  ev(5400, 'lookup', 'running', ''), ev(5800, 'lookup', 'done', '5 builds'),
  ...['b-emissions', 'b-renew', 'b-coal', 'b-storage', 'b-invest'].map((id) => ev(6000, id, 'running', 'building')),
  ev(7000, 'b-coal', 'reject', 'check 1 failed'), ev(7500, 'b-coal', 'repair', 'fixing'),
  ev(7300, 'b-emissions', 'pass', 'check passed'),
  ev(7600, 'b-renew', 'unknown', 'not in the traces'),
  ev(8000, 'b-storage', 'unknown', 'not in the traces'),
  ev(8300, 'b-coal', 'reject', 'check 2 failed'), ev(8800, 'b-coal', 'repair', 'fixing'),
  ev(8400, 'b-invest', 'unknown', 'not in the traces'),
  ev(9700, 'b-coal', 'reject', 'check 3 failed'), ev(10300, 'b-coal', 'dropped', 'dropped after 3 checks'),
  ev(10500, 'render', 'running', 'waiting for both sides'), ev(11900, 'render', 'done', 'final.mp4'),
  ev(12100, 'validate', 'running', ''), ev(12700, 'validate', 'done', 'done'),
].sort((a, b) => a.at - b.at);

// Where each step sits on the board: rows are supersteps, columns are parallel lanes.
const POS: Record<string, [number, number]> = {
  preprocess: [0, 2], vizdir: [1, 1], script: [1, 3], await: [2, 2], audio: [3, 2], transcribe: [4, 2],
  maindir: [5, 1], music: [5, 4], lookup: [6, 1],
  'b-emissions': [7, 0], 'b-renew': [7, 1], 'b-coal': [7, 2], 'b-storage': [7, 3], 'b-invest': [7, 4],
  render: [8, 2], validate: [9, 2],
};
const ROWS = Array.from({ length: 10 }, (_, r) => STEPS.filter((s) => POS[s.id][0] === r).sort((x, y) => POS[x.id][1] - POS[y.id][1]));

/** Let long snake_case and kebab-case names wrap at their separators. */
const breakable = (name: string) => name.split(/(?<=[_-])/).flatMap((part, i) => (i ? [<wbr />, part] : [part]));

function Detail({ step }: { step: Step }) {
  return (
    <div class="blr-detail">
      <h4>{step.name}</h4>
      <p class="blr-src">From <code>{step.source}</code></p>
      {step.input && (<><p class="blr-xt">{step.input.title}</p>{step.input.mono ? <pre>{step.input.body}</pre> : <p>{step.input.body}</p>}</>)}
      {step.output && (<><p class="blr-xt">{step.output.title}</p>{step.output.mono ? <pre>{step.output.body}</pre> : <p>{step.output.body}</p>}</>)}
      {step.note && <p class="blr-note">{step.note}</p>}
    </div>
  );
}

export default function PipelineReplay() {
  const [board, setBoard] = useState<Board>(FINAL);
  const [phase, setPhase] = useState<'idle' | 'part1' | 'waiting' | 'part2' | 'done'>('idle');
  const [selected, setSelected] = useState('b-coal');
  const pinned = useRef(false);
  const [announce, setAnnounce] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const clock = useRef({ t: 0, i: 0, visible: true });

  useEffect(() => {
    if (phase !== 'part1' && phase !== 'part2') return;
    const events = phase === 'part1' ? PART1 : PART2;
    const fast = matchMedia('(prefers-reduced-motion: reduce)').matches;
    clock.current.t = fast ? 1e9 : 0; clock.current.i = 0;
    let raf = 0, last = performance.now();
    const io = new IntersectionObserver(([e]) => { clock.current.visible = e.isIntersecting; });
    if (root.current) io.observe(root.current);
    const frame = (now: number) => {
      const dt = Math.min(100, now - last); last = now;
      if (clock.current.visible && !document.hidden) clock.current.t += dt;
      const c = clock.current;
      const due: Ev[] = [];
      while (c.i < events.length && events[c.i].at <= c.t) {
        const e = events[c.i++]; due.push(e);
        if (e.state === 'waiting') break;
      }
      if (due.length) {
        setBoard((b) => { const n = { ...b }; for (const e of due) n[e.id] = { state: e.state, label: e.label }; return n; });
        const lastEv = due[due.length - 1];
        if (!pinned.current) setSelected(lastEv.id);
        const s = STEPS.find((x) => x.id === lastEv.id)!;
        setAnnounce(`${s.name}: ${lastEv.label || lastEv.state}`);
        if (due.some((e) => e.state === 'waiting')) { setPhase('waiting'); return; }
      }
      if (c.i >= events.length) { setPhase(phase === 'part2' ? 'done' : 'waiting'); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); io.disconnect(); };
  }, [phase]);

  const play = () => { setBoard(EMPTY); pinned.current = false; setPhase('part1'); };
  const record = () => setPhase('part2');
  const pick = (id: string) => { setSelected(id); pinned.current = true; };
  const step = STEPS.find((s) => s.id === selected)!;
  const busy = phase === 'part1' || phase === 'part2';

  return (
    <div class="blr mat" ref={root}>
      <div class="blr-bar">
        {phase === 'waiting' ? (
          <button type="button" class="btn" onClick={record}>Record my one minute</button>
        ) : (
          <button type="button" class="btn" onClick={play} disabled={busy}>
            {phase === 'idle' ? 'Play the replay' : phase === 'done' ? 'Play it again' : 'Playing'}
          </button>
        )}
        <p>
          {phase === 'waiting'
            ? 'The program stops here and waits for a person. This button stands in for the upload. No camera is used.'
            : 'One test run from the traces in the repo. The order of the steps is true. The speed is made up.'}
        </p>
      </div>
      <div class="blr-grid">
        <ol class="blr-graph" aria-label="The steps, in the order the program runs them. Steps on one line run at the same time.">
          {ROWS.map((row) => (
            <li class="blr-row">
              {row.map((s) => {
                const cell = board[s.id];
                return (
                  <button type="button" class={`blr-node ${cell.state}${selected === s.id ? ' sel' : ''}`}
                    aria-pressed={selected === s.id} onClick={() => pick(s.id)}
                    aria-label={`${s.name}, ${cell.label || cell.state}. Show what the trace says.`}>
                    <span class="nm">{breakable(s.name.replace('build: ', ''))}</span>
                    <span class="st">{cell.state === 'pending' ? '' : cell.label}</span>
                  </button>
                );
              })}
            </li>
          ))}
        </ol>
        <Detail step={step} />
      </div>
      <p class="blr-say" aria-live="polite">{announce || 'This shows the finished run. Press play to watch it in order. Tap a step to read its trace.'}</p>
    </div>
  );
}
