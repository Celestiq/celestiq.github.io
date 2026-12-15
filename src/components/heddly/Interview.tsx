/** The demo: an interview as a calm chat. The current question is large, replies are chips, the answers wait in a
 *  drawer (a side column on wide screens), and "Why did it ask that?" opens the planner's view. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { LIMITS, detectDontKnow, type ActionKind } from './engine.ts';
import { TOPICS, type Topic } from './topics.ts';
import { TIME_LIMIT_S, confirm, start, statusLabel, toCsv, turn, typingDelay, type Session } from './session.ts';

const MOVE: Record<ActionKind, string> = {
  open_interview: 'Start with the first goal',
  probe: 'Ask again',
  clarify: 'Ask for the missing fact',
  move_to_next_goal: 'Move to the next goal',
  recap: 'Read back the answers',
  close: 'Close the interview',
};
const RULES: [number, string][] = [
  [1, 'You ask to stop, or the time is up: it closes. At the limit, it may ask one last must-have question.'],
  [2, 'A vague answer on a must-have goal gets a follow-up. Each goal gets two follow-ups at most.'],
  [3, 'A goal is partly answered: it asks for the missing fact.'],
  [4, 'Goals are still open: it moves to the nearest one.'],
  [5, 'At 80% of the time, it drops the optional goals it has not asked yet.'],
  [6, 'Each goal is answered, skipped or dropped: it reads back the answers, then closes.'],
];
/** Where each sample run moves the clock forward, so the drop rule shows. */
const SAMPLE_SPEND: Record<string, string> = { hire: 'h4', tool: 't3', form: 'f3' };

