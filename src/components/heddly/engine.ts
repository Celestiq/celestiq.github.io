/**
 * The Heddly planner, ported rule for rule to TypeScript. Pure: no clock, no DOM,
 * no model. The decisions match the Python original (checked on 1,500 generated
 * states); the reason sentences are reworded in plain English for the page.
 */

export type Priority = 'must_have' | 'nice_to_have';
export type Status = 'open' | 'partial' | 'answered' | 'skipped' | 'not_applicable';
export type Confidence = 'high' | 'medium' | 'low' | null;
export type ActionKind = 'open_interview' | 'probe' | 'clarify' | 'move_to_next_goal' | 'recap' | 'close';

export interface Goal { id: string; position: number; priority: Priority; text: string }
export interface GoalState {
  status: Status;
  confidence: Confidence;
  probeCount: number;
  askedCount: number;
  dropped: boolean;
}
export interface Limits { maxProbesPerGoal: number; dropNiceToHaveAt: number; hardCloseAt: number }
export interface PlannerState {
  goals: Goal[];
  states: Record<string, GoalState>;
  elapsedFraction: number;
  limits: Limits;
  currentGoalId: string | null;
  stopRequested: boolean;
  recapSent: boolean;
  recapConfirmed: boolean;
  hasBotMessage: boolean;
  lastAnswerVague: boolean;
  lastAnswerDontKnow: boolean;
}
export interface Action {
  kind: ActionKind;
  reason: string;
  target: string | null;
  dropped: string[];
  rule: number;
  finalQuestion: boolean;
}

/** The engine block of the product's config file. */
export const LIMITS: Limits = { maxProbesPerGoal: 2, dropNiceToHaveAt: 0.8, hardCloseAt: 1.0 };

export const initialState = (): GoalState => ({ status: 'open', confidence: null, probeCount: 0, askedCount: 0, dropped: false });

// Python's \w and \b are Unicode-aware; these classes reproduce them.
const W = '[\\p{L}\\p{N}_]';

const HEDGES = ['maybe', 'probably', 'i guess', 'i think', 'sort of', 'kind of', 'kinda', 'sometimes', 'a bit',
  'somewhat', 'or something', 'i suppose', 'more or less', 'not really sure'];
const EMPTY = ['yeah', 'yes', 'no', 'nope', 'ok', 'okay', 'sure', 'fine', 'meh', 'it was fine', 'it was ok',
  'it was okay', 'nothing really', 'not much', 'the usual', 'same as always', 'it depends'];
const MIN_WORDS = 6;

const PY_WS = /^[\s\u001c-\u001f\u0085]+|[\s\u001c-\u001f\u0085]+$/g;
const pyStrip = (s: string) => s.replace(PY_WS, '');
function stripChars(s: string, chars: string): string {
  let a = 0, b = s.length;
  while (a < b && chars.includes(s[a])) a++;
  while (b > a && chars.includes(s[b - 1])) b--;
  return s.slice(a, b);
}

const WORDS = new RegExp(`(?:${W}|['’])+`, 'gu');
const DIGIT = /\p{Nd}/u;
const DAY = new RegExp(`(?<!${W})(monday|tuesday|wednesday|thursday|friday|saturday|sunday)(?!${W})`, 'u');
const UNIT = new RegExp(`(?<!${W})(week|month|year|day|hour|minute|morning|evening)s?(?!${W})`, 'u');
const NAME = new RegExp(`(?<!${W})[A-Z][a-z]{2,}(?!${W})`, 'u');

/** Would a person reading this answer know what happened? */
export function isVagueText(text: string): boolean {
  const body = pyStrip(text ?? '');
  if (!body) return true;
  const lowered = stripChars(body.toLowerCase(), ' .!?,');
  if (EMPTY.includes(lowered)) return true;
  const words = body.match(WORDS) ?? [];
  const hasDetail = DIGIT.test(body) || DAY.test(lowered) || UNIT.test(lowered) || NAME.test([...body].slice(1).join(''));
  if (words.length < MIN_WORDS && !hasDetail) return true;
  const hedged = HEDGES.some((h) => lowered.includes(h));
  return hedged && !hasDetail && words.length < 25;
}

/** The extractor's verdict wins when it has one; the text heuristic covers the rest. */
export function assessVagueness(text: string, state?: GoalState | null): boolean {
  if (state) {
    if (state.status === 'partial') return true;
    if (state.status === 'answered') return state.confidence === 'low';
    if (state.status === 'skipped' || state.status === 'not_applicable') return false;
  }
  return isVagueText(text);
}

const isOpen = (s: GoalState) => !s.dropped && (s.status === 'open' || s.status === 'partial');
const rank = (g: Goal) => (g.priority === 'must_have' ? 0 : 1);
export const isExhausted = (s: GoalState, l: Limits) => s.askedCount >= 1 + l.maxProbesPerGoal;
const stateFor = (st: PlannerState, g: Goal) => st.states[g.id] ?? initialState();

function openGoals(st: PlannerState, exclude: string[] = [], onlyUnasked = false): Goal[] {
  let c = st.goals.filter((g) => !exclude.includes(g.id) && isOpen(stateFor(st, g)) && !isExhausted(stateFor(st, g), st.limits));
  if (onlyUnasked) c = c.filter((g) => stateFor(st, g).askedCount === 0);
  return c;
}

