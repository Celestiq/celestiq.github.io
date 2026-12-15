/** @jsxImportSource preact */
/** The demo: one sentence in, then one step at a time: what it understood, one question, the best three schemes. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import { run, extract, read, NEEDS, ROLE_LABEL, Out, type Index, type Result, type Facets, type Record5, type Caste, type Line } from './engine';
import { index, record, N } from './load';

const EXAMPLES = [
  'I am a widow in Haryana with two children. I do tailoring.',
  'I sell vegetables on a cart in Delhi and need a small loan.',
  'I am a fisherman in Kerala. The monsoon damaged my boat.',
];
const ROLE_KEYS = Object.keys(ROLE_LABEL).filter((k) => k !== 'girl' && k !== 'disabled');
const CASTES: [Caste, string][] = [['SC', 'Scheduled Caste'], ['ST', 'Scheduled Tribe'], ['OBC', 'Other Backward Class'], ['Minority', 'Religious minority'], ['General', 'General']];
const fmt = (n: number) => n.toLocaleString('en-IN');
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
type Phase = 'ask' | 'und' | 'fu' | 'res';

export default function Demo() {
  const [ix, setIx] = useState<Index | null>(null);
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [f, setF] = useState<Facets | null>(null);
  const [res, setRes] = useState<Result | null>(null);
  const [phase, setPhase] = useState<Phase>('ask');
  const [shown, setShown] = useState(3);
  const [msg, setMsg] = useState('');
  const [wait, setWait] = useState(false);
  const [states, setStates] = useState<string[]>([]);
  const stepRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { index().then((x) => { setIx(x); setStates(x.meta.states); }).catch(() => {}); }, []);

  // each new step comes into view and takes the focus, so a phone user sees it above the keyboard line
  useEffect(() => {
    if (phase === 'ask') return;
    const el = stepRef.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    if (top < 60 || top > innerHeight * 0.6) el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
    el.querySelector<HTMLElement>('h3')?.focus({ preventScroll: true });
  }, [phase]);

  async function go(q: string) {
    const t = q.trim();
    if (!t) { setMsg('Write one sentence first, or tap an example.'); formRef.current?.focus(); return; }
    setMsg(''); setWait(true);
    let x: Index;
    try { x = ix ?? await index(); } catch { setWait(false); setMsg('The list of schemes did not load. Check the connection and try again.'); return; }
    setIx(x); setStates(x.meta.states);
    const facts = extract(t);
    (document.activeElement as HTMLElement | null)?.blur?.();
    setAsked(t); setF(facts); setRes(run(x, t, facts)); setShown(3); setWait(false); setPhase('und');
  }

  function edit(next: Facets) {
    if (!ix) return;
    setF(next); setRes(run(ix, asked || ' ', next)); setShown(3);
  }

  function restart() { setPhase('ask'); setRes(null); setF(null); requestAnimationFrame(() => formRef.current?.focus()); }

  const fu = res && res.empty === 'none' ? res.followUps[0] : undefined;

  return (
    <div class="dm mat">
      {phase === 'ask' ? (
        <form class="card dm-form" onSubmit={(e) => { e.preventDefault(); go(text); }}>
          <label for="dm-q">Your sentence</label>
          <textarea id="dm-q" ref={formRef}
            onFocus={(e) => { if (innerWidth < 900) setTimeout(() => (e.target as HTMLElement).closest('form')?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' }), 250); }} rows={3} maxLength={600} value={text} autoComplete="off" enterkeyhint="search"
            placeholder="I am a farmer in Bihar and I need a loan."
            onInput={(e) => setText((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(text); } }} />
          <div class="dm-row">
            <button class="btn" type="submit" disabled={wait}>{wait ? 'Reading 3,148 schemes' : 'Find my schemes'}</button>
          </div>
          <p class="msg" aria-live="polite">{msg}</p>
          <div class="ex">
            <p>Or tap an example:</p>
            <ul>{EXAMPLES.map((q) => <li><button type="button" onClick={() => { setText(q); go(q); }}>{q}</button></li>)}</ul>
          </div>
        </form>
      ) : (
        <p class="step-sum"><span>“{asked}”</span><button type="button" onClick={restart}>Change</button></p>
      )}

      {phase !== 'ask' && res && f && (
        <div ref={stepRef} class="steps" style={{ display: 'grid', gap: '1rem', scrollMarginTop: 'calc(var(--nav) + 12px)' }}>
          {phase === 'und' ? (
            <section class="card">
              {(() => {
                const lost = res.empty === 'nothing-understood';
                const some = !!(f.state || f.roles.length || f.needs.length || f.caste || f.gender || f.age !== undefined || f.income !== undefined || f.disability);
                return (
                  <>
                    <h3 tabIndex={-1}>{!lost ? 'This is what I understood.' : some ? 'I need one more fact.' : 'I found no place, work or need in that.'}</h3>
                    {lost && <p>{some ? 'Add what you do or what you need.' : 'Try one sentence about where you live, what you do and what you need.'}</p>}
                    {some && <Understood f={f} states={states} onChange={edit} />}
                    {lost && !some && <p class="msg">For example: I am a construction worker in Bihar. I need help with my daughter’s school fees.</p>}
                    <div class="dm-row">
                      {!lost ? <><button class="btn" type="button" onClick={() => setPhase(fu ? 'fu' : 'res')}>Yes, that is me</button><span class="msg">Tap a word to change it.</span></>
                        : <button class={some ? 'toggle' : 'btn'} type="button" onClick={restart}>Write a new sentence</button>}
                    </div>
                  </>
                );
              })()}
            </section>
          ) : (
            <p class="step-sum"><span>{summary(f)}</span><button type="button" onClick={() => setPhase('und')}>Change</button></p>
          )}

          {phase === 'fu' && fu && (
            <section class="card">
              <h3 tabIndex={-1}>{fu.question}</h3>
              <p class="msg">Your answer changes which schemes are left.</p>
              <div class="fu-opts">
                {fu.key === 'state' ? (
                  <select aria-label={fu.question} value="" onChange={(e) => { const v = (e.target as HTMLSelectElement).value; if (v) { edit({ ...f, state: v }); setPhase('res'); } }}>
                    <option value="">Choose a state</option>
                    {states.map((s) => <option value={s}>{s}</option>)}
                  </select>
                ) : fu.options.map((o) => (
                  <button type="button" class="opt" onClick={() => {
                    const v = o.value;
                    if (fu.key === 'income') edit({ ...f, income: +v });
                    else if (fu.key === 'caste') edit({ ...f, caste: v as Caste });
                    else if (fu.key === 'age') edit({ ...f, age: +v });
                    else if (fu.key === 'member' && fu.member) edit(v === 'yes' ? { ...f, members: [...(f.members ?? []), fu.member] } : { ...f, notMembers: [...(f.notMembers ?? []), fu.member] });
                    setPhase('res');
                  }}>
                    <span>{o.label}</span>
                    <small>{o.removes ? `sets aside ${o.removes}` : 'sets aside none'}</small>
                  </button>
                ))}
              </div>
              <button type="button" class="toggle" onClick={() => setPhase('res')}>Skip this question</button>
            </section>
          )}

          {phase === 'res' && ix && <Results ix={ix} r={res} shown={shown} more={() => setShown((n) => n + 3)} again={restart} />}
        </div>
      )}
    </div>
  );
}

function summary(f: Facets): string {
  const p: string[] = [];
  p.push(f.state ? `You live in ${f.state}.` : 'No state given.');
  if (f.roles.length) p.push(`You are a ${f.roles.map((r) => ROLE_LABEL[r]).join(' and a ')}.`);
  if (f.needs.length) p.push(`You need ${f.needs.map((n) => NEEDS[n].label).join(' and ')}.`);
  return p.join(' ');
}

/* --------------------------------------------------------- what I understood */

