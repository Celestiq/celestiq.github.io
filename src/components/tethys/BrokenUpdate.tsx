/** One more thing: a broken update, in four beats. One button. */
import { useRef, useState } from 'preact/hooks';
import Slots, { type SlotView, type Call } from './Slots';

const BEATS = [
  'The board downloads the update next to the old version.',
  'It restarts with the new one.',
  'The new one fails to call home.',
  'The board goes back to the old version by itself.',
];
interface V { beat: number; a: SlotView; b: SlotView; boot: 'A' | 'B'; call: Call; restarting: boolean; running: boolean }
const start = (): V => ({
  beat: 0, a: { state: 'Old version, running', fill: 1, tone: 'run' }, b: { state: 'Empty', fill: 0, tone: 'idle' },
  boot: 'A', call: 'ok', restarting: false, running: false,
});

export default function BrokenUpdate() {
  const [v, setV] = useState<V>(start);
  const cur = useRef(v);
  const set = (p: Partial<V>) => { cur.current = { ...cur.current, ...p }; setV(cur.current); };
  const fast = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, fast() ? Math.min(ms, 250) : ms));

  async function go() {
    cur.current = { ...start(), running: true };
    setV(cur.current);
    set({ beat: 1, b: { state: 'New version, downloading', fill: 0, tone: 'new' } });
    const n = fast() ? 1 : 16;
    for (let i = 1; i <= n; i++) { await wait(85); set({ b: { ...cur.current.b, fill: i / n } }); }
    set({ b: { state: 'New version, ready', fill: 1, tone: 'new' } });
    await wait(900);
    set({ beat: 2, restarting: true, call: 'idle' });
    await wait(700);
    set({ restarting: false, boot: 'B', a: { state: 'Old version, kept', fill: 1, tone: 'kept' }, b: { state: 'New version, running', fill: 1, tone: 'run' } });
    await wait(1100);
    set({ beat: 3, call: 'try' });
    await wait(1800);
    set({ call: 'fail', b: { state: 'New version, no answer', fill: 1, tone: 'run' } });
    await wait(1300);
    set({ beat: 4, restarting: true });
    await wait(700);
    set({ restarting: false, boot: 'A', a: { state: 'Old version, running', fill: 1, tone: 'run' }, b: { state: 'New version, failed', fill: 1, tone: 'bad' } });
    await wait(500);
    set({ call: 'ok', running: false });
  }

  return (
    <div class="bu mat">
      <Slots a={v.a} b={v.b} boot={v.boot} call={v.call} restarting={v.restarting} />
      <div class="bu-bar">
        <p class="bu-say" aria-live="polite">{v.beat ? BEATS[v.beat - 1] : 'Each board has two slots. Slot A runs the program. Slot B is spare.'}</p>
        <ol class="guide-dots bu-dots" aria-label={`Step ${v.beat} of 4`}>{BEATS.map((_, i) => <li class={i + 1 < v.beat ? 'on' : i + 1 === v.beat ? 'now' : ''} />)}</ol>
        <button type="button" class="btn" disabled={v.running} onClick={() => void go()}>{v.beat === 4 && !v.running ? 'Send it again' : 'Send the broken update'}</button>
      </div>
    </div>
  );
}