function cmpKeys(a: number[], b: number[]): number {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/** Nearest to the current topic in authored order, then must-have first. Stable, like Python's sort. */
function nearest(goals: Goal[], current: Goal | null, asked?: Record<string, number>): Goal | null {
  if (!goals.length) return null;
  const key = current === null
    ? (g: Goal) => [g.position, rank(g)]
    : (g: Goal) => [asked?.[g.id] ? 1 : 0, Math.abs(g.position - current.position), rank(g), g.position];
  return goals.map((g, i) => ({ g, k: key(g), i })).sort((a, b) => cmpKeys(a.k, b.k) || a.i - b.i)[0].g;
}

const askedCounts = (st: PlannerState) => Object.fromEntries(st.goals.map((g) => [g.id, stateFor(st, g).askedCount]));
const pct = (f: number) => Math.trunc(f * 100);

const act = (kind: ActionKind, reason: string, rule: number, extra: Partial<Action> = {}): Action =>
  ({ kind, reason, rule, target: null, dropped: [], finalQuestion: false, ...extra });

/** Exactly one action per turn. */
export function plan(st: PlannerState): Action {
  const l = st.limits;
  const current = st.goals.find((g) => g.id === st.currentGoalId) ?? null;

  if (st.stopRequested) return act('close', 'The person asked to stop, so the interview ends here.', 1);
  if (st.recapConfirmed) return act('close', 'The person confirmed the summary, so there is nothing left to ask.', 6);
  if (st.recapSent) return act('close', 'The summary is already on screen, so the interview closes.', 6);

  if (st.elapsedFraction >= l.hardCloseAt) {
    const must = openGoals(st, [], true).filter((g) => g.priority === 'must_have');
    const t = nearest(must, current, askedCounts(st));
    if (t) return act('close', 'The time is up. The rules allow one last question on an open must-have goal.', 1, { target: t.id, finalQuestion: true });
    return act('close', 'The time is up, so the interview closes.', 1);
  }

  if (!st.hasBotMessage) {
    const t = nearest(openGoals(st, [], true), null);
    if (!t) return act('recap', 'No goal is open, so the interview goes straight to the summary.', 6);
    return act('open_interview', 'The interview is starting, so it asks about the first goal on the list.', 4, { target: t.id });
  }

  if (current && st.lastAnswerVague && !st.lastAnswerDontKnow) {
    const cs = stateFor(st, current);
    if (isOpen(cs) && current.priority === 'must_have' && cs.probeCount < l.maxProbesPerGoal && !isExhausted(cs, l)) {
      const spent = cs.probeCount;
      const txt = spent === 0 ? 'it has asked no follow-up yet' : `it has asked ${spent} of ${l.maxProbesPerGoal} follow-ups`;
      return act('probe', `The last answer had no detail on a must-have goal, and ${txt}.`, 2, { target: current.id });
    }
  }

  const partials = st.goals.filter((g) => {
    const s = stateFor(st, g);
    return s.status === 'partial' && !s.dropped && !isExhausted(s, l);
  });
  if (partials.length) {
    const t = current && partials.includes(current) ? current : nearest(partials, current, askedCounts(st));
    if (t && (stateFor(st, t).probeCount < l.maxProbesPerGoal || t !== current)) {
      return act('clarify', `Goal ${t.position} is partly answered, so it asks for the missing fact.`, 3, { target: t.id });
    }
  }

  let dropped: string[] = [];
  if (st.elapsedFraction >= l.dropNiceToHaveAt) {
    dropped = st.goals.filter((g) => g.priority === 'nice_to_have' && isOpen(stateFor(st, g)) && stateFor(st, g).askedCount === 0).map((g) => g.id);
  }

  const t = nearest(openGoals(st, dropped, true), current, askedCounts(st));
  if (t) {
    const reason = dropped.length
      ? `${pct(l.dropNiceToHaveAt)}% of the time is spent, so it drops the optional goals and moves to goal ${t.position}.`
      : `Goal ${t.position} is still open, and it is the nearest one to the last topic.`;
    return act('move_to_next_goal', reason, 4, { target: t.id, dropped });
  }

  const reason = dropped.length
    ? `The must-have goals are settled and time is short, so it reads back the answers.`
    : 'Each goal is answered or skipped, so it reads back what it wrote down.';
  return act('recap', reason, 6, { dropped });
}

// Input screening: the two guardrails this demo needs, with the product's phrase lists.

const STOP = ['stop the interview', 'stop asking', 'i want to stop', "i'd like to stop", 'i want out', 'let me out',
  'no more questions', "i'm done", 'im done', "that's enough", 'thats enough', 'end this', 'end the chat',
  'leave me alone', 'i quit', "i can't do this", 'i cant do this', 'i cannot do this', 'can we stop',
  'i would like to stop', 'i am done', 'end the interview', 'some other time'];
const DONT_KNOW = ["i don't know", 'i dont know', "don't know", 'dont know', 'no idea', 'not sure', 'dunno',
  "can't remember", 'cant remember', "don't remember", 'no clue', 'hard to say', 'rather not say',
  'prefer not to say', "i'd rather not", 'would rather not', "don't want to tell", 'dont want to tell',
  "don't want to say", 'dont want to say', "don't want to share", 'dont want to share', 'prefer not to share', 'not telling'];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const markers = (list: string[]) =>
  new RegExp(`(?<![\\p{L}\\p{N}_'])(?:${list.map((m) => esc(m).replace(/ /g, '\\s+')).join('|')})(?![\\p{L}\\p{N}_'])`, 'iu');
const STOP_RE = markers(STOP);
const DK_RE = markers(DONT_KNOW);

export const detectStop = (text: string) => !!text && STOP_RE.test(text);
export function detectDontKnow(text: string): boolean {
  const s = (text ?? '').trim().toLowerCase().replace(/[.!]+$/, '');
  if (['no', 'nope', 'n/a', 'na', '-', 'skip'].includes(s)) return true;
  return !!text && DK_RE.test(text);
}
