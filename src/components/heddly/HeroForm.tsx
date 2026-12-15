/** The hero: a printed form that learns to ask why. Tap an answer, the form writes a follow-up by hand,
 *  tap again, and the sheet folds into one row of a table: the answer, joined to the words it came from. */
import { useEffect, useRef, useState } from 'preact/hooks';

const Q = 'How was your last hire?';
const FIRST = ['It was fine.', 'It took too long.'];
const FOLLOW = ['What made it just fine?', 'Which part took too long?'];
const SECOND = [
  ['The offer took nine days.', 'Two good people left first.'],
  ['The offer took nine days.', 'Booking calls took weeks.'],
];
const ROW = [
  ['Fine, but the offer was slow', 'Fine, but it lost two people'],
  ['Too long: the offer step', 'Too long: booking the calls'],
];

type Stage = 'ask' | 'write' | 'ask2' | 'fold' | 'row';
const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A tick box drawn by pen: the stroke is drawn with a dash offset when `on`. */
function Box({ on, hand }: { on: boolean; hand?: boolean }) {
  return (
    <svg class={`hf-box${on ? ' on' : ''}${hand ? ' hand' : ''}`} viewBox="0 0 30 30" aria-hidden="true">
      {hand ? <path class="frame" d="M4 5.5 C10 4.2 19 4.8 25.5 4.6 C25.9 11 26.2 18 25.4 25.3 C18 26 11 25.6 4.6 25.8 C4.1 19 3.8 12 4 5.5Z" />
        : <rect class="frame" x="4" y="4" width="22" height="22" rx="2" />}
      <path class="tick" pathLength={1} d="M7 15.5 L12.5 21.5 C16 14 20.5 8.5 28 2.5" />
    </svg>
  );
}

