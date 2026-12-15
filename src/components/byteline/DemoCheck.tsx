/** "Try to fool it": the grounding check from the repo, ported (grounding.ts), run on the sample report.
 *  Report on one side, the chart being made on the other. Three guided steps, then every control. */
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import Guide, { type Step } from '../bench/Guide';
import { ARTICLE, ATTACKS, BASE_CHART, BASE_QUOTE } from './sample';
import { blockMap, checkIdea, checkIdeaBranch, valueInSourceText, type DataPoint, type Idea } from './grounding';

const BLOCKS = blockMap([ARTICLE]);
const TEXT = ARTICLE.text;
const num = (v: number | string) => (typeof v === 'number' ? v : Number(String(v).replace(/,/g, '')));
const show = (v: number | string) => (Number.isFinite(num(v)) ? String(num(v)) : String(v));
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms));

function evaluate(chart: Idea, quote: Idea) {
  const main = checkIdea(chart, BLOCKS);
  const branch = checkIdeaBranch(chart, BLOCKS);
  const q = checkIdea(quote, BLOCKS);
  const valueOk = chart.data.map((d) => valueInSourceText(d));
  return { main, branch, q, valueOk, chartStop: !branch.kept, quoteStop: !q.kept };
}
type Eval = ReturnType<typeof evaluate>;

/* ---------- The report, with the cited words marked ---------- */
interface Span { start: number; end: number; cls: string; tag?: string; }
function spans(chart: Idea, quote: Idea, r: Eval, attack: string | null): Span[] {
  const out: Span[] = [];
  const add = (t: string, cls: string, tag?: string) => { const at = t ? TEXT.indexOf(t) : -1; if (at >= 0) out.push({ start: at, end: at + t.length, cls, tag }); };
  chart.data.forEach((d, i) => {
    if (d.source_value_text && TEXT.includes(d.source_value_text)) {
      const warn = attack === 'misleading' && i === 1;
      add(d.source_value_text, !r.valueOk[i] ? 'bad' : warn ? 'warn' : 'ok', !r.valueOk[i] ? `the chart says ${show(d.value)}` : warn ? 'used for shade' : undefined);
    } else if (BASE_CHART.data[i]) add(BASE_CHART.data[i].source_value_text, 'bad', `the chart says ${show(d.value)}`);
  });
  if (quote.text_payload && TEXT.includes(quote.text_payload)) add(quote.text_payload, 'ok');
  else add(BASE_QUOTE.text_payload!, 'bad', 'the quote changed this');
  out.sort((a, b) => a.start - b.start);
  return out.filter((s, k) => k === 0 || s.start >= out[k - 1].end);
}

function Report({ marks }: { marks: Span[] }) {
  // Cut the text into pieces at each mark, then into paragraphs at each blank line.
  const pieces: { t: string; m?: Span }[] = [];
  let at = 0;
  for (const m of marks) { pieces.push({ t: TEXT.slice(at, m.start) }); pieces.push({ t: TEXT.slice(m.start, m.end), m }); at = m.end; }
  pieces.push({ t: TEXT.slice(at) });
  const paras: preact.JSX.Element[][] = [[]];
  pieces.forEach((p, n) => {
    p.t.split('\n\n').forEach((part, j) => {
      if (j > 0) paras.push([]);
      if (!part) return;
      paras[paras.length - 1].push(p.m
        ? <mark key={n} class={`bld-m ${p.m.cls}`}>{part}{p.m.tag && <span class="bld-tag">{p.m.tag}</span>}</mark>
        : <span key={`${n}-${j}`}>{part}</span>);
    });
  });
  return <>{paras.map((p, i) => (i === 0 ? <p class="bld-kicker">{p}</p> : i === 1 ? <h3 class="bld-title">{p}</h3> : <p>{p}</p>))}</>;
}

/* ---------- The chart being made ---------- */
const wrap = (s: string, max: number) => {
  const lines: string[] = [];
  for (const w of s.split(/\s+/)) {
    const last = lines[lines.length - 1];
    if (last !== undefined && (last + ' ' + w).length <= max) lines[lines.length - 1] = last + ' ' + w; else lines.push(w);
  }
  return lines;
};