function Chip({ label, value, opts, on, empty }: { label: string; value: string; opts: [string, string][]; on: (v: string) => void; empty?: boolean }) {
  return (
    <span class={`chip${empty ? ' empty' : ''}`}>
      <select aria-label={label} value={value} onChange={(e) => on((e.target as HTMLSelectElement).value)}>
        {opts.map(([v, t]) => <option value={v}>{t}</option>)}
      </select>
    </span>
  );
}

function Understood({ f, states, onChange }: { f: Facets; states: string[]; onChange: (f: Facets) => void }) {
  const [more, setMore] = useState(false);
  const set = (p: Partial<Facets>) => onChange({ ...f, ...p });
  const roleOpts: [string, string][] = ROLE_KEYS.map((k) => [k, ROLE_LABEL[k]]);
  const needOpts: [string, string][] = Object.entries(NEEDS).map(([k, n]) => [k, n.label]);
  const list = (key: 'roles' | 'needs', opts: [string, string][], what: string, add: string) => (
    <>
      {f[key].map((v, i) => (
        <Chip label={`${what}, item ${i + 1}`} value={v} opts={[['', 'remove this'], ...opts]} on={(nv) => {
          const a = f[key].slice(); if (nv === '') a.splice(i, 1); else a[i] = nv; set({ [key]: a } as Partial<Facets>);
        }} />
      ))}
      {f[key].length < 2 && <Chip label={add} value="" empty opts={[['', f[key].length ? 'add one' : 'not said'], ...opts.filter(([v]) => !f[key].includes(v))]} on={(nv) => { if (nv) set({ [key]: [...f[key], nv] } as Partial<Facets>); }} />}
    </>
  );
  return (
    <div class="und">
      <p>You live in <Chip label="State" value={f.state ?? ''} empty={!f.state} opts={[['', 'not said'], ...states.map((s) => [s, s] as [string, string])]} on={(v) => set({ state: v || undefined, otherStates: [] })} />.</p>
      <p>You are a {list('roles', roleOpts, 'Who you are', 'Add who you are')}.</p>
      <p>You need {list('needs', needOpts, 'What you need', 'Add what you need')}.</p>
      {f.otherStates.length > 0 && <p class="msg">You also named {f.otherStates.join(' and ')}. I used the place where you live.</p>}
      <button type="button" class="toggle" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer facts' : 'More facts about you'}</button>
      {more && (
        <div class="more-facts">
          <p>Gender: <Chip label="Gender" value={f.gender ?? ''} empty={!f.gender} opts={[['', 'not said'], ['f', 'woman'], ['m', 'man']]} on={(v) => set({ gender: (v || undefined) as Facets['gender'] })} /></p>
          <p>Category: <Chip label="Category" value={f.caste ?? ''} empty={!f.caste} opts={[['', 'not said'], ...CASTES]} on={(v) => set({ caste: (v || undefined) as Caste | undefined })} /></p>
          <p>Disability: <Chip label="Disability" value={f.disability === undefined ? '' : f.disability ? 'y' : 'n'} empty={f.disability === undefined} opts={[['', 'not said, so none'], ['y', 'yes'], ['n', 'no']]} on={(v) => set({ disability: v === '' ? undefined : v === 'y' })} /></p>
          <p><label>Age: <input type="number" inputMode="numeric" min={0} max={110} value={f.age ?? ''} placeholder="not said"
            onChange={(e) => { const v = (e.target as HTMLInputElement).value; set({ age: v === '' ? undefined : Math.max(0, Math.min(110, +v)) }); }} /></label></p>
          <p><label>Family income a year, in rupees: <input type="number" inputMode="numeric" min={0} step={1000} value={f.income ?? ''} placeholder="not said"
            onChange={(e) => { const v = (e.target as HTMLInputElement).value; set({ income: v === '' ? undefined : Math.max(0, +v) }); }} /></label></p>
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- results */

function Results({ ix, r, shown, more, again }: { ix: Index; r: Result; shown: number; more: () => void; again: () => void }) {
  const truth = (
    <div class="truth">
      <p>Final eligibility is decided by the department.</p>
      <p>The list is a snapshot of myscheme.gov.in from August 2025.</p>
    </div>
  );
  if (r.empty !== 'none' || !r.matched.length) {
    return (
      <section class="card" aria-live="polite">
        <h3 tabIndex={-1}>No scheme in this list fits.</h3>
        <p>A scheme can still exist. Keyword search misses a scheme that uses other words. The official portal or your district office can check.</p>
        {truth}
        <Extra ix={ix} r={r} />
        <div class="dm-row"><button class="btn" type="button" onClick={again}>Try another sentence</button></div>
      </section>
    );
  }
  const list = r.matched.slice(0, shown);
  return (
    <section class="card" aria-live="polite">
      <h3 tabIndex={-1}>{r.matched.length <= 3 ? `${r.matched.length === 1 ? 'One scheme fits' : `${r.matched.length} schemes fit`}.` : `The best three of ${r.matched.length}.`}</h3>
      {truth}
      <ol class="res">{list.map((t) => <Entry key={t.doc} ix={ix} d={t.doc} f={r.facets} />)}</ol>
      <div class="dm-row">
        {shown < r.matched.length ? <button class="btn" type="button" onClick={more}>Show three more</button> : null}
        <button class="toggle" type="button" onClick={again}>Try another sentence</button>
      </div>
      <Extra ix={ix} r={r} />
    </section>
  );
}

function Extra({ ix, r }: { ix: Index; r: Result }) {
  const [open, setOpen] = useState<'' | 'trace' | 'field'>('');
  const t = (k: 'trace' | 'field', label: string) => <button type="button" class="toggle" aria-expanded={open === k} onClick={() => setOpen(open === k ? '' : k)}>{label}</button>;
  return (
    <div class="extra">
      {t('trace', 'How it searched')}
      {open === 'trace' && <Trace r={r} />}
      {t('field', `Where the ${fmt(N)} schemes went`)}
      {open === 'field' && <FieldView ix={ix} r={r} />}
    </div>
  );
}

function Trace({ r }: { r: Result }) {
  if (!r.queries.length) return <div><p class="msg">It ran no search. It found nothing to search with.</p></div>;
  return (
    <div class="trace">
      <p class="msg">It wrote short searches, one for each fact. It tried other words when a search found little.</p>
      <ol>{r.queries.map((q) => <li><code>{q.text}</code><span>{q.round > 1 ? 'second try, ' : ''}{q.hits ? `${q.hits} found${q.weak ? ', few' : ''}` : 'none found'}</span></li>)}</ol>
    </div>
  );
}

function FieldView({ ix, r }: { ix: Index; r: Result }) {
  const cv = useRef<HTMLCanvasElement>(null);
  const c = r.counts;
  const rows: [string, string, number][] = [
    ['--ok', 'fit what you said', r.empty === 'none' ? c.afterNeed : 0],
    ['--metal-2', 'not about what you need', c.afterRules - (r.empty === 'none' ? c.afterNeed : 0)],
    ['--metal', 'written for someone else', c.afterState - c.afterRules],
    ['--bench-2', r.facets.state ? `run by a state other than ${r.facets.state}` : 'run by another state', c.all - c.afterState],
  ];
  useEffect(() => {
    const draw = () => {
      const el = cv.current; if (!el) return;
      const cols = 96, rowsN = Math.ceil(ix.n / cols), s = 4;
      el.width = cols * s; el.height = rowsN * s;
      const x = el.getContext('2d')!;
      const css = getComputedStyle(document.documentElement);
      const col = [css.getPropertyValue('--ok'), css.getPropertyValue('--metal-2'), css.getPropertyValue('--metal'), css.getPropertyValue('--bench-2')].map((v) => v.trim());
      const order: number[] = [];
      for (const want of [Out.Standing, Out.Need, Out.Rule, Out.State]) for (let d = 0; d < ix.n; d++) if (r.status[d] === want) order.push(d);
      x.fillStyle = css.getPropertyValue('--paper').trim(); x.fillRect(0, 0, el.width, el.height);
      order.forEach((d, i) => {
        const k = r.status[d] === Out.Standing ? (r.empty === 'none' ? 0 : 1) : r.status[d] === Out.Need ? 1 : r.status[d] === Out.Rule ? 2 : 3;
        x.fillStyle = col[k]; x.fillRect((i % cols) * s, Math.floor(i / cols) * s, s - 1, s - 1);
      });
    };
    draw();
    addEventListener('themechange', draw);
    return () => removeEventListener('themechange', draw);
  }, [r]);
  return (
    <div class="fieldview">
      <canvas ref={cv} aria-hidden="true" />
      <ol>{rows.map(([v, label, n]) => <li><i style={{ background: `var(${v})` }} /><span>{fmt(n)} {label}</span></li>)}</ol>
    </div>
  );
}

function Entry({ ix, d, f }: { ix: Index; d: number; f: Facets }) {
  const [rec, setRec] = useState<Record5 | null>(null);
  const [lost, setLost] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true; setRec(null); setLost(false);
    record(d).then((x) => live && setRec(x)).catch(() => live && setLost(true));
    return () => { live = false; };
  }, [d]);
  const row = ix.meta.docs[d];
  const g = ix.meta.groups[row[1]];
  // notes about paperwork and very long lines stay in the official text
  const reading = useMemo(() => {
    if (!rec) return null;
    const r = read(ix, d, rec, f);
    const ok = (l: Line) => !/^(note|step|n\.?b\.?)\b/i.test(l.text) && l.text.length < 200;
    const qualify = r.qualify.filter(ok);
    return { ...r, get: r.get.filter(ok), qualify, moreConditions: r.moreConditions + r.qualify.length - qualify.length };
  }, [rec, f, d]);
  const link = rec?.url ?? `https://www.myscheme.gov.in/schemes/${row[14]}`;
  let n = 0;
  const hl = new Map<Line, number>();
  if (reading) for (const l of [...reading.get, ...reading.qualify]) hl.set(l, n++ % 4);
  const line = (l: Line) => (
    <p>
      <span class={open ? `mk hl${hl.get(l)}` : ''}>{l.text}</span>
      {l.tone === 'fits' ? <span class="tone fits"> Fits what you said.</span> : l.tone === 'unknown' ? <span class="tone"> You did not say.</span> : null}
    </p>
  );
  return (
    <li class="card" style={{ boxShadow: 'none', borderWidth: '2px' }}>
      <h3>{row[0]}</h3>
      <p class="where">{g === 'Central government' ? 'Central government' : `${g} government`}</p>
      {!reading ? <p class="msg">{lost ? 'The full text did not load. The official page has it.' : 'Reading the official text.'}</p> : (
        <>
          {reading.onlyIf.map((o) => <p class="only">{o}</p>)}
          <h4>What you get</h4>
          <div class="lines">{reading.get.length ? reading.get.map(line) : <p>{reading.runByFallback} The official page lists the benefit.</p>}</div>
          {reading.qualify.length > 0 && <><h4>Who can apply</h4><div class="lines">{reading.qualify.map(line)}</div></>}
          {reading.moreConditions > 0 && <p class="msg">The official text has {reading.moreConditions} more {reading.moreConditions === 1 ? 'condition' : 'conditions'}.</p>}
        </>
      )}
      <p class="links">
        <a href={link} target="_blank" rel="noopener">Official page</a>
        {reading && rec && <button type="button" class="toggle" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Hide the official text' : 'Show the official text'}</button>}
      </p>
      {open && reading && rec && (
        <div class="official">
          <Marked label="Benefits, as written" text={rec.benefits} marks={reading.get.map((l) => ({ ...l.span, c: hl.get(l)! }))} />
          <Marked label="Eligibility, as written" text={rec.eligibility} marks={reading.qualify.map((l) => ({ ...l.span, c: hl.get(l)! }))} />
        </div>
      )}
    </li>
  );
}

export function Marked({ label, text, marks }: { label: string; text: string; marks: { start: number; end: number; c: number }[] }) {
  const ms = marks.slice().sort((a, b) => a.start - b.start);
  const out: (string | JSX.Element)[] = [];
  let at = 0;
  for (const m of ms) {
    if (m.start < at) continue;
    out.push(text.slice(at, m.start));
    out.push(<mark class={`hl${m.c}`}>{text.slice(m.start, m.end)}</mark>);
    at = m.end;
  }
  out.push(text.slice(at));
  return <div><p class="pk">{label}</p><p class="pt">{out}</p></div>;
}