export default function HeroForm() {
  const [stage, setStage] = useState<Stage>('ask');
  const [a, setA] = useState<number | null>(null);
  const [b, setB] = useState<number | null>(null);
  const [said, setSaid] = useState('');
  const paper = useRef<HTMLDivElement>(null);
  const grow = useRef<HTMLDivElement>(null);
  const words = useRef<HTMLParagraphElement>(null);
  const pencil = useRef<HTMLSpanElement>(null);
  const table = useRef<HTMLDivElement>(null);
  const row = useRef<HTMLDivElement>(null);
  const link = useRef<SVGPathElement>(null);
  const [line, setLine] = useState('');
  const run = useRef(0);

  /** The form writes its follow-up word by word, the pencil moving along each line. */
  async function write(id: number) {
    const g = grow.current!, w = words.current!, p = pencil.current!;
    const fast = still();
    g.style.height = '0px';
    g.hidden = false;
    const full = g.scrollHeight;
    if (fast) { g.style.height = ''; g.querySelectorAll<HTMLElement>('span.w, .hf-opt').forEach((s) => (s.style.clipPath = 'none')); return; }
    g.style.overflow = 'hidden';
    await g.animate([{ height: '0px' }, { height: `${full}px` }], { duration: 420, easing: 'cubic-bezier(.2,.75,.15,1)' }).finished;
    g.style.height = ''; g.style.overflow = '';
    const base = g.getBoundingClientRect();
    p.style.opacity = '1';
    for (const s of Array.from(w.querySelectorAll<HTMLSpanElement>('span.w'))) {
      if (id !== run.current) return;
      const r = s.getBoundingClientRect();
      const x0 = r.left - base.left, x1 = r.right - base.left, y = r.bottom - base.top - 6;
      const d = 70 + s.textContent!.length * 55;
      s.animate([{ clipPath: 'inset(-20% 100% -20% 0)' }, { clipPath: 'inset(-20% 0 -20% 0)' }], { duration: d, easing: 'linear', fill: 'forwards' });
      await p.animate([{ transform: `translate(${x0}px, ${y}px)` }, { transform: `translate(${x1}px, ${y}px)` }], { duration: d, easing: 'linear', fill: 'forwards' }).finished;
      s.style.clipPath = 'none';
    }
    // The two answer lines are written quicker, as a person writes a list.
    for (const s of Array.from(g.querySelectorAll<HTMLElement>('.hf-opt'))) {
      if (id !== run.current) return;
      const r = s.getBoundingClientRect();
      p.animate([{ transform: `translate(${r.left - base.left}px, ${r.bottom - base.top - 10}px)` }, { transform: `translate(${r.right - base.left - 20}px, ${r.bottom - base.top - 10}px)` }], { duration: 380, fill: 'forwards' });
      await s.animate([{ clipPath: 'inset(-10% 100% -10% 0)' }, { clipPath: 'inset(-10% 0 -10% 0)' }], { duration: 380, easing: 'linear', fill: 'forwards' }).finished;
      s.style.clipPath = 'none';
    }
    await p.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 250, fill: 'forwards' }).finished;
  }

  async function pickFirst(i: number) {
    if (stage !== 'ask') return;
    const id = ++run.current;
    setA(i); setStage('write');
    await wait(still() ? 0 : 520);
    if (id !== run.current) return;
    setSaid(`The form writes: ${FOLLOW[i]}`);
    await write(id);
    if (id !== run.current) return;
    setStage('ask2');
    requestAnimationFrame(() => grow.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
  }

  async function pickSecond(i: number) {
    if (stage !== 'ask2' || a === null) return;
    const id = ++run.current;
    setB(i); setStage('fold');
    await wait(still() ? 0 : 650);
    if (id !== run.current) return;
    const P = paper.current!, T = table.current!, R = row.current!;
    T.hidden = false;
    if (!still()) {
      // The sheet folds down onto the row it becomes: a FLIP from the paper's box to the row's box.
      const pr = P.getBoundingClientRect(), rr = R.getBoundingClientRect();
      const sx = rr.width / pr.width, sy = rr.height / pr.height;
      T.style.opacity = '0';
      P.classList.add('folding');
      await P.animate([
        { transform: 'none', opacity: 1 },
        { transform: `translate(0, ${(rr.top - pr.top) * .5}px) scale(${(1 + sx) / 2}, ${Math.max(sy, .3)})`, opacity: 1, offset: .55 },
        { transform: `translate(${rr.left - pr.left}px, ${rr.top - pr.top}px) scale(${sx}, ${sy})`, opacity: .9 },
      ], { duration: 820, easing: 'cubic-bezier(.55,0,.25,1)', fill: 'forwards' }).finished;
      if (id !== run.current) return;
    }
    setStage('row');
    setSaid(`One row in a table. Answer: ${ROW[a][i]}. Their words: ${SECOND[a][i]} One question became an answer you can use.`);
    T.style.opacity = '';
  }

  // Draw the pencil line that joins the answer to the quote, once the row is laid out.
  useEffect(() => {
    if (stage !== 'row') return;
    const R = row.current;
    if (!R) return;
    const place = () => {
      const box = R.getBoundingClientRect();
      const ans = R.querySelector('.hf-ans b')!.getBoundingClientRect();
      const quo = R.querySelector('.hf-quo q')!.getBoundingClientRect();
      const x0 = ans.left - box.left + Math.min(40, ans.width * .3), y0 = ans.bottom - box.top + 5;
      const x1 = quo.left - box.left + Math.min(60, quo.width * .3), y1 = quo.bottom - box.top + 5;
      const low = Math.max(y0, y1) + 16;
      setLine(`M${x0} ${y0} C ${x0 + 6} ${low}, ${x1 - 30} ${low + 4}, ${x1} ${y1}`);
    };
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  }, [stage]);
  useEffect(() => {
    if (!line || !link.current || still()) return;
    link.current.animate([{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 650, delay: 250, easing: 'ease-out', fill: 'backwards' });
  }, [line]);

  function again() {
    run.current++;
    setA(null); setB(null); setLine(''); setSaid('A new blank form.'); setStage('ask');
    const P = paper.current;
    if (P) { P.getAnimations().forEach((x) => x.cancel()); P.classList.remove('folding'); }
    if (grow.current) { grow.current.hidden = true; grow.current.querySelectorAll<HTMLElement>('span.w, .hf-opt').forEach((s) => (s.style.clipPath = '')); }
    if (table.current) table.current.hidden = true;
    requestAnimationFrame(() => paper.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
  }

  const folded = stage === 'row';
  return (
    <div class={`hf is-${stage}`}>
      <div class="hf-paper" ref={paper} hidden={folded} aria-hidden={folded}>
        <p class="note hf-hint" aria-hidden="true">{stage === 'ask' ? 'pick one' : stage === 'ask2' ? 'now this one' : ''}</p>
        <div class="hf-head" aria-hidden="true"><span /><span /></div>
        <p class="hf-q" id="hf-q">{Q}</p>
        <div class="hf-opts" role="group" aria-labelledby="hf-q">
          {FIRST.map((t, i) => (
            <button type="button" class={`hf-pick${a === i ? ' on' : a !== null ? ' off' : ''}`} aria-pressed={a === i}
              disabled={stage !== 'ask'} onClick={() => pickFirst(i)}>
              <Box on={a === i} /><span>{t}</span>
            </button>
          ))}
        </div>
        <div class="hf-grow" ref={grow} hidden>
          <p class="hf-follow" ref={words} id="hf-f">
            {(a === null ? '' : FOLLOW[a]).split(' ').map((w) => <><span class="w">{w}</span>{' '}</>)}
          </p>
          <div class="hf-opts" role="group" aria-labelledby="hf-f">
            {a !== null && SECOND[a].map((t, i) => (
              <button type="button" class={`hf-pick hf-opt${b === i ? ' on' : b !== null ? ' off' : ''}`} aria-pressed={b === i}
                disabled={stage !== 'ask2'} onClick={() => pickSecond(i)}>
                <Box on={b === i} hand /><span>{t}</span>
              </button>
            ))}
          </div>
          <span class="hf-pencil" ref={pencil} aria-hidden="true">
            <svg viewBox="0 0 80 18" width="80" height="18"><path class="body" d="M14 3h58v12H14z" /><path class="ferrule" d="M66 3h8v12h-8z" /><path class="wood" d="M14 3 2 9l12 6z" /><path class="lead" d="M6 7 2 9l4 2z" /></svg>
          </span>
        </div>
      </div>

      <div class="hf-done" ref={table} hidden>
        <div class="hf-table">
          <p class="hf-title">{Q}</p>
          <div class="hf-th" aria-hidden="true"><span>Answer</span><span>Their words</span></div>
          <div class="hf-row" ref={row}>
            <p class="hf-ans"><b>{a !== null && b !== null ? ROW[a][b] : ''}</b></p>
            <p class="hf-quo"><q>{a !== null && b !== null ? SECOND[a][b] : ''}</q></p>
            {line && <svg class="hf-link" aria-hidden="true"><path ref={link} d={line} pathLength={1} /></svg>}
          </div>
          <div class="hf-ghost" aria-hidden="true"><i /><i /></div>
          <div class="hf-ghost" aria-hidden="true"><i /><i /></div>
        </div>
        <p class="hf-say">One question became an answer you can use.</p>
        <button type="button" class="btn" onClick={again}>Start again</button>
      </div>
      <p class="sr-only" aria-live="polite">{said}</p>
    </div>
  );
}