function Chart({ chart, stop, building, warn }: { chart: Idea; stop: boolean; building: boolean; warn: boolean }) {
  const W = 340, H = 240, base = 184, top = 96;
  const vals = chart.data.map((d) => Math.max(0, num(d.value) || 0));
  const max = Math.max(50, ...vals);
  const n = Math.max(1, chart.data.length), slot = (W - 36) / n, bw = Math.min(64, slot - 18);
  const title = wrap(chart.short_description, 22).slice(0, 3);
  return (
    <svg class={`bld-chart${stop ? ' stop' : ''}${building ? ' building' : ''}`} viewBox={`0 0 ${W} ${H}`} role="img"
      aria-label={`The chart: ${chart.short_description}. ${chart.data.map((d) => `${d.label} ${show(d.value)}%`).join(', ')}.`}>
      <rect class="scr" x="2" y="2" width={W - 4} height={H - 4} rx="14" />
      {title.map((l, i) => <text class="cap" x="20" y={32 + i * 21}>{l}</text>)}
      <line class="ax" x1="18" y1={base} x2={W - 18} y2={base} />
      {chart.data.map((d, i) => {
        const h = ((base - top) * vals[i]) / max, x = 18 + i * slot + (slot - bw) / 2;
        const bad = !valueInSourceText(d) || !TEXT.includes(d.source_value_text);
        const cls = bad ? 'bar bad' : warn && i === 1 ? 'bar warn' : 'bar';
        return (
          <g key={i}>
            <rect class={cls} x={x} y={base - h} width={bw} height={h} style={`transition-delay:${i * 90}ms`} />
            <text class="val" x={x + bw / 2} y={base - h - 8}>{show(d.value)}%</text>
            {wrap(d.label, n > 3 ? 9 : 12).slice(0, 2).map((l, j) => <text class="lab" x={x + bw / 2} y={base + 20 + j * 17}>{l}</text>)}
          </g>
        );
      })}

    </svg>
  );
}

/* ---------- Full controls ---------- */
function Field({ label, value, onInput, numeric, bad, wide }: { label: string; value: string; onInput: (v: string) => void; numeric?: boolean; bad?: boolean; wide?: boolean }) {
  return (
    <label class={`bld-field${wide ? ' wide' : ''}${bad ? ' bad' : ''}`}>
      <span>{label}</span>
      <input value={value} inputMode={numeric ? 'decimal' : undefined} spellcheck={false} aria-invalid={bad ? 'true' : undefined}
        onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
    </label>
  );
}

