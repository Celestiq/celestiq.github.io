/** The 23 failure tests. Pick one; its exchange between the board, the test runner and the server plays one line at a time. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { TESTS, GROUPS, SEVERITY, MEASURED_GAPS, PLANTED_GAPS, gradeBackoff, type Lane } from './testsData';

const COL: Record<Lane, number> = { B: 1, R: 2, S: 3 };

function Backoff() {
  const [which, setWhich] = useState<'measured' | 'planted'>('measured');
  const gaps = which === 'measured' ? MEASURED_GAPS : PLANTED_GAPS;
  const times = gaps.reduce<number[]>((acc, g) => [...acc, acc[acc.length - 1] + g], [0]);
  const x = (s: number) => 12 + (s / 50) * 576;
  const [verdict, why] = gradeBackoff(gaps);
  return (
    <div class="tl-bo">
      <h4>Try the retry check</h4>
      <div class="tl-two" role="group" aria-label="Which retry pattern">
        <button type="button" class="btn quiet" aria-pressed={which === 'measured'} onClick={() => setWhich('measured')}>Measured on a board</button>
        <button type="button" class="btn quiet" aria-pressed={which === 'planted'} onClick={() => setWhich('planted')}>A planted bug</button>
      </div>
      <svg viewBox="0 0 600 70" role="img" aria-label={`Connection tries at ${times.map((t) => t.toFixed(1)).join(', ')} seconds`}>
        <path d="M12 46 H 588" class="tl-axis" />
        {[0, 10, 20, 30, 40, 50].map((s) => <path d={`M ${x(s)} 46 v 8`} class="tl-axis" />)}
        {times.map((t, i) => <rect x={x(t) - 6} y="22" width="12" height="24" rx="2" class={i === times.length - 1 ? 'tl-hit ok' : 'tl-hit'} />)}
      </svg>
      <p class="tl-scale"><span>0 s</span><span>50 s</span></p>
      <p class={`tl-v v-${verdict}`} aria-live="polite"><b>{verdict === 'pass' ? 'Pass' : verdict === 'warn' ? 'Pass, with a warning' : 'Fail'}.</b> {verdict === 'fail' ? 'The board tries again every 2 seconds. A whole fleet would retry together.' : 'Each wait is longer, and each one has a random part. A fleet spreads out.'}</p>
    </div>
  );
}

export default function TestsLab() {
  const [id, setId] = useState('S5');
  const [shown, setShown] = useState(99);
  const [live, setLive] = useState(false);
  useEffect(() => setLive(true), []);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);
  const t = TESTS.find((x) => x.id === id)!;
  const group = GROUPS.find((g) => g.id === t.group)!;

  function play() {
    if (timer.current) clearTimeout(timer.current);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setShown(99); return; }
    setShown(0);
    let n = 0;
    const next = () => { n++; setShown(n); if (n < t.steps.length) timer.current = setTimeout(next, 750); };
    timer.current = setTimeout(next, 250);
  }
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    play();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [id]);

  return (
    <div class="tl">
      <label class="tl-pick">
        <span>Pick a test</span>
        <select value={id} onChange={(e) => setId((e.target as HTMLSelectElement).value)}>
          {!live ? <option value={t.id}>{t.id}: {t.title}</option> : GROUPS.map((g) => (
            <optgroup label={g.name}>
              {TESTS.filter((x) => x.group === g.id).map((x) => <option value={x.id}>{x.id}: {x.title}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      <div class="tl-card mat">
        <div class="tl-paper">
          <p class="tl-group">{group.name}</p>
          <h3><span class="tape" style="--r:-2deg">{t.id}</span> {t.title}</h3>
          <p>{t.risk}</p>
          <div class="tl-seq" role="img" aria-label={`The exchange: ${t.steps.map((s) => s[2]).join('; ')}`}>
            <div class="tl-lanes" aria-hidden="true"><span>Board</span><span>Test runner</span><span>Server</span></div>
            <div class="tl-rows" aria-hidden="true" style={{ gridTemplateRows: `repeat(${t.steps.length}, auto)` }}>
              <i style="grid-column:1;grid-row:1/-1" /><i style="grid-column:2;grid-row:1/-1" /><i style="grid-column:3;grid-row:1/-1" />
              {t.steps.map(([from, to, text, kind], i) => {
                const a = COL[from], b = COL[to], lo = Math.min(a, b), hi = Math.max(a, b);
                const style = { gridColumn: `${lo} / ${hi + 1}`, gridRow: i + 1, '--n': hi - lo + 1 };
                const cls = `${kind ? `k-${kind}` : ''}${i < shown ? ' in' : ''}`;
                if (a === b) return <div class={`tl-note ${cls}`} style={{ gridColumn: '1 / -1', gridRow: i + 1, justifySelf: a === 1 ? 'start' : a === 3 ? 'end' : 'center' }}>{text}</div>;
                return <div class={`tl-msg ${a < b ? 'r' : 'l'} ${cls}`} style={style}><span>{text}</span><b /></div>;
              })}
            </div>
          </div>
          <p class="tl-pass"><b>To pass:</b> {t.pass}</p>
          <p class="tl-sev">If this fails in the field: {SEVERITY[t.severity]}. {t.nightly ? 'It runs in the overnight set.' : 'It runs on each test build.'}</p>
          {t.id === 'S5' && <Backoff />}
          <button type="button" class="btn" onClick={play}>Play it again</button>
        </div>
      </div>
    </div>
  );
}
