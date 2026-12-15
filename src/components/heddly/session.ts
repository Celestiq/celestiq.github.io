/**
 * One interview turn, in the product's order: screen the reply, store it, let the
 * extractor update the goals, let the planner choose, let the interviewer speak.
 * The planner and the turn bookkeeping are ported; the extractor and the
 * interviewer are scripted stand-ins for the two model calls.
 */
import {
  LIMITS, assessVagueness, detectDontKnow, detectStop, initialState, isVagueText, plan,
  type Action, type Confidence, type GoalState, type Status,
} from './engine.ts';
import { ACKS, MOVES, CLOSES, DONE_LINE, FINAL_LEADS, NO_PROGRESS, SKIP_ACKS, STOP_CLOSE, type Topic, type TopicGoal } from './topics.ts';

export const TIME_LIMIT_S = 5 * 60; // the shortest limit the product offers
const NO_PROGRESS_LIMIT = 3;

export interface Evidence { seq: number; start: number; end: number; quote: string }
export interface Answer { text: string | null; toThem: string | null; confidence: Confidence; evidence: Evidence[]; note: string | null }
export interface Msg { seq: number; role: 'bot' | 'user'; text: string; skipped?: boolean }
export interface Decision {
  seq: number; // the bot message it produced
  action: Action;
  elapsed: number;
  note?: string;
}
export interface Session {
  topic: Topic;
  msgs: Msg[];
  states: Record<string, GoalState>;
  answers: Record<string, Answer>;
  current: string | null;
  stopRequested: boolean;
  recapSent: boolean;
  recapConfirmed: boolean;
  finalAsked: boolean;
  ended: boolean;
  noProgress: number;
  recap: string[];
  /** The bot message the recap belongs under. */
  recapSeq: number;
  log: Decision[];
  used: string[];
  /** Seconds on the interview clock. Starts with the first reply. */
  elapsed: number;
  clockSkips: number;
}

const blankAnswer = (): Answer => ({ text: null, toThem: null, confidence: null, evidence: [], note: null });

export function start(topic: Topic): Session {
  const s: Session = {
    topic, msgs: [], states: {}, answers: {}, current: null, stopRequested: false, recapSent: false,
    recapConfirmed: false, finalAsked: false, ended: false, noProgress: 0, recap: [], recapSeq: 0, log: [], used: [],
    elapsed: 0, clockSkips: 0,
  };
  for (const g of topic.goals) { s.states[g.id] = initialState(); s.answers[g.id] = blankAnswer(); }
  const a = sideEffects(s, runPlanner(s, false, false));
  // The greeting is its own message, so the page can show the question on its own, large.
  s.msgs.push({ seq: 1, role: 'bot', text: topic.hello });
  say(s, pick(s, goalOf(s, a.target!).ask), a);
  return s;
}

const goalOf = (s: Session, id: string) => s.topic.goals.find((g) => g.id === id)!;

/** Deterministic variant choice that never repeats a line within one run. */
function pick(s: Session, options: string[]): string {
  const seed = s.msgs.length * 7 + s.used.length * 3;
  for (let i = 0; i < options.length; i++) {
    const o = options[(seed + i) % options.length];
    if (!s.used.includes(o)) { s.used.push(o); return o; }
  }
  return '';
}

function say(s: Session, text: string, action: Action, note?: string) {
  const seq = s.msgs.length + 1;
  s.msgs.push({ seq, role: 'bot', text: text.trim() });
  s.log.push({ seq, action, elapsed: s.elapsed, note });
}

function runPlanner(s: Session, vague: boolean, dontKnow: boolean): Action {
  return plan({
    goals: s.topic.goals.map(({ id, position, priority, text }) => ({ id, position, priority, text })),
    states: s.states,
    elapsedFraction: s.elapsed / TIME_LIMIT_S,
    limits: LIMITS,
    currentGoalId: s.current,
    stopRequested: s.stopRequested,
    recapSent: s.recapSent,
    recapConfirmed: s.recapConfirmed,
    hasBotMessage: s.msgs.some((m) => m.role === 'bot'),
    lastAnswerVague: vague,
    lastAnswerDontKnow: dontKnow,
  });
}

// ---- the stand-in extractor -------------------------------------------------

interface Sentence { start: number; end: number; text: string }
function sentences(text: string): Sentence[] {
  const out: Sentence[] = [];
  const re = /[^.!?]+[.!?]*/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const lead = m[0].length - m[0].trimStart().length;
    const body = m[0].trim();
    if (body) out.push({ start: m.index + lead, end: m.index + lead + body.length, text: body });
  }
  return out;
}

