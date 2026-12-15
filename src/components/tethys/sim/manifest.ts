/**
 * A small, purpose-built reader for the subset of YAML a Tethys manifest uses, and a
 * validator that follows the real manifest rules and wording for the keys shown here.
 * It is a port of the behaviour for the demo, not the real validator.
 */

export type Scalar = { k: 'scalar'; line: number; raw: string; tag: 'int' | 'float' | 'bool' | 'null' | 'str'; v: unknown };
export type MapNode = { k: 'map'; line: number; entries: { key: string; line: number; node: Node }[] };
export type ListNode = { k: 'list'; line: number; items: Node[] };
export type Node = Scalar | MapNode | ListNode;

export interface Arg { type: string; minimum?: number; maximum?: number; unit?: string; title?: string }
export interface Action {
  title?: string;
  input: { properties: Record<string, Arg>; required: string[] };
  labels: string[];
  expect: { values: Record<string, { arg?: string; value?: unknown }>; within: number } | null;
  delivery: { offline: 'queue' | 'reject'; ttl?: number | null; maxTtl?: number | null };
}
export interface Prop { type: string; readOnly: boolean; default?: unknown; minimum?: number; maximum?: number; unit?: string; observable?: boolean; title?: string }
export interface Manifest { product: string; properties: Record<string, Prop>; actions: Record<string, Action> }

export const FILE = 'tethys.yaml';

export const DEFAULT_YAML = `tethys: 1
product: desk-demo
properties:
  led:
    type: boolean
    default: false
    readOnly: false        # settable
  servo_angle:
    type: integer
    minimum: 0
    maximum: 180
    readOnly: true
    observable: true
actions:
  servo_set_angle:
    input:
      type: object
      properties:
        angle: {type: integer, minimum: 0, maximum: 180}
      required: [angle]
    tethys:expect:
      servo_angle: angle
    tethys:delivery:
      offline: queue
      ttl: 30
  servo_sweep:
    input:
      type: object
      properties:
        from: {type: integer, minimum: 0, maximum: 180}
        to: {type: integer, minimum: 0, maximum: 180}
        seconds: {type: integer, minimum: 1, maximum: 10}
      required: [from, to]
    tethys:labels: [physical]
    tethys:expect:
      servo_angle: to
      within: 15
    tethys:delivery:
      offline: queue
      ttl: 30
`;

class YamlError extends Error {
  line: number;
  constructor(line: number, msg: string) { super(msg); this.line = line; }
}

