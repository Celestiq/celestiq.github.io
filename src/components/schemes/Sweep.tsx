/** @jsxImportSource preact */
/** The hero: 3,148 cards on the mat, three taps, and the few that fit grow into readable cards. */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { run, ruleOut, occBits, type Index, type Facets } from './engine';
import { index, warm, N } from './load';
import { Spill } from './spill';

interface Role { k: string; label: string; said: string; needs: [string, string][] }
const STATES = ['Uttar Pradesh', 'Bihar', 'Tamil Nadu', 'West Bengal'];
const ROLES: Role[] = [
  { k: 'farmer', label: 'Farmer', said: 'farmer', needs: [['croploss', 'Help after a bad harvest'], ['loan', 'A loan'], ['house', 'A house']] },
  { k: 'student', label: 'Student', said: 'student', needs: [['education', 'Help with fees'], ['loan', 'A loan for my studies'], ['health', 'Help with hospital bills']] },
  { k: 'vendor', label: 'Street vendor', said: 'street vendor', needs: [['loan', 'A loan'], ['insurance', 'Insurance'], ['health', 'Help with hospital bills']] },
];
const ASK = ['Where do you live?', 'What do you do?', 'What do you need?'];

interface Big { d: number; name: string; where: string }

const fmt = (n: number) => n.toLocaleString('en-IN');

/** A static spread of cards for the first paint and for visitors without JavaScript. Same seed every build. */
const STATIC = (() => {
  let seed = 3148;
  const r = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const out: string[] = [];
  for (let i = 0; i < 700; i++) out.push(`translate(${Math.round(r() * 372 - 6)} ${Math.round(r() * 272 - 6)}) rotate(${Math.round((r() - 0.5) * 50)})`);
  return out;
})();