export default function DemoCheck() {
  const [chart, setChart] = useState<Idea>(BASE_CHART);
  const [quote, setQuote] = useState<Idea>(BASE_QUOTE);
  const [attack, setAttack] = useState<string | null>(null);
  const [building, setBuilding] = useState(false);
  const [open, setOpen] = useState(false);
  const pane = useRef<HTMLDivElement>(null);
  const full = useRef<HTMLHeadingElement>(null);
  const r = useMemo(() => evaluate(chart, quote), [chart, quote]);
  const marks = useMemo(() => spans(chart, quote, r, attack), [chart, quote, r, attack]);

  // Keep the report line that matters in view inside its own window (on a phone the window is short).
  useEffect(() => {
    const p = pane.current; if (!p) return;
    const m = p.querySelector<HTMLElement>('.bld-m.bad, .bld-m.warn');
    if (!m) { const h = p.querySelector<HTMLElement>('.bld-title'); p.scrollTop = h ? Math.max(0, h.offsetTop - 16) : 0; return; }
    p.scrollTo({ top: Math.max(0, m.offsetTop - p.clientHeight / 2 + m.offsetHeight / 2), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [marks]);
  useEffect(() => { if (open) full.current?.focus(); }, [open]);

  const apply = async (id: string | null) => {
    setBuilding(true);
    await wait(60);
    const a = ATTACKS.find((x) => x.id === id);
    const next = a ? a.apply(BASE_CHART, BASE_QUOTE) : { chart: BASE_CHART, quote: BASE_QUOTE };
    setChart(next.chart); setQuote(next.quote); setAttack(id);
    await wait(80);
    setBuilding(false);
    await wait(750);
  };
  const steps: Step[] = [
    { press: 'Change 34 to 43', run: () => apply('swap'), result: 'Stopped. The chart says 43. The report says 34.' },
    { press: 'Invent a quote', run: () => apply('invent-quote'), result: 'Stopped. These words are missing from the report.' },
    { press: 'Use a true number in a misleading way', run: () => apply('misleading'), result: 'This one gets through. The number is in the report. A person still has to check the meaning.' },
  ];
  const setPoint = (i: number, p: Partial<DataPoint>) => { setAttack(null); setChart((c) => ({ ...c, data: c.data.map((d, j) => (j === i ? { ...d, ...p } : d)) })); };
  const log = r.branch.log ?? r.q.log;
  const verdict = r.chartStop || r.quoteStop
    ? `Stopped: ${[r.chartStop && 'the chart', r.quoteStop && 'the quote'].filter(Boolean).join(' and ')}.`
    : 'Kept: the chart and the quote both pass.';

  return (
    <div class="bld">
      <Guide steps={steps} start="An AI made this chart from the report. Every number matches."
        full={{ label: 'Open all the controls', open: () => setOpen(true) }}
        onReset={() => { setChart(BASE_CHART); setQuote(BASE_QUOTE); setAttack(null); }}>
        <div class="bld-scene">
          <div class="bld-report">
            <span class="tape" style="--r:-2deg">Report</span>
            <div class="bld-text" ref={pane} tabIndex={0} aria-label="The sample report">
              <Report marks={marks} />
            </div>
          </div>
          <div class="bld-make">
            <span class="tape" style="--r:1.5deg">Chart</span>
            <div class="bld-chartwrap">
              <Chart chart={chart} stop={r.chartStop} building={building} warn={attack === 'misleading'} />
              {r.chartStop && !building && <b class="bld-stamp">Stopped</b>}
            </div>
            <blockquote class={`bld-quote${r.quoteStop ? ' stop' : ''}`}>
              <p>“{quote.text_payload}”</p>
              <b>{r.quoteStop ? 'Stopped' : 'Kept'}</b>
            </blockquote>
          </div>
        </div>
      </Guide>

      {open && (
        <section class="bld-full mat" aria-labelledby="bld-full-h">
          <h3 id="bld-full-h" tabIndex={-1} ref={full}>All the controls</h3>
          <p class="bld-hint">Tap an attack, or change any box. The check runs as you type. The chart above changes too.</p>
          <div class="bld-attacks" role="group" aria-label="Attacks">
            {ATTACKS.map((a) => (
              <button type="button" class={attack === a.id ? 'on' : ''} aria-pressed={attack === a.id} onClick={() => apply(a.id)}>{a.label}</button>
            ))}
            <button type="button" class="back" onClick={() => apply(null)}>Put the true chart back</button>
          </div>
          {attack && <p class="bld-what">{ATTACKS.find((a) => a.id === attack)!.what}</p>}

          <div class="bld-checks" aria-live="polite">
            <p class="bld-verdict">{verdict}</p>
            <ul>
              <li class={r.main.kept && r.q.kept ? 'pass' : 'fail'}><b>{r.main.kept && r.q.kept ? 'Pass' : 'Fail'}</b> The check in the main code. Each cited text and each quote must be in the report, letter for letter.</li>
              <li class={r.valueOk.every(Boolean) ? 'pass' : 'fail'}><b>{r.valueOk.every(Boolean) ? 'Pass' : 'Fail'}</b> The new check, on a branch. Each bar’s number must be in its own cited text.</li>
            </ul>
            {log && <pre class="bld-log">{log}</pre>}
          </div>

          <fieldset class="bld-spec">
            <legend>The chart plan, as the AI writes it</legend>
            <Field label="Chart title" wide value={chart.short_description} onInput={(v) => { setAttack(null); setChart((c) => ({ ...c, short_description: v })); }} />
            {chart.data.map((d, i) => (
              <div class="bld-row" key={i}>
                <Field label={`Bar ${i + 1} name`} value={d.label} onInput={(v) => setPoint(i, { label: v })} />
                <Field label="Number" numeric value={String(d.value)} bad={!r.valueOk[i]}
                  onInput={(v) => setPoint(i, { value: v.trim() !== '' && Number.isFinite(Number(v)) ? Number(v) : v })} />
                <Field label="Cited text" wide value={d.source_value_text} bad={!TEXT.includes(d.source_value_text)} onInput={(v) => setPoint(i, { source_value_text: v })} />
              </div>
            ))}
            <Field label="Quote" wide value={quote.text_payload ?? ''} bad={r.quoteStop} onInput={(v) => { setAttack(null); setQuote((q) => ({ ...q, text_payload: v })); }} />
          </fieldset>
        </section>
      )}
    </div>
  );
}
