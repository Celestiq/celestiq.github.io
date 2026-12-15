/**
 * TypeScript port of validate_grounding() from
 * byteline/app/graph/nodes/visualization_director.py, rule for rule and in the same order.
 * The repo's check is a literal substring test with no numeric normalisation:
 * Python's `in` on str and JS `includes` agree for any well-formed Unicode string.
 * Parity with the Python original is tested on generated cases (see the page notes).
 */

export interface DataPoint {
  label: string;
  value: number | string;
  unit?: string | null;
  series?: string | null;
  /** Exact supporting text from the source. */
  source_value_text: string;
}

export interface Idea {
  id: string;
  short_description: string;
  kind: 'bar' | 'line' | 'table' | 'kpi' | 'quote' | 'timeline' | 'comparison' | 'custom';
  intent: string;
  source_block_ids: string[];
  data: DataPoint[];
  text_payload: string | null;
  builder_brief: string;
}

export interface Block { id: string; page?: number | null; text: string; }

export type DropRule = 'no_source_blocks' | 'unknown_block' | 'datapoint_ungrounded' | 'value_not_stated' | 'quote_not_substring' | 'empty';

export interface Verdict {
  id: string;
  kept: boolean;
  rule: DropRule | null;
  /** The warning the Python validator logs for this drop, verbatim. */
  log: string | null;
  /** Index of the first ungrounded data point, when rule is datapoint_ungrounded. */
  point?: number;
}

const truthy = (s: string | null | undefined) => typeof s === 'string' && s.length > 0;

export function checkIdea(idea: Idea, blocksById: Map<string, Block>): Verdict {
  const drop = (rule: DropRule, log: string, point?: number): Verdict => ({ id: idea.id, kept: false, rule, log: `Dropping ${idea.id}: ${log}`, point });

  if (!idea.source_block_ids || idea.source_block_ids.length === 0) return drop('no_source_blocks', 'no source_block_ids');

  const referenced = idea.source_block_ids.map((bid) => blocksById.get(bid));
  if (referenced.some((b) => b === undefined)) return drop('unknown_block', 'unknown source_block_id');

  const referencedText = (referenced as Block[]).map((b) => b.text).join('\n');

  for (let i = 0; i < idea.data.length; i++) {
    if (!referencedText.includes(idea.data[i].source_value_text)) return drop('datapoint_ungrounded', 'DataPoint not grounded in source text', i);
  }

  if (idea.kind === 'quote' && truthy(idea.text_payload)) {
    if (!referencedText.includes(idea.text_payload as string)) return drop('quote_not_substring', 'quote text_payload not an exact substring');
  }

  if (idea.data.length === 0 && !truthy(idea.text_payload)) return drop('empty', 'no underlying data or text payload');

  return { id: idea.id, kept: true, rule: null, log: null };
}

/** Same contract as the Python function: returns the ideas that survive, in order. */
export function validateGrounding(ideas: Idea[], blocks: Block[]): Idea[] {
  const byId = new Map<string, Block>();
  for (const b of blocks) byId.set(b.id, b); // later duplicates win, as in a Python dict comprehension
  return ideas.filter((idea) => checkIdea(idea, byId).kept);
}

export const blockMap = (blocks: Block[]) => {
  const byId = new Map<string, Block>();
  for (const b of blocks) byId.set(b.id, b);
  return byId;
};

/*
 * Port of numbers_in_text() and value_in_source_text(), added to validate_grounding on the
 * repo's portfolio-demo branch (not yet merged). The check above reads source_value_text and
 * never compares it with `value`, so on the main branch a point can cite "34 percent" and plot 43.
 */
const NUMBER_RE = /(?<![A-Za-z0-9_.])([-−]?)(\d[\d,]*(?:\.\d+)?)/g;
const GROUPED_RE = /^(?:\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})*,\d{3})(?:\.\d+)?$/;
const PERCENT_AFTER_RE = /^[ \t\n\r\f\v]?(?:%|percent\b|per cent\b)/i;
const NUMBER_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
};
const WORD_RE = new RegExp(`\\b(${Object.keys(NUMBER_WORDS).join('|')})\\b`, 'gi');

export function numbersInText(text: string): number[] {
  const found: number[] = [];
  for (const m of text.matchAll(NUMBER_RE)) {
    const sign = m[1];
    const raw = m[2].replace(/,+$/, '');
    const parts = GROUPED_RE.test(raw) ? [raw.replace(/,/g, '')] : raw.split(',').filter(Boolean);
    const end = (m.index ?? 0) + m[0].length;
    parts.forEach((part, i) => {
      let value = Number(part);
      if (!Number.isFinite(value)) return;
      if (sign && i === 0) value = -value;
      found.push(value);
      if (i === parts.length - 1 && PERCENT_AFTER_RE.test(text.slice(end))) found.push(value / 100);
    });
  }
  for (const w of text.matchAll(WORD_RE)) found.push(NUMBER_WORDS[w[1].toLowerCase()]);
  return found;
}

const isClose = (a: number, b: number) => Math.abs(a - b) <= Math.max(1e-9 * Math.max(Math.abs(a), Math.abs(b)), 1e-9);

export function valueInSourceText(point: DataPoint): boolean {
  let value: number;
  if (typeof point.value === 'string') {
    const plain = point.value.replace(/,/g, '').replace(/^ +| +$/g, '');
    if (!/^[+-]?\d+(?:\.\d+)?$/.test(plain)) return true;
    value = Number(plain);
  } else value = point.value;
  if (!Number.isFinite(value)) return false;
  return numbersInText(point.source_value_text).some((n) => isClose(Math.abs(value), Math.abs(n)));
}

/** validate_grounding as it is on the portfolio-demo branch: the literal checks, then the value check. */
export function checkIdeaBranch(idea: Idea, blocksById: Map<string, Block>): Verdict {
  const base = checkIdea(idea, blocksById);
  if (!base.kept && base.rule !== 'quote_not_substring' && base.rule !== 'empty') return base;
  // In Python the value check runs right after the substring loop, before the quote and empty checks.
  const bad = idea.data.findIndex((p) => !valueInSourceText(p));
  if (bad >= 0) return { id: idea.id, kept: false, rule: 'value_not_stated', log: `Dropping ${idea.id}: DataPoint value not stated in its source_value_text`, point: bad };
  return base;
}

export function validateGroundingBranch(ideas: Idea[], blocks: Block[]): Idea[] {
  const byId = blockMap(blocks);
  return ideas.filter((idea) => checkIdeaBranch(idea, byId).kept);
}