function scalar(raw: string, line: number): Scalar {
  const t = raw.trim();
  if (t === '' || t === '~' || t === 'null') return { k: 'scalar', line, raw: t, tag: 'null', v: null };
  if (t === 'true' || t === 'false') return { k: 'scalar', line, raw: t, tag: 'bool', v: t === 'true' };
  if (/^-?(0|[1-9][0-9]*)$/.test(t)) return { k: 'scalar', line, raw: t, tag: 'int', v: Number(t) };
  if (/^-?(0|[1-9][0-9]*)\.[0-9]+$/.test(t)) return { k: 'scalar', line, raw: t, tag: 'float', v: Number(t) };
  const q = t.match(/^(["'])(.*)\1$/);
  if (q) return { k: 'scalar', line, raw: t, tag: 'str', v: q[2] };
  return { k: 'scalar', line, raw: t, tag: 'str', v: t };
}

function splitFlow(body: string, line: number): string[] {
  const out: string[] = [];
  let depth = 0, cur = '';
  for (const ch of body) {
    if (ch === '{' || ch === '[') depth++;
    if (ch === '}' || ch === ']') depth--;
    if (ch === ',' && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (depth !== 0) throw new YamlError(line, 'a [ or { is not closed on this line');
  if (cur.trim() !== '') out.push(cur);
  return out;
}

function flow(raw: string, line: number): Node {
  const t = raw.trim();
  if (t.startsWith('[')) {
    if (!t.endsWith(']')) throw new YamlError(line, 'a [ is not closed on this line');
    return { k: 'list', line, items: splitFlow(t.slice(1, -1), line).map((s) => flow(s, line)) };
  }
  if (t.startsWith('{')) {
    if (!t.endsWith('}')) throw new YamlError(line, 'a { is not closed on this line');
    const entries = splitFlow(t.slice(1, -1), line).map((part) => {
      const i = part.search(/:(\s|$)/);
      if (i < 0) throw new YamlError(line, `'${part.trim()}' needs a colon (key: value)`);
      return { key: part.slice(0, i).trim(), line, node: flow(part.slice(i + 1), line) };
    });
    return { k: 'map', line, entries };
  }
  return scalar(t, line);
}

interface Line { n: number; indent: number; text: string }

function stripComment(s: string): string {
  let quote = '';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote) { if (c === quote) quote = ''; continue; }
    if (c === '"' || c === "'") quote = c;
    else if (c === '#' && (i === 0 || s[i - 1] === ' ')) return s.slice(0, i);
  }
  return s;
}

export function parseYaml(text: string): Node {
  const lines: Line[] = [];
  text.split('\n').forEach((rawLine, i) => {
    if (/^\t| \t/.test(rawLine.match(/^\s*/)![0])) throw new YamlError(i + 1, 'tabs are not allowed for indentation; use spaces');
    const body = stripComment(rawLine).replace(/\s+$/, '');
    if (body.trim() === '') return;
    lines.push({ n: i + 1, indent: body.length - body.trimStart().length, text: body.trim() });
  });
  if (!lines.length) throw new YamlError(1, 'the file is empty');
  let i = 0;

  function block(indent: number): Node {
    const first = lines[i];
    if (first.text.startsWith('- ') || first.text === '-') {
      const items: Node[] = [];
      while (i < lines.length && lines[i].indent === indent && lines[i].text.startsWith('-')) {
        const rest = lines[i].text.slice(1).trim();
        const n = lines[i].n;
        i++;
        items.push(rest ? flow(rest, n) : (i < lines.length && lines[i].indent > indent ? block(lines[i].indent) : scalar('', n)));
      }
      return { k: 'list', line: first.n, items };
    }
    const entries: MapNode['entries'] = [];
    while (i < lines.length && lines[i].indent >= indent) {
      const l = lines[i];
      if (l.indent > indent) throw new YamlError(l.n, 'this line is indented further than the line above allows');
      const m = l.text.match(/^((?:[^:\s{}[\]]|:(?!\s|$))+):(?:\s+(.*))?$/);
      if (!m) throw new YamlError(l.n, l.text.startsWith('-') ? 'a list item where a key was expected' : `'${l.text}' needs a colon (key: value)`);
      i++;
      const key = m[1].trim(), rest = (m[2] ?? '').trim();
      let node: Node;
      if (rest) node = flow(rest, l.n);
      else if (i < lines.length && lines[i].indent > indent) node = block(lines[i].indent);
      else node = scalar('', l.n);
      entries.push({ key, line: l.n, node });
    }
    return { k: 'map', line: first.n, entries };
  }
  const root = block(lines[0].indent);
  if (i < lines.length) throw new YamlError(lines[i].n, 'this line is indented less than the start of the file');
  return root;
}

// ---- validation -------------------------------------------------------------------

const NAME_RE = /^[a-z][a-z0-9_]{0,31}$/;
const LABEL_RE = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const TYPES = ['boolean', 'integer', 'number', 'string'];
const TOP_KEYS = ['tethys', 'product', 'title', 'description', 'properties', 'events', 'actions'];
const PROPERTY_KEYS = ['title', 'description', 'type', 'readOnly', 'default', 'unit', 'minimum', 'maximum', 'observable', 'tethys:telemetry'];
const ACTION_KEYS = ['title', 'description', 'input', 'tethys:labels', 'tethys:expect', 'tethys:delivery'];
const INPUT_KEYS = ['type', 'properties', 'required'];
const ARGUMENT_KEYS = ['title', 'description', 'type', 'unit', 'minimum', 'maximum'];
const DELIVERY_KEYS = ['offline', 'ttl', 'maxTtl'];

export interface Problem { line: number; text: string }

function close(key: string, allowed: string[]): string | undefined {
  // A tiny stand-in for difflib's close match: same letters mostly in the same order.
  let best: string | undefined, score = 0;
  for (const a of allowed) {
    let s = 0;
    for (let j = 0; j < Math.min(a.length, key.length); j++) if (a[j] === key[j]) s++;
    const r = (2 * s) / (a.length + key.length);
    if (r > score) { score = r; best = a; }
  }
  return score >= 0.6 ? best : undefined;
}

export function validate(text: string): { manifest: Manifest | null; problems: Problem[] } {
  const problems: Problem[] = [];
  const fail = (line: number, where: string, msg: string) =>
    problems.push({ line, text: `${FILE}:${line}: ${where ? where + ': ' : ''}${msg}` });

  let root: Node;
  try { root = parseYaml(text); } catch (e) {
    if (e instanceof YamlError) { fail(e.line, '', e.message); return { manifest: null, problems }; }
    throw e;
  }

  const entries = (node: Node, where: string, allowed: string[] | null) => {
    const out: Record<string, { line: number; node: Node }> = {};
    if (node.k === 'scalar' && node.tag === 'null') return out;
    if (node.k !== 'map') { fail(node.line, where, 'should be a map of keys, not a single value or a list'); return out; }
    for (const e of node.entries) {
      const here = where ? `${where}.${e.key}` : e.key;
      if (out[e.key]) { fail(e.line, here, `'${e.key}' appears twice (first on line ${out[e.key].line}); YAML would silently keep the last one`); continue; }
      if (allowed && !allowed.includes(e.key)) {
        const hint = close(e.key, allowed);
        fail(e.line, here, `unknown key '${e.key}'` + (hint ? `; did you mean '${hint}'?` : `; allowed here: ${allowed.join(', ')}`));
        continue;
      }
      out[e.key] = { line: e.line, node: e.node };
    }
    return out;
  };
  const int = (node: Node, where: string): number | null => {
    if (node.k === 'scalar' && node.tag === 'int') return node.v as number;
    if (node.k === 'scalar' && node.tag === 'float') { fail(node.line, where, `'${node.raw}' isn't a whole number`); return null; }
    fail(node.line, where, `should be a whole number, but YAML reads it as ${node.k === 'scalar' ? (node.tag === 'str' ? 'text' : node.tag === 'bool' ? 'true/false' : 'empty') : 'a ' + node.k}`);
    return null;
  };
  const text_ = (node: Node, where: string): string | null => {
    if (node.k === 'scalar' && node.tag === 'str') return node.v as string;
    fail(node.line, where, node.k === 'scalar' && node.tag === 'null' ? 'is empty' : 'should be text');
    return null;
  };
  const bool = (node: Node, where: string): boolean | null => {
    if (node.k === 'scalar' && node.tag === 'bool') return node.v as boolean;
    fail(node.line, where, node.k === 'scalar' ? `write true or false, not '${node.raw}'` : 'should be true or false');
    return null;
  };
  const seconds = (node: Node, where: string): number | null | false => {
    if (node.k === 'scalar' && node.tag === 'str' && node.v === 'none') return null;
    if (node.k === 'scalar' && node.tag === 'null') { fail(node.line, where, 'is empty; write a number of seconds, or none for no limit'); return false; }
    if (node.k === 'scalar' && node.tag === 'str') { fail(node.line, where, `'${node.raw}' isn't a number of seconds; write a whole number, or none for no limit`); return false; }
    const v = int(node, where);
    if (v === null) return false;
    if (v < 1) { fail(node.line, where, `${v} must be at least 1 second (or none for no limit)`); return false; }
    return v;
  };
  const range = (e: Record<string, { line: number; node: Node }>, out: { minimum?: number; maximum?: number }, where: string) => {
    for (const k of ['minimum', 'maximum'] as const) if (e[k]) { const v = int(e[k].node, `${where}.${k}`); if (v !== null) out[k] = v; }
    if (out.minimum !== undefined && out.maximum !== undefined && out.minimum > out.maximum)
      fail(e.minimum.line, `${where}.minimum`, `minimum (${out.minimum}) is above maximum (${out.maximum})`);
  };
  const names = new Set<string>();
  const nameOk = (name: string, line: number, where: string, kind: string) => {
    if (!NAME_RE.test(name)) { fail(line, where, `'${name}' isn't a valid ${kind} name; use a-z, 0-9 and _, up to 32 characters, starting with a letter`); return false; }
    if (names.has(name)) { fail(line, where, `'${name}' is already used; names must be unique across properties, events and actions`); return false; }
    names.add(name);
    return true;
  };

  const top = entries(root, '', TOP_KEYS);
  if (!top.tethys) fail(1, '', "missing 'tethys: 1' (the manifest format version)");
  else if (int(top.tethys.node, 'tethys') !== null && (top.tethys.node as Scalar).v !== 1) fail(top.tethys.line, 'tethys', `format version ${(top.tethys.node as Scalar).raw} isn't supported; this reader knows 1`);
  let product = '';
  if (!top.product) fail(1, '', "missing 'product:' (a short name such as desk-demo)");
  else product = text_(top.product.node, 'product') ?? '';

  const properties: Record<string, Prop> = {};
  if (top.properties) {
    for (const [name, { line, node }] of Object.entries(entries(top.properties.node, 'properties', null))) {
      const where = `properties.${name}`;
      if (!nameOk(name, line, where, 'property')) continue;
      const e = entries(node, where, PROPERTY_KEYS);
      const p: Partial<Prop> = {};
      if (!e.type) fail(line, where, `missing 'type:' (${TYPES.join(', ')})`);
      else { const t = text_(e.type.node, `${where}.type`); if (t && !TYPES.includes(t)) fail(e.type.line, `${where}.type`, `'${t}' isn't a type; use one of ${TYPES.join(', ')}`); else if (t) p.type = t; }
      if (!e.readOnly) fail(line, where, "missing 'readOnly:'; write readOnly: true (reported only) or readOnly: false (settable). It's never assumed, because a forgotten line must not make something settable.");
      else { const b = bool(e.readOnly.node, `${where}.readOnly`); if (b !== null) p.readOnly = b; }
      if (p.type === 'integer' || p.type === 'number') range(e, p, where);
      if (e.observable) { const b = bool(e.observable.node, `${where}.observable`); if (b) p.observable = true; }
      if (e.default) p.default = (e.default.node as Scalar).v;
      if (p.readOnly === false && !e.default) fail(line, where, "missing 'default:'; a settable property needs the value the board starts with");
      if (p.type && p.readOnly !== undefined) properties[name] = p as Prop;
    }
  }

  const actions: Record<string, Action> = {};
  if (top.actions) {
    for (const [name, { line, node }] of Object.entries(entries(top.actions.node, 'actions', null))) {
      const where = `actions.${name}`;
      if (!nameOk(name, line, where, 'action')) continue;
      const e = entries(node, where, ACTION_KEYS);
      const a: Action = { input: { properties: {}, required: [] }, labels: [], expect: null, delivery: { offline: 'queue', ttl: 30, maxTtl: 300 } };
      if (e.title) a.title = text_(e.title.node, `${where}.title`) ?? undefined;
      if (e.input) {
        const iw = `${where}.input`;
        const ie = entries(e.input.node, iw, INPUT_KEYS);
        if (!ie.type) fail(e.input.line, iw, "missing 'type: object'; an action's input is a map of named arguments");
        else if ((ie.type.node as Scalar).v !== 'object') fail(ie.type.line, `${iw}.type`, 'input must be type: object (named arguments)');
        if (ie.properties) {
          for (const [arg, an] of Object.entries(entries(ie.properties.node, `${iw}.properties`, null))) {
            const aw = `${iw}.properties.${arg}`;
            if (!NAME_RE.test(arg)) { fail(an.line, aw, `'${arg}' isn't a valid argument name; use a-z, 0-9 and _, starting with a letter`); continue; }
            const ae = entries(an.node, aw, ARGUMENT_KEYS);
            const out: Partial<Arg> = {};
            if (!ae.type) { fail(an.line, aw, `missing 'type:' (${TYPES.join(', ')}); the board checks every argument against it`); continue; }
            const t = text_(ae.type.node, `${aw}.type`);
            if (t && !TYPES.includes(t)) { fail(ae.type.line, `${aw}.type`, `'${t}' isn't a type; use one of ${TYPES.join(', ')}`); continue; }
            out.type = t ?? undefined;
            if (t === 'integer' || t === 'number') range(ae, out, aw);
            if (out.type) a.input.properties[arg] = out as Arg;
          }
        }
        if (ie.required) {
          const rn = ie.required.node;
          if (rn.k !== 'list') fail(ie.required.line, `${iw}.required`, 'must be a list of argument names, like [angle]');
          else for (const item of rn.items) {
            const n = (item as Scalar).v as string;
            if (a.input.required.includes(n)) fail(item.line, `${iw}.required`, `'${n}' is listed twice`);
            else if (!(n in a.input.properties)) fail(item.line, `${iw}.required`, `'${n}' isn't one of the arguments (${Object.keys(a.input.properties).join(', ') || 'none'})`);
            else a.input.required.push(n);
          }
        }
      }
      if (e['tethys:labels']) {
        const lw = `${where}.tethys:labels`, ln = e['tethys:labels'].node;
        if (ln.k !== 'list') fail(e['tethys:labels'].line, lw, 'must be a list of words, like [physical]');
        else {
          if (ln.items.length > 8) fail(ln.line, lw, `${ln.items.length} labels; the limit is 8`);
          for (const item of ln.items) {
            const w = String((item as Scalar).v ?? '');
            if (!LABEL_RE.test(w)) fail(item.line, lw, `'${w}' isn't a valid label; use lowercase a-z, 0-9, - and _`);
            else if (a.labels.includes(w)) fail(item.line, lw, `'${w}' is listed twice`);
            else a.labels.push(w);
          }
        }
      }
      if (e['tethys:delivery']) {
        const dw = `${where}.tethys:delivery`;
        const de = entries(e['tethys:delivery'].node, dw, DELIVERY_KEYS);
        let offline: 'queue' | 'reject' = 'queue';
        if (de.offline) {
          const o = text_(de.offline.node, `${dw}.offline`);
          if (o && o !== 'queue' && o !== 'reject') fail(de.offline.line, `${dw}.offline`, `'${o}' isn't a rule; use reject (refuse at once) or queue (hold until the board is back or the deadline passes)`);
          else if (o) offline = o as 'queue' | 'reject';
        }
        if (offline === 'reject') {
          for (const k of ['ttl', 'maxTtl']) if (de[k]) fail(de[k].line, `${dw}.${k}`, `offline: reject never holds a command, so it has no ${k}; remove it or use offline: queue`);
          a.delivery = { offline: 'reject' };
        } else {
          const ttl = de.ttl ? seconds(de.ttl.node, `${dw}.ttl`) : 30;
          let maxTtl = de.maxTtl ? seconds(de.maxTtl.node, `${dw}.maxTtl`) : 300;
          const longer = (x: number | null, y: number | null) => (x === null ? y !== null : y !== null && x > y);
          if (!de.maxTtl && ttl !== false && longer(ttl, maxTtl as number | null)) maxTtl = ttl;
          if (ttl !== false && maxTtl !== false && longer(ttl, maxTtl)) {
            fail(de.ttl.line, `${dw}.ttl`, `ttl (${ttl ?? 'none'}) is above maxTtl (${maxTtl ?? 'none'}); the default deadline can't be longer than the most a caller may ask for`);
          }
          a.delivery = { offline: 'queue', ttl: ttl === false ? 30 : ttl, maxTtl: maxTtl === false ? 300 : maxTtl };
        }
      }
      if (e['tethys:expect']) {
        const xw = `${where}.tethys:expect`;
        const xe = entries(e['tethys:expect'].node, xw, null);
        const out: NonNullable<Action['expect']> = { values: {}, within: 10 };
        for (const [key, { line: kl, node: v }] of Object.entries(xe)) {
          const here = `${xw}.${key}`;
          if (key === 'within') { const w = int(v, here); if (w !== null && (w < 1 || w > 300)) fail(v.line, here, 'must be 1 to 300 seconds'); else if (w !== null) out.within = w; continue; }
          const prop = properties[key];
          if (!prop) { const hint = close(key, Object.keys(properties)); fail(kl, here, `'${key}' isn't a property` + (hint ? `; did you mean '${hint}'?` : '')); continue; }
          if (!(prop.readOnly === false || prop.observable)) { fail(kl, here, `'${key}' isn't in the board's reported state; expect a settable property or one with observable: true`); continue; }
          const s = v as Scalar;
          if (s.k === 'scalar' && s.tag === 'str' && (s.v as string) in a.input.properties) {
            const argName = s.v as string;
            if (!a.input.required.includes(argName)) fail(v.line, here, `'${argName}' is an optional argument; expect only required arguments, so there is always a value to compare`);
            else out.values[key] = { arg: argName };
          } else if (s.k === 'scalar' && s.tag !== 'null') out.values[key] = { value: s.v };
          else fail(v.line, here, `'${s.k === 'scalar' ? s.raw : ''}' is neither an argument of ${name} nor a value`);
        }
        if (!Object.keys(out.values).length && !Object.keys(xe).some((k) => k !== 'within')) fail(e['tethys:expect'].line, xw, 'names no property; write what the board should report, e.g. {servo_angle: angle}');
        a.expect = out;
      }
      actions[name] = a;
    }
  }
  problems.sort((x, y) => x.line - y.line);
  return { manifest: problems.length ? null : { product, properties, actions }, problems };
}

export function expectText(x: Action['expect']): string | null {
  if (!x) return null;
  const parts = Object.entries(x.values).map(([p, v]) => (v.arg ? `${p} becomes the ${v.arg} argument` : `${p} becomes ${JSON.stringify(v.value)}`));
  return `${parts.join(', ')}, within ${x.within} s (as the board reports it)`;
}

/** The same check the API runs on a command's arguments, with the same wording. */
export function checkArgs(m: Manifest, action: string, args: Record<string, unknown>): string[] {
  const spec = m.actions[action];
  if (!spec) return [`unknown action ${action}`];
  const reasons: string[] = [];
  const props = spec.input.properties;
  for (const name of Object.keys(args)) if (!(name in props)) reasons.push(`${name}: not an argument of ${action}`);
  for (const name of Object.keys(props).sort()) {
    const v = args[name];
    const p = props[name];
    if (v === undefined || v === null) { if (spec.input.required.includes(name)) reasons.push(`${name}: missing (required)`); continue; }
    reasons.push(...checkValue(name, p, v));
  }
  return reasons;
}

export function checkValue(name: string, p: { type: string; minimum?: number; maximum?: number }, v: unknown): string[] {
  if (p.type === 'boolean') return typeof v === 'boolean' ? [] : [`${name}: must be true or false, got ${JSON.stringify(v)}`];
  if (typeof v !== 'number' || !Number.isFinite(v)) return [`${name}: must be a number, got ${JSON.stringify(v)}`];
  if (p.type === 'integer' && !Number.isInteger(v)) return [`${name}: must be a whole number, got ${v}`];
  if (p.minimum !== undefined && v < p.minimum) return [`${name}: ${v} is below the minimum ${p.minimum}`];
  if (p.maximum !== undefined && v > p.maximum) return [`${name}: ${v} is above the maximum ${p.maximum}`];
  return [];
}