const fmt = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
const still = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Interview() {
  const [topic, setTopic] = useState<Topic>(TOPICS[0]);
  const session = useRef<Session>(start(TOPICS[0]));
  const [, setV] = useState(0);
  const bump = () => setV((v) => v + 1);
  const [begun, setBegun] = useState(false);
  const [typing, setTyping] = useState(false);
  const [pending, setPending] = useState<{ text: string; skipped?: boolean } | null>(null);
  const [draft, setDraft] = useState('');
  const [hl, setHl] = useState<number | null>(null);
  const [sample, setSample] = useState(false);
  const [why, setWhy] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [wide, setWide] = useState(false);
  const [now, setNow] = useState(0);
  const [done, setDone] = useState(0);
  const clock = useRef<{ started: number | null; extra: number }>({ started: null, extra: 0 });
  const runId = useRef(0);
  const logRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const drawerHead = useRef<HTMLHeadingElement>(null);
  const drawerBtn = useRef<HTMLButtonElement>(null);
  const s = session.current;

  useEffect(() => {
    const mq = matchMedia('(min-width: 1000px)');
    const on = () => setWide(mq.matches);
    on(); mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);

  const elapsed = () => {
    const c = clock.current;
    return (c.started === null ? 0 : (performance.now() - c.started) / 1000) + c.extra;
  };

  // The clock only ticks while the interview runs, on screen, in a visible tab.
  useEffect(() => {
    let seen = false;
    const io = new IntersectionObserver(([e]) => { seen = e.isIntersecting; });
    if (rootRef.current) io.observe(rootRef.current);
    const id = setInterval(() => {
      if (!seen || document.hidden || clock.current.started === null || session.current.recapSent) return;
      setNow(elapsed());
    }, 1000);
    return () => { clearInterval(id); io.disconnect(); };
  }, []);

  // New lines scroll the transcript, never the page.
  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: still() ? 'auto' : 'smooth' });
  }, [s.msgs.length, typing, pending, why, begun]);

  useEffect(() => {
    if (!drawer) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') closeDrawer(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [drawer]);

  function reset(t: Topic, go = true) {
    runId.current++;
    session.current = start(t);
    clock.current = { started: null, extra: 0 };
    setTopic(t); setTyping(false); setPending(null); setDraft(''); setHl(null); setSample(false); setNow(0); setDrawer(false);
    setBegun(go);
    bump();
  }

  async function send(text: string, opts: { skipped?: boolean } = {}) {
    const sess = session.current;
    if (typing || sess.recapSent || sess.ended) return;
    if (!opts.skipped && !text.trim()) return;
    const id = runId.current;
    if (clock.current.started === null) clock.current.started = performance.now();
    sess.elapsed = elapsed();
    setNow(sess.elapsed);
    setDraft('');
    setPending({ text: text.trim(), skipped: opts.skipped });
    setTyping(true);
    await wait(still() ? 300 : typingDelay(text));
    if (id !== runId.current) return;
    turn(sess, { text, skipped: opts.skipped });
    setPending(null); setTyping(false); bump();
  }

  function spend() {
    if (s.recapSent || s.ended) return;
    if (clock.current.started === null) clock.current.started = performance.now();
    clock.current.extra += 60;
    setNow(elapsed());
  }

  function finish() {
    confirm(session.current); setDone((n) => n + 1); bump();
  }

  async function watch() {
    reset(topic);
    const id = runId.current;
    setSample(true);
    const used: Record<string, number> = {};
    const fast = still();
    await wait(900);
    for (let i = 0; i < 16; i++) {
      if (id !== runId.current) return;
      const cur = session.current;
      if (cur.recapSent || cur.ended) break;
      const gid = cur.current!;
      if (SAMPLE_SPEND[topic.id] === gid && !used[`spend-${gid}`]) {
        used[`spend-${gid}`] = 1;
        while (elapsed() / TIME_LIMIT_S < LIMITS.dropNiceToHaveAt) { await wait(450); if (id !== runId.current) return; spend(); }
        await wait(600);
      }
      const k = (used[gid] = (used[gid] ?? -1) + 1);
      const line = topic.sample[gid]?.[k] ?? 'Not much to add there.';
      if (fast) setDraft(line);
      else for (let c = 1; c <= line.length; c += 2) { setDraft(line.slice(0, c)); await wait(22); if (id !== runId.current) return; }
      await wait(400);
      await send(line);
      const said = session.current.msgs[session.current.msgs.length - 1]?.text ?? '';
      await wait(fast ? 1200 : Math.min(3400, 1300 + said.length * 18));
    }
    if (id !== runId.current) return;
    await wait(1200);
    if (id === runId.current && session.current.recapSent && !session.current.ended) finish();
    setSample(false);
  }

  function stopSample() { runId.current++; setSample(false); setDraft(''); }

  function download() {
    const blob = new Blob([toCsv(s)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `heddly-answers-${topic.id}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function openDrawer() { setDrawer(true); requestAnimationFrame(() => drawerHead.current?.focus({ preventScroll: true })); }
  function closeDrawer() { setDrawer(false); requestAnimationFrame(() => drawerBtn.current?.focus({ preventScroll: true })); }

  /** Light up the message a quote came from, inside the transcript. */
  function show(seq: number) {
    if (!wide) setDrawer(false);
    setHl(seq);
    requestAnimationFrame(() => {
      const box = logRef.current, el = document.getElementById(`iv-m${seq}`);
      if (box && el) box.scrollTo({ top: el.offsetTop - box.clientHeight / 3, behavior: still() ? 'auto' : 'smooth' });
    });
    setTimeout(() => setHl((h) => (h === seq ? null : h)), 2600);
  }

  const last = s.log[s.log.length - 1];
  const t = s.recapSent ? s.elapsed : Math.max(now, s.elapsed);
  const frac = Math.min(1, t / TIME_LIMIT_S);
  const goal = (id: string | null) => topic.goals.find((g) => g.id === id);
  const target = goal(last?.action.target ?? null);
  const cur = goal(s.current);
  const settled = topic.goals.filter((g) => ['answered', 'skipped', 'not_applicable'].includes(s.states[g.id].status)).length;
  const answered = topic.goals.filter((g) => s.answers[g.id].evidence.length).length;
  const usedTexts = new Set(s.msgs.filter((m) => m.role === 'user').map((m) => m.text));
  const chips = cur && !s.recapSent ? cur.replies.filter((r) => !usedTexts.has(r) && !detectDontKnow(r)).slice(0, 3) : [];
  const busy = typing || sample;
  const live = !s.recapSent && !s.ended;
  const lastBot = [...s.msgs].reverse().find((m) => m.role === 'bot')?.seq;
  const others = TOPICS.filter((x) => x.id !== topic.id);
  const drawerShown = wide || drawer;

  const whyLine = last && (
    <div class="iv-whybox">
      <button type="button" role="switch" aria-checked={why} class="iv-switch" onClick={() => setWhy(!why)}>
        <span class="iv-knob" aria-hidden="true" />Why did it ask that?
      </button>
      {why ? <p class="iv-why">{last.action.reason}</p> : null}
    </div>
  );

  return (
    <div class={`iv mat${why ? ' iv-whyon' : ''}`} ref={rootRef}>
      <div class={`iv-stage${begun ? ' iv-on' : ''}`}>
        <section class="iv-sheet" aria-label="Interview" inert={!wide && drawer}>
          {begun ? (
            <>
              <header class="iv-top">
                <ol class="iv-ticks" aria-label={`${settled} of ${topic.goals.length} goals done`}>
                  {topic.goals.map((g) => <li class={`tk tk-${s.states[g.id].status}${s.current === g.id && live ? ' tk-cur' : ''}`} />)}
                </ol>
                {!wide ? (
                  <button type="button" class="iv-open" ref={drawerBtn} aria-expanded={drawer} aria-controls="iv-answers" onClick={openDrawer}>
                    Your answers so far <span class="iv-count">{answered}</span>
                  </button>
                ) : <p class="iv-topic">{topic.name}</p>}
              </header>

              <div class="iv-log" ref={logRef} role="log" aria-live="polite" aria-label="Transcript">
                <ol>
                  {s.msgs.map((m) => [
                    <li id={`iv-m${m.seq}`} key={m.seq} class={`m m-${m.role}${m.seq === lastBot && live ? ' m-now' : ''}${hl === m.seq ? ' m-hl' : ''}`}>
                      <span class="sr-only">{m.role === 'bot' ? 'Interviewer: ' : 'You: '}</span>
                      {m.skipped ? <em>Skipped</em> : m.text}
                    </li>,
                    m.seq === lastBot && !typing && !pending && !s.ended ? <li key={`w${m.seq}`} class="m-why">{whyLine}</li> : null,
                    s.recapSent && m.seq === s.recapSeq ? (
                      <li class="recap" key="recap">
                        <p class="recap-h">What I wrote down</p>
                        {s.recap.length ? <ul>{s.recap.map((b) => <li>{b}</li>)}</ul> : <p>Nothing. Without a quote, there is no answer.</p>}
                      </li>
                    ) : null,
                  ])}
                  {pending ? <li class="m m-user">{pending.skipped ? <em>Skipped</em> : pending.text}</li> : null}
                  {typing ? <li class="m m-bot m-typing" aria-hidden="true"><span /><span /><span /></li> : null}
                </ol>
              </div>

              <div class="iv-compose">
                {sample ? (
                  <div class="iv-sample">
                    <p>A sample run. I wrote these replies. The planner decides each move live.</p>
                    <button type="button" class="btn quiet" onClick={stopSample}>Stop the sample</button>
                  </div>
                ) : null}
                {live && !sample ? (
                  <>
                    <div class="iv-chips" role="group" aria-label="Suggested replies">
                      {chips.map((c) => <button type="button" class="chip" disabled={busy} onClick={() => send(c)}>{c}</button>)}
                    </div>
                    <div class="iv-side">
                      <button type="button" class="chip chip-q" disabled={busy} onClick={() => send('', { skipped: true })}>Skip</button>
                      <button type="button" class="chip chip-q" disabled={busy} onClick={() => send('Stop here')}>Stop here</button>
                    </div>
                  </>
                ) : null}
                {live ? (
                  <form class="iv-field" onSubmit={(e) => { e.preventDefault(); if (!sample) send(draft); }}>
                    <label class="sr-only" for="iv-input">Your reply</label>
                    <input id="iv-input" value={draft} autocomplete="off" enterkeyhint="send" maxLength={2000} readOnly={sample}
                      placeholder="Or write your own reply" onInput={(e) => setDraft((e.target as HTMLInputElement).value)} />
                    <button type="submit" class={draft.trim() && !sample ? 'btn' : 'btn quiet'} disabled={busy || !draft.trim()}>Send</button>
                  </form>
                ) : null}
                {s.recapSent && !s.ended ? (
                  <div class="iv-end">
                    <button type="button" class="btn" onClick={finish} disabled={sample}>That is right</button>
                    <button type="button" class="btn text" onClick={() => reset(topic)} disabled={sample}>Start again</button>
                  </div>
                ) : null}
                {s.ended ? (
                  <div class="iv-end">
                    {!wide ? <button type="button" class="btn" onClick={openDrawer}>See your answers</button> : null}
                    <p class="iv-try">Try another topic:</p>
                    <div class="iv-others">
                      {others.map((x) => <button type="button" class="chip chip-q" onClick={() => reset(x)}>{x.short}</button>)}
                      <button type="button" class="chip chip-q" onClick={() => reset(topic)}>Start again</button>
                    </div>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            <div class="iv-intro">
              <span class="tape" style="--r:-1.5deg">{topic.name}</span>
              <p>Six things to learn. You can skip any question, or stop at any time.</p>
              <div class="iv-go">
                <button type="button" class="btn" onClick={() => reset(topic)}>Start the interview</button>
                <button type="button" class="btn quiet" onClick={watch}>Watch a sample</button>
              </div>
            </div>
          )}
        </section>

        <section id="iv-answers" class={`iv-answers${drawerShown ? ' open' : ''}`} aria-labelledby="iv-ah" inert={!drawerShown}>
          <header>
            <h3 id="iv-ah" ref={drawerHead} tabIndex={-1}>Your answers so far</h3>
            {!wide ? <button type="button" class="btn quiet iv-close" onClick={closeDrawer}>Close</button> : null}
          </header>
          <ol class="iv-rows">
            {topic.goals.map((g) => {
              const st = s.states[g.id], a = s.answers[g.id];
              return (
                <li class={`row row-${st.status}`}>
                  <p class="row-g">{g.label}<span>{g.priority === 'must_have' ? 'must-have' : 'optional'}</span></p>
                  <p class="row-a">{a.text ?? (a.note ? <em>{a.note}</em> : <em>{statusLabel[st.status]}</em>)}</p>
                  {a.text && st.status === 'partial' ? <p class="row-n">Partly answered. {a.note}</p> : null}
                  {a.evidence.map((e) => (
                    <button type="button" class="row-q" onClick={() => show(e.seq)} disabled={!begun}>
                      <q>{e.quote}</q><span class="sr-only">, show it in the chat</span>
                    </button>
                  ))}
                </li>
              );
            })}
          </ol>
          <footer>
            <button type="button" class={s.ended ? 'btn' : 'btn quiet'} onClick={download} disabled={!s.recapSent}>Download as CSV</button>
            <p>{s.recapSent ? 'The file is made in your browser.' : 'Ready when the interview ends.'}</p>
          </footer>
        </section>
      </div>

      {why && begun ? (
        <section class="iv-pilot" aria-label="The planner">
          <div class="pl-now">
            <h3>The planner</h3>
            <p class="pl-move"><b>{last ? MOVE[last.action.kind] : ''}</b>{target ? `, goal ${target.position}` : ''}{last?.action.finalQuestion ? ', one last question' : ''}</p>
            <p class="pl-reason">{last?.action.reason}</p>
          </div>
          <div class="pl-clock">
            <div class="pl-bar" role="img" aria-label={`${fmt(t)} of ${fmt(TIME_LIMIT_S)} used`}>
              <span class="pl-fill" style={{ transform: `scaleX(${frac})` }} />
              <span class="pl-mark" style={{ left: `${LIMITS.dropNiceToHaveAt * 100}%` }} />
            </div>
            <p class="pl-time"><b>{fmt(t)}</b> of {fmt(TIME_LIMIT_S)}{clock.current.started === null ? '. The clock starts with your first reply.' : ''}</p>
            <button type="button" class="btn quiet" onClick={spend} disabled={!live || sample}>Spend a minute</button>
            <p class="pl-lim">At most {LIMITS.maxProbesPerGoal} follow-ups per goal. Optional goals drop at {fmt(TIME_LIMIT_S * LIMITS.dropNiceToHaveAt)}. It closes at {fmt(TIME_LIMIT_S * LIMITS.hardCloseAt)}.</p>
          </div>
          <ol class="pl-goals" aria-label="Goals">
            {topic.goals.map((g) => {
              const st = s.states[g.id];
              return (
                <li class={`${s.current === g.id && live ? 'cur' : ''}`}>
                  <span class="n">{g.position}</span>
                  <span class="t">{g.text}<small>{g.priority === 'must_have' ? 'Must-have' : 'Optional'}, {st.probeCount} of {LIMITS.maxProbesPerGoal} follow-ups</small></span>
                  <span class={`s s-${st.status}`}>{statusLabel[st.status]}</span>
                </li>
              );
            })}
          </ol>
          <div class="pl-rules">
            <h4>The rules, checked in this order</h4>
            <ol>
              {RULES.map(([n, r]) => <li aria-current={last?.action.rule === n ? 'step' : undefined}>{r}</li>)}
            </ol>
            {last?.action.rule === 0 ? <p>A safety check ended it: three turns in a row changed nothing.</p> : null}
          </div>
        </section>
      ) : null}
      <p class="sr-only" aria-live="polite">{s.ended && done ? 'The interview is over. Your answers are ready.' : ''}</p>
    </div>
  );
}