/** Offsets are checked against the message, never trusted: no exact match, no evidence. */
export function verifiedSpan(msg: Msg, start: number, end: number): Evidence | null {
  const quote = msg.text.slice(start, end);
  if (!quote.trim() || msg.text.slice(start, end) !== quote) return null;
  return { seq: msg.seq, start, end, quote };
}

const PRONOUNS: [RegExp, string][] = [
  [/\bI'm\b/g, "they're"], [/\bI've\b/g, "they've"], [/\bI'd\b/g, "they'd"], [/\bI was\b/g, 'they were'], [/\bI\b/g, 'they'],
  [/\bme\b/gi, 'them'], [/\bmyself\b/gi, 'themselves'], [/\bmy\b/gi, 'their'], [/\bmine\b/gi, 'theirs'],
  [/\bwe're\b/gi, "they're"], [/\bwe've\b/gi, "they've"], [/\bwe\b/gi, 'they'], [/\bus\b/gi, 'them'], [/\bour\b/gi, 'their'],
  [/\bours\b/gi, 'theirs'],
];
function thirdPerson(quote: string): string {
  let t = quote.trim();
  for (const [re, rep] of PRONOUNS) t = t.replace(re, rep);
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > 140 ? `${t.slice(0, 137).replace(/\s+\S*$/, '')}…` : t;
}
const TO_YOU: [RegExp, string][] = [
  [/\bI'm\b/g, "you're"], [/\bI've\b/g, "you've"], [/\bI'd\b/g, "you'd"], [/\bI was\b/g, 'you were'], [/\bI\b/g, 'you'],
  [/\bme\b/gi, 'you'], [/\bmyself\b/gi, 'yourself'], [/\bmy\b/gi, 'your'], [/\bmine\b/gi, 'yours'],
  [/\bwe're\b/gi, "you're"], [/\bwe've\b/gi, "you've"], [/\bwe\b/gi, 'you'], [/\bus\b/gi, 'you'], [/\bour\b/gi, 'your'],
];
/** The recap speaks to the interviewee, so it is turned from their words, not from the summary. */
function secondPerson(quote: string): string {
  let t = quote.trim();
  for (const [re, rep] of TO_YOU) t = t.replace(re, rep);
  t = t.charAt(0).toUpperCase() + t.slice(1);
  return t.length > 140 ? `${t.slice(0, 137).replace(/\s+\S*$/, '')}…` : t;
}

const HEDGED = /\b(maybe|probably|i guess|i think|sort of|kind of|kinda|i suppose|more or less|not really sure)\b/i;

function needsMet(goal: TopicGoal, text: string) {
  return (goal.needs ?? []).filter((n) => n.re.test(text)).map((n) => n.key);
}

/** Record one goal from a run of sentences, or refuse if there is no quote. */
function record(s: Session, goal: TopicGoal, msg: Msg, run: Sentence[], confidence: Confidence): boolean {
  if (!run.length) return false;
  const span = verifiedSpan(msg, run[0].start, run[run.length - 1].end);
  if (!span) return false;
  const a = s.answers[goal.id];
  const st = s.states[goal.id];
  const evidence = [...a.evidence, span];
  const allText = evidence.map((e) => e.quote).join(' ');
  const needs = goal.needs ?? [];
  const met = needsMet(goal, allText);
  const status: Status = needs.length && met.length < needs.length ? 'partial' : 'answered';
  // The live pass never walks an answer back.
  if (st.status === 'answered' && status !== 'answered') return false;
  if (st.status === 'skipped' || st.status === 'not_applicable') return false;
  st.status = status;
  st.confidence = confidence;
  a.evidence = evidence;
  a.confidence = confidence;
  a.text = thirdPerson(evidence.map((e) => e.quote).join(' '));
  a.toThem = secondPerson(evidence.map((e) => e.quote).join(' '));
  a.note = status === 'partial'
    ? `Still needs: ${needs.filter((n) => !met.includes(n.key)).map((n) => n.key).join(', ')}.`
    : null;
  return true;
}

function extract(s: Session, msg: Msg) {
  const text = msg.text;
  const parts = sentences(text);
  const open = (id: string) => s.states[id].status === 'open' || s.states[id].status === 'partial';
  const claimed = new Set<number>();

  // Statements that settle another goal, wherever they turn up.
  for (const g of s.topic.goals) {
    if (g.id === s.current || !g.cue || !open(g.id)) continue;
    const hits = parts.filter((p) => g.cue!.test(p.text));
    if (!hits.length) continue;
    const idx = parts.indexOf(hits[0]);
    if (record(s, g, msg, [hits[0]], 'medium')) claimed.add(idx);
  }

  const cur = s.current ? goalOf(s, s.current) : null;
  if (!cur || !open(cur.id)) return;
  const concrete = !isVagueText(text) || !!cur.cue?.test(text) || needsMet(cur, text).length > 0;
  if (!concrete) return;
  // The first unbroken run of sentences that no other goal claimed.
  const run: Sentence[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (claimed.has(i)) { if (run.length) break; continue; }
    run.push(parts[i]);
  }
  const quoteText = run.map((p) => p.text).join(' ');
  if (run.length && isVagueText(quoteText) && !cur.cue?.test(quoteText) && !needsMet(cur, quoteText).length) return;
  const detail = /\d/.test(text) || /\b[A-Z][a-z]{2,}\b/.test(text.slice(1)) || needsMet(cur, text).length > 0;
  const conf: Confidence = HEDGED.test(quoteText) && !detail ? 'low' : detail && quoteText.length > 40 ? 'high' : 'medium';
  record(s, cur, msg, run, conf);
}

// ---- the turn ---------------------------------------------------------------

function fingerprint(s: Session) {
  return s.topic.goals.map((g) => `${s.states[g.id].status}:${s.answers[g.id].evidence.length}:${s.states[g.id].probeCount}`).join('|');
}

function recordSkip(s: Session, summary: string) {
  if (!s.current) return;
  const st = s.states[s.current];
  if (st.status !== 'open') return;
  st.status = 'skipped';
  st.confidence = null;
  s.answers[s.current].note = summary;
}

function sideEffects(s: Session, action: Action): Action {
  if (action.finalQuestion) {
    if (s.finalAsked) {
      action = { kind: 'close', reason: 'The last question was already asked, so the interview closes.', target: null, dropped: [], rule: 1, finalQuestion: false };
    } else s.finalAsked = true;
  }
  for (const id of action.dropped) {
    const st = s.states[id];
    if (!st.dropped && (st.status === 'open' || st.status === 'partial')) {
      st.dropped = true;
      st.status = 'not_applicable';
      s.answers[id].note = 'Not asked. The time ran out.';
    }
  }
  if (action.target) {
    s.current = action.target;
    const st = s.states[action.target];
    if (action.kind === 'probe') st.probeCount += 1;
    if (['open_interview', 'move_to_next_goal', 'clarify', 'probe'].includes(action.kind)) st.askedCount += 1;
  }
  return action;
}

function buildRecap(s: Session): string[] {
  const out: string[] = [];
  let declined = 0;
  for (const g of s.topic.goals) {
    const st = s.states[g.id];
    const a = s.answers[g.id];
    if ((st.status === 'answered' || st.status === 'partial') && a.toThem) out.push(a.toThem);
    else if (st.status === 'skipped') declined++;
  }
  if (declined) {
    out.push(out.length
      ? declined === 1 ? 'You skipped one question, and that is fine.' : `You skipped ${declined} questions, and that is fine.`
      : 'You skipped the questions, so I wrote nothing down.');
  }
  return out;
}

function compose(s: Session, action: Action, lastUser: Msg, dontKnow: boolean, moved: boolean): string {
  const g = action.target ? goalOf(s, action.target) : null;
  const ack = dontKnow ? pick(s, SKIP_ACKS) : moved ? pick(s, ACKS) : pick(s, MOVES);
  if (action.kind === 'probe' && g) {
    const st = s.states[g.id];
    const missing = st.status === 'partial' ? (g.needs ?? []).find((n) => !n.re.test(s.answers[g.id].evidence.map((e) => e.quote).join(' '))) : null;
    if (missing) return `${pick(s, ['Thanks.', 'Got it.', 'Okay.'])} ${pick(s, missing.ask)}`;
    const short = lastUser.text.trim().replace(/[.!]+$/, '');
    const echo = st.probeCount === 1 && short && short.split(/\s+/).length <= 5 ? `You said "${short.toLowerCase()}". ` : '';
    return `${echo}${pick(s, g.probe)}`;
  }
  if (action.kind === 'clarify' && g) {
    const missing = (g.needs ?? []).find((n) => !n.re.test(s.answers[g.id].evidence.map((e) => e.quote).join(' ')));
    return `${ack} ${missing ? pick(s, missing.ask) : pick(s, g.probe)}`;
  }
  if (action.kind === 'move_to_next_goal' && g) return `${ack} ${pick(s, g.ask)}`;
  if (action.kind === 'close' && action.finalQuestion && g) { const q = pick(s, g.ask); return `${pick(s, FINAL_LEADS)} ${q.charAt(0).toLowerCase()}${q.slice(1)}`; }
  if (s.stopRequested) return STOP_CLOSE;
  return `${dontKnow ? ack : ''} ${pick(s, CLOSES)}`;
}

export interface TurnInput { text: string; skipped?: boolean }

/** Run one turn. Mutates the session. */
export function turn(s: Session, input: TurnInput) {
  if (s.ended || s.recapSent) return;
  const skipped = !!input.skipped;
  const text = skipped ? '' : input.text.trim().slice(0, 2000);
  // The chat's "Stop here" reply carries the value "stop"; typed phrases go through the product's list.
  const stop = !skipped && (detectStop(text) || /^\s*stop( here)?[.!]?\s*$/i.test(text));
  const dontKnow = skipped || detectDontKnow(text);

  const user: Msg = { seq: s.msgs.length + 1, role: 'user', text, skipped };
  s.msgs.push(user);
  if (stop) s.stopRequested = true;

  const before = fingerprint(s);
  if (!skipped && text) extract(s, user);
  if (skipped) recordSkip(s, 'They skipped this question.');
  if (dontKnow && !skipped) recordSkip(s, 'They did not know, or chose to keep it private.');

  const moved = fingerprint(s) !== before;
  s.noProgress = moved ? 0 : s.noProgress + 1;
  const reachable = s.topic.goals.some((g) => {
    const st = s.states[g.id];
    return !st.dropped && (st.status === 'open' || st.status === 'partial') && st.probeCount < LIMITS.maxProbesPerGoal;
  });
  if (!s.stopRequested && s.noProgress >= NO_PROGRESS_LIMIT && !reachable) {
    const a: Action = { kind: 'close', reason: `Nothing changed for ${NO_PROGRESS_LIMIT} turns, and no follow-up can reach the open goals, so it ends.`, target: null, dropped: [], rule: 0, finalQuestion: false };
    say(s, NO_PROGRESS, a, 'Turn guard');
    s.ended = true;
    return;
  }

  const vague = skipped ? false : assessVagueness(text, s.current ? s.states[s.current] : null);
  let action = runPlanner(s, vague, dontKnow);
  action = sideEffects(s, action);
  say(s, compose(s, action, user, dontKnow, moved), action);

  if ((action.kind === 'recap' || action.kind === 'close') && !action.finalQuestion) {
    s.recap = buildRecap(s);
    s.recapSeq = s.msgs.length;
    s.recapSent = true;
  }
}

/** The interviewee tapped "That is right". */
export function confirm(s: Session) {
  if (!s.recapSent || s.ended) return;
  s.recapConfirmed = true;
  const a = runPlanner(s, false, false);
  s.msgs.push({ seq: s.msgs.length + 1, role: 'user', text: 'That is right.' });
  say(s, DONE_LINE, a);
  s.ended = true;
}

export function typingDelay(lastUserText: string) {
  return Math.min(1500, 600 + Math.min(600, lastUserText.length * 3));
}

export const statusLabel: Record<Status, string> = {
  open: 'Not answered', partial: 'Partly answered', answered: 'Answered', skipped: 'Skipped', not_applicable: 'Dropped',
};

/** The finished record as CSV, built in the browser. */
export function toCsv(s: Session): string {
  const q = (v: string | number | null) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [['goal', 'priority', 'status', 'answer', 'confidence', 'quote', 'message', 'start', 'end', 'probes']];
  for (const g of s.topic.goals) {
    const st = s.states[g.id];
    const a = s.answers[g.id];
    const ev = a.evidence.length ? a.evidence : [null];
    for (const e of ev) {
      rows.push([g.text, g.priority.replace(/_/g, '-'), statusLabel[st.status], a.text ?? a.note ?? '', a.confidence ?? '', e?.quote ?? '', e ? String(e.seq) : '', e ? String(e.start) : '', e ? String(e.end) : '', String(st.probeCount)]);
    }
  }
  return rows.map((r) => r.map(q).join(',')).join('\r\n');
}