export default function Sweep() {
  const wrap = useRef<HTMLDivElement>(null);
  const cv = useRef<HTMLCanvasElement>(null);
  const num = useRef<HTMLSpanElement>(null);
  const spill = useRef<Spill | null>(null);
  const shown = useRef(N);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState('');
  const [role, setRole] = useState<Role | null>(null);
  const [count, setCount] = useState(N);
  const [big, setBig] = useState<Big[]>([]);
  const [grow, setGrow] = useState(false);
  const [failed, setFailed] = useState(false);
  const keep = useRef<Uint8Array>(new Uint8Array(N).fill(1));
  const bigRefs = useRef<(HTMLLIElement | null)[]>([]);
  const opts = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [panelH, setPanelH] = useState(0);
  const [live, setLive] = useState(false);
  const [rest, setRest] = useState<{ n: number; w: number } | null>(null);

  useEffect(() => {
    const s = new Spill(cv.current!, N);
    s.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    spill.current = s;
    // the cards cover the mat above the question panel; the panel's tallest state sets that line, so nothing moves later
    let last = '', reserve = 0;
    const ro = new ResizeObserver(() => {
      const r = wrap.current!.getBoundingClientRect();
      const p = panel.current!.getBoundingClientRect().height;
      setPanelH(p);
      const k = `${Math.round(r.width)}x${Math.round(r.height)}`;
      if (k === last && p <= reserve) return;
      if (k !== last) reserve = 0;
      reserve = Math.max(reserve, p);
      last = k;
      const f = Math.max(160, r.height - reserve);
      s.resize(r.width, r.height, f);

    });
    ro.observe(wrap.current!); ro.observe(panel.current!);
    const theme = () => { s.colours(); s.draw(); };
    addEventListener('themechange', theme);
    warm();
    setLive(true);
    return () => { ro.disconnect(); removeEventListener('themechange', theme); };
  }, []);

  /** Animate the number from what is shown to the new count while the ruler crosses. */
  function sweepTo(next: Uint8Array, done: () => void) {
    const s = spill.current!;
    const from = shown.current;
    let to = 0; for (let i = 0; i < N; i++) to += next[i];
    s.onProgress = (p) => {
      const v = Math.round(from + (to - from) * Math.min(1, p * 1.05));
      shown.current = v;
      if (num.current) num.current.textContent = fmt(v);
    };
    keep.current = next;
    s.sweep(next, () => { shown.current = to; if (num.current) num.current.textContent = fmt(to); setCount(to); done(); });
  }

  async function pick(fn: (ix: Index) => Uint8Array, after: () => void) {
    setBusy(true);
    let ix: Index;
    try { ix = await index(); } catch { setFailed(true); setBusy(false); return; }
    setFailed(false);
    const next = fn(ix);
    for (let i = 0; i < N; i++) next[i] &= keep.current[i];
    sweepTo(next, () => { setBusy(false); after(); });
  }

  const facts = (st: string, r: Role, needs: string[] = []): Facets => ({ state: st, otherStates: [], roles: [r.k], said: { [r.k]: r.said }, needs });

  function chooseState(st: string) {
    setState(st);
    pick((ix) => {
      const out = new Uint8Array(N);
      for (let d = 0; d < N; d++) { const g = ix.meta.groups[ix.meta.docs[d][1]]; out[d] = g === 'Central government' || g === st ? 1 : 0; }
      return out;
    }, () => setStep(1));
  }

  function chooseRole(r: Role) {
    setRole(r);
    pick((ix) => {
      // written for people who do this work, plus every scheme any of the next answers can lead to
      const f = facts(state, r);
      const bits = occBits(ix, [r.k]);
      const out = new Uint8Array(N);
      for (let d = 0; d < N; d++) {
        if (!keep.current[d]) continue;
        const row = ix.meta.docs[d];
        if (!ruleOut(ix, d, f) && (row[10] & bits || row[11] & bits)) out[d] = 1;
      }
      for (const [k] of r.needs) for (const m of run(ix, `I am a ${r.said} in ${state}.`, facts(state, r, [k])).matched) out[m.doc] = 1;
      return out;
    }, () => setStep(2));
  }

  function chooseNeed(k: string) {
    let found: Big[] = [];
    pick((ix) => {
      const res = run(ix, `I am a ${role!.said} in ${state}.`, facts(state, role!, [k]));
      const out = new Uint8Array(N);
      for (const m of res.matched) out[m.doc] = 1;
      const best = res.top[0]?.score ?? 0;
      found = res.top.filter((t) => t.score >= best * 0.55).slice(0, 3).map((t) => {
        const row = ix.meta.docs[t.doc];
        const g = ix.meta.groups[row[1]];
        return { d: t.doc, name: row[0], where: g === 'Central government' ? 'Central government' : g };
      });
      return out;
    }, () => { setBig(found); setGrow(false); setStep(3); });
  }

  // the readable cards start as the small cards they grew from
  useLayoutEffect(() => {
    if (step !== 3 || !big.length || grow) return;
    const s = spill.current!;
    const host = wrap.current!.getBoundingClientRect();
    big.forEach((b, i) => {
      const el = bigRefs.current[i];
      if (!el) return;
      const box = s.box(b.d);
      const r = el.getBoundingClientRect();
      const sx = box.w / r.width, sy = box.h / r.height;
      const dx = host.left + box.x - (r.left + r.width / 2), dy = host.top + box.y - (r.top + r.height / 2);
      el.style.transition = 'none';
      el.style.transform = `translate(${dx}px, ${dy}px) rotate(${box.r}rad) scale(${sx}, ${sy})`;
    });
    s.setHidden(big.map((b) => b.d));
    // the other cards that fit go into one small stack in the clear strip above the panel, with a label
    const mine = new Set(big.map((b) => b.d));
    const others: number[] = [];
    for (let d = 0; d < N; d++) if (keep.current[d] && !mine.has(d)) others.push(d);
    const ph = panel.current!.getBoundingClientRect().height;
    if (others.length) setRest({ n: others.length, w: s.gather(others, 14, host.height - ph - 12) });
    else setRest(null);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      bigRefs.current.forEach((el, i) => { if (!el) return; el.style.transition = ''; el.style.transitionDelay = `${i * 90}ms`; el.style.transform = ''; });
      setGrow(true);
    }));
  }, [step, big]);

  function again() {
    setBig([]); setGrow(false); setStep(0); setState(''); setRole(null); setRest(null);
    keep.current = new Uint8Array(N).fill(1);
    const from = shown.current;
    const s = spill.current!;
    s.onProgress = undefined;
    s.reset();
    // count back up while the cards return
    const t0 = performance.now();
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const up = (now: number) => {
      const p = reduced ? 1 : Math.min(1, (now - t0) / 900);
      const v = Math.round(from + (N - from) * p);
      shown.current = v; if (num.current) num.current.textContent = fmt(v);
      if (p < 1) requestAnimationFrame(up); else setCount(N);
    };
    requestAnimationFrame(up);
    requestAnimationFrame(() => opts.current?.querySelector<HTMLButtonElement>('button')?.focus({ preventScroll: true }));
  }

  const choices: [string, () => void][] =
    step === 0 ? STATES.map((s) => [s, () => chooseState(s)])
    : step === 1 ? ROLES.map((r) => [r.label, () => chooseRole(r)])
    : step === 2 && role ? role.needs.map(([k, l]) => [l, () => chooseNeed(k)])
    : [];

  const said = step === 3 ? (count === 1 ? '1 scheme fits.' : `${fmt(count)} schemes fit.`) + (big.length && big.length < count ? ` These ${big.length === 1 ? 'one fits' : `${big.length} fit`} best.` : '') : '';

  return (
    <div class={`sw${step === 3 ? ' done' : ''}`}>
      <div class="sw-field" ref={wrap}>
        <canvas ref={cv} aria-hidden="true" />
        {!live && (
          <svg class="sw-static" viewBox="0 0 360 260" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <defs><g id="sw-c"><rect x="-8.5" y="-5" width="20" height="13" style={{ fill: 'var(--shadow)' }} /><rect x="-10" y="-6.5" width="20" height="13" style={{ fill: 'var(--lit)', stroke: 'var(--lit-ink)', strokeOpacity: 0.55, strokeWidth: 1 }} /><path d="M-8 -2.6h16" style={{ stroke: 'var(--wire-a)', strokeWidth: 1 }} /><path d="M-7.5 1.5h12M-7.5 4h8" style={{ stroke: 'var(--lit-soft)', strokeOpacity: 0.45, strokeWidth: 1 }} /></g></defs>
            {STATIC.map((t) => <use href="#sw-c" transform={t} />)}
          </svg>
        )}
        <p class="sw-count" aria-live="polite" aria-atomic="true">
          <span class="n" ref={num}>{fmt(N)}</span> <span class="u">schemes</span>
          {step === 0 && !busy && <span class="note">one card for each scheme</span>}
          <span class="sr-only">{step > 0 && !busy ? `${fmt(count)} schemes left.` : ''}</span>
        </p>
        {step === 3 && rest && <p class="sw-more" style={{ left: `${14 + rest.w + 12}px`, bottom: `${panelH + 6}px` }}>and {rest.n} more that fit</p>}
        {big.length > 0 && (
          <ol class={`sw-big${grow ? ' grown' : ''}`} style={{ bottom: `${panelH + (rest ? 40 : 0)}px` }} aria-label="The schemes that fit best">
            {big.map((b, i) => (
              <li key={b.d} ref={(el) => { bigRefs.current[i] = el; }} style={{ '--r': `${[-1.2, 0.9, -0.4][i]}deg` }}>
                <b>{b.name}</b><span>{b.where}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      <div class="sw-ask" ref={panel} style={{ '--n': choices.length }}>
        {step < 3 ? (
          <>
            <p class="sw-q" id="sw-q">{ASK[step]} <span class="of">{step + 1} of 3</span></p>
            <div class="sw-opts" ref={opts} role="group" aria-labelledby="sw-q">
              {choices.map(([label, go]) => <button type="button" class="opt" disabled={busy} onClick={go}>{label}</button>)}
            </div>
            {failed && <p class="small">The list did not load. Check the connection and tap again.</p>}
          </>
        ) : (
          <div class="sw-end">
            <p class="sw-q">{said}</p>
            <button type="button" class="btn" onClick={again}>Start again</button>
          </div>
        )}
      </div>
    </div>
  );
}
